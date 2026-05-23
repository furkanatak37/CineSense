// src/controllers/usersController.js
import prisma from '../utils/prisma.js'

export async function getProfile(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true, email: true, firstName: true, lastName: true,
        emailVerified: true, provider: true, createdAt: true,
      },
    })
    if (!user) return res.status(404).json({ message: 'Kullanıcı bulunamadı.' })
    res.json(user)
  } catch (err) {
    next(err)
  }
}

export async function updateProfile(req, res, next) {
  try {
    const { firstName, lastName } = req.body
    const user = await prisma.user.update({
      where: { id: req.user.id },
      data: { firstName, lastName },
      select: {
        id: true, email: true, firstName: true, lastName: true,
        emailVerified: true, provider: true, createdAt: true,
      },
    })
    res.json(user)
  } catch (err) {
    next(err)
  }
}

// ── Watchlist ─────────────────────────────────────────────────────────────────
export async function getWatchlist(req, res, next) {
  try {
    const items = await prisma.watchlistItem.findMany({
      where: { userId: req.user.id },
      include: { movie: true },
      orderBy: { addedAt: 'desc' },
    })
    res.json(items.map(item => ({
      ...item.movie,
      movieId: item.movie.id,
      status: item.status,
      addedAt: item.addedAt,
      watchedAt: item.watchedAt,
    })))
  } catch (err) {
    next(err)
  }
}

export async function addToWatchlist(req, res, next) {
  try {
    const { movieId } = req.body
    const userId = req.user.id

    const existing = await prisma.watchlistItem.findUnique({
      where: { userId_movieId: { userId, movieId } },
    })
    if (existing) return res.status(409).json({ message: 'Film zaten izleme listenizde.' })

    const item = await prisma.watchlistItem.create({
      data: { userId, movieId },
      include: { movie: true },
    })
    res.status(201).json(item)
  } catch (err) {
    next(err)
  }
}

export async function removeFromWatchlist(req, res, next) {
  try {
    const { movieId } = req.params
    const userId = req.user.id

    await prisma.watchlistItem.delete({
      where: { userId_movieId: { userId, movieId } },
    })
    res.json({ message: 'Film listeden kaldırıldı.' })
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ message: 'Film listede bulunamadı.' })
    next(err)
  }
}

export async function updateWatchlistStatus(req, res, next) {
  try {
    const { movieId } = req.params
    const { status } = req.body
    const userId = req.user.id

    const item = await prisma.watchlistItem.update({
      where: { userId_movieId: { userId, movieId } },
      data: {
        status,
        watchedAt: status === 'WATCHED' ? new Date() : null,
      },
    })
    res.json(item)
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ message: 'Film listede bulunamadı.' })
    next(err)
  }
}

// ── History ───────────────────────────────────────────────────────────────────
export async function getHistory(req, res, next) {
  try {
    const history = await prisma.viewHistory.findMany({
      where: { userId: req.user.id },
      include: { movie: true },
      orderBy: { viewedAt: 'desc' },
      take: 50,
    })
    res.json(history)
  } catch (err) {
    next(err)
  }
}
