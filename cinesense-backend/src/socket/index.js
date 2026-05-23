// src/socket/index.js
import { Server } from 'socket.io'
import { verifyAccessToken } from '../utils/jwt.js'
import { aiRecommend, fallbackRecommend } from '../services/recommendService.js'
import prisma from '../utils/prisma.js'
import { logger } from '../utils/logger.js'

// In-memory party rooms: Map<sessionCode, Room>
const rooms = new Map()

function getOrCreateRoom(sessionCode) {
  if (!rooms.has(sessionCode)) {
    rooms.set(sessionCode, {
      sessionCode,
      partyId: null,
      participants: [],
      status: 'lobby',
      moodProfiles: [],
    })
  }
  return rooms.get(sessionCode)
}

function roomParticipants(room) {
  return room.participants.map(p => ({
    id: p.socketId,
    name: p.name,
    isHost: p.isHost,
    isReady: p.isReady,
  }))
}

export function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.FRONTEND_URL || 'http://localhost:5173',
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  })

  // ── Auth middleware ──────────────────────────────────────────────────────────
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token
    if (token) {
      try {
        const payload = verifyAccessToken(token)
        socket.userId   = payload.sub
        socket.userName = payload.firstName || 'Kullanıcı'
      } catch {
        // Continue as guest
      }
    }
    next()
  })

  // ── Connection ───────────────────────────────────────────────────────────────
  io.on('connection', (socket) => {
    logger.info(`Socket connected: ${socket.id} (user: ${socket.userId || 'guest'})`)

    let currentRoom = null

    // ── Join party ─────────────────────────────────────────────────────────────
    socket.on('party:join', ({ sessionCode }) => {
      if (!sessionCode) {
        socket.emit('party:error', { message: 'Geçersiz oturum kodu.' })
        return
      }

      const code = sessionCode.toUpperCase()
      const room = getOrCreateRoom(code)
      currentRoom = room

      const isHost = room.participants.length === 0

      const participant = {
        socketId: socket.id,
        userId: socket.userId || null,
        name: socket.userName || `Misafir ${room.participants.length + 1}`,
        isHost,
        isReady: false,
      }

      room.participants.push(participant)
      socket.join(code)

      // Persist party to DB (non-blocking)
      upsertParty(room, participant).catch(err =>
        logger.warn('DB party upsert failed:', err.message)
      )

      io.to(code).emit('party:participant-joined', {
        participant,
        participants: roomParticipants(room),
      })

      logger.info(`${participant.name} joined party ${code}`)
    })

    // ── Start party (host only) ────────────────────────────────────────────────
    socket.on('party:start', () => {
      if (!currentRoom) return

      const participant = currentRoom.participants.find(p => p.socketId === socket.id)
      if (!participant?.isHost) {
        socket.emit('party:error', { message: 'Sadece ev sahibi partiyi başlatabilir.' })
        return
      }

      currentRoom.status = 'questionnaire'
      currentRoom.moodProfiles = []

      io.to(currentRoom.sessionCode).emit('party:started', {
        timestamp: new Date().toISOString(),
      })

      logger.info(`Party ${currentRoom.sessionCode} started`)
    })

    // ── Submit mood profile ────────────────────────────────────────────────────
    socket.on('party:submit-mood', ({ moodProfile }) => {
      if (!currentRoom || currentRoom.status !== 'questionnaire') return

      const participant = currentRoom.participants.find(p => p.socketId === socket.id)
      if (!participant) return

      participant.isReady   = true
      participant.moodProfile = moodProfile
      currentRoom.moodProfiles.push(moodProfile)

      io.to(currentRoom.sessionCode).emit('party:participant-ready', {
        participantId: socket.id,
        participants: roomParticipants(currentRoom),
      })

      // Check if everyone submitted
      const totalReady = currentRoom.participants.filter(p => p.isReady).length
      if (totalReady === currentRoom.participants.length) {
        logger.info(`All ${totalReady} participants ready in ${currentRoom.sessionCode}, computing results`)
        computePartyResults(io, currentRoom)
      }
    })

    // ── Disconnect ─────────────────────────────────────────────────────────────
    socket.on('disconnect', () => {
      if (!currentRoom) return

      currentRoom.participants = currentRoom.participants.filter(
        p => p.socketId !== socket.id
      )

      io.to(currentRoom.sessionCode).emit('party:participant-left', {
        participantId: socket.id,
        participants: roomParticipants(currentRoom),
      })

      // Clean up empty rooms
      if (currentRoom.participants.length === 0) {
        rooms.delete(currentRoom.sessionCode)
        logger.info(`Party ${currentRoom.sessionCode} closed (empty)`)
      }

      logger.info(`Socket disconnected: ${socket.id}`)
    })
  })

  return io
}

// ── Compute group recommendations ─────────────────────────────────────────────
async function computePartyResults(io, room) {
  try {
    const profiles = room.moodProfiles

    // Merge mood profiles into one combined profile
    const merged = mergeMoodProfiles(profiles)

    let results
    try {
      results = await aiRecommend(merged)
    } catch {
      results = await fallbackRecommend(merged)
    }

    // Save results to DB
    if (room.partyId) {
      await prisma.watchParty.update({
        where: { id: room.partyId },
        data: { results, status: 'RESULTS' },
      }).catch(() => {})
    }

    room.status = 'results'
    io.to(room.sessionCode).emit('party:results', { results })
  } catch (err) {
    logger.error('computePartyResults error:', err)
    io.to(room.sessionCode).emit('party:error', {
      message: 'Film önerileri hesaplanırken bir hata oluştu.',
    })
  }
}

// ── Merge multiple mood profiles into one ─────────────────────────────────────
function mergeMoodProfiles(profiles) {
  if (profiles.length === 0) return {}
  if (profiles.length === 1) return profiles[0]

  // Average mood score
  const avgMoodScore = Math.round(
    profiles.reduce((s, p) => s + (p.moodScore || 5), 0) / profiles.length
  )

  // Most common viewing context (use first/host)
  const viewingContext = profiles[0].viewingContext || 'friends'

  // Most common available time (take shortest for group compatibility)
  const timeOrder = ['under90', '90to120', 'over120']
  const availableTime = profiles
    .map(p => p.availableTime)
    .sort((a, b) => timeOrder.indexOf(a) - timeOrder.indexOf(b))[0] || '90to120'

  // Most common intensity (median)
  const intensityOrder = ['light', 'medium', 'intense']
  const intensityScores = profiles.map(p => intensityOrder.indexOf(p.intensity || 'medium'))
  const medianIntensityIdx = Math.round(intensityScores.reduce((a, b) => a + b, 0) / intensityScores.length)
  const intensity = intensityOrder[medianIntensityIdx] || 'medium'

  // Union of genres (most popular)
  const genreCount = {}
  profiles.forEach(p => {
    (p.genres || []).forEach(g => { genreCount[g] = (genreCount[g] || 0) + 1 })
  })
  const genres = Object.entries(genreCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([g]) => g)

  // Language: most common, or null
  const langCount = {}
  profiles.forEach(p => { if (p.language) langCount[p.language] = (langCount[p.language] || 0) + 1 })
  const language = Object.entries(langCount).sort((a, b) => b[1] - a[1])[0]?.[0] || null

  return { moodScore: avgMoodScore, viewingContext, availableTime, intensity, genres, language }
}

// ── Persist party to DB ───────────────────────────────────────────────────────
async function upsertParty(room, participant) {
  const party = await prisma.watchParty.upsert({
    where: { sessionCode: room.sessionCode },
    update: {},
    create: { sessionCode: room.sessionCode, status: 'LOBBY' },
  })

  room.partyId = party.id

  await prisma.watchPartyParticipant.create({
    data: {
      partyId: party.id,
      userId: participant.userId || undefined,
      guestName: participant.userId ? undefined : participant.name,
      isHost: participant.isHost,
    },
  })
}
