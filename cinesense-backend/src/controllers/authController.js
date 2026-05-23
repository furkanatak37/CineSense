// src/controllers/authController.js
import bcrypt from 'bcryptjs'
import { v4 as uuidv4 } from 'uuid'
import prisma from '../utils/prisma.js'
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../utils/jwt.js'
import { sendVerificationEmail, sendPasswordResetEmail } from '../services/emailService.js'
import { logger } from '../utils/logger.js'

const COOKIE_OPTS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  domain: process.env.COOKIE_DOMAIN || 'localhost',
}

function safeUser(user) {
  const { passwordHash, verifyToken, resetToken, resetTokenExpiry, ...safe } = user
  return safe
}

// ── Register ─────────────────────────────────────────────────────────────────
export async function register(req, res, next) {
  try {
    const { firstName, lastName, email, password } = req.body

    const existing = await prisma.user.findUnique({ where: { email } })
    if (existing) return res.status(409).json({ message: 'Bu e-posta adresi zaten kullanılıyor.' })

    const passwordHash = await bcrypt.hash(password, 12)
    const verifyToken  = uuidv4()

    const user = await prisma.user.create({
      data: { firstName, lastName, email, passwordHash, verifyToken },
    })

    // Send verification email (non-blocking)
    sendVerificationEmail(user.email, verifyToken).catch(err =>
      logger.warn('Verification email failed:', err.message)
    )

    const token        = generateAccessToken(user)
    const refreshToken = generateRefreshToken(user)
    await storeRefreshToken(user.id, refreshToken)

    res.cookie('refreshToken', refreshToken, COOKIE_OPTS)
    res.status(201).json({ user: safeUser(user), token })
  } catch (err) {
    next(err)
  }
}

// ── Login ─────────────────────────────────────────────────────────────────────
export async function login(req, res, next) {
  try {
    const { email, password } = req.body

    const user = await prisma.user.findUnique({ where: { email } })
    if (!user || !user.passwordHash) {
      return res.status(401).json({ message: 'E-posta veya şifre hatalı.' })
    }

    const valid = await bcrypt.compare(password, user.passwordHash)
    if (!valid) return res.status(401).json({ message: 'E-posta veya şifre hatalı.' })

    const token        = generateAccessToken(user)
    const refreshToken = generateRefreshToken(user)
    await storeRefreshToken(user.id, refreshToken)

    res.cookie('refreshToken', refreshToken, COOKIE_OPTS)
    res.json({ user: safeUser(user), token })
  } catch (err) {
    next(err)
  }
}

// ── Logout ────────────────────────────────────────────────────────────────────
export async function logout(req, res, next) {
  try {
    const rt = req.cookies.refreshToken
    if (rt) await prisma.refreshToken.deleteMany({ where: { token: rt } })

    res.clearCookie('refreshToken', { ...COOKIE_OPTS, maxAge: 0 })
    res.json({ message: 'Çıkış yapıldı.' })
  } catch (err) {
    next(err)
  }
}

// ── Refresh ───────────────────────────────────────────────────────────────────
export async function refresh(req, res, next) {
  try {
    const rt = req.cookies.refreshToken
    if (!rt) return res.status(401).json({ message: 'Refresh token bulunamadı.' })

    let payload
    try {
      payload = verifyRefreshToken(rt)
    } catch {
      return res.status(401).json({ message: 'Geçersiz refresh token.' })
    }

    const stored = await prisma.refreshToken.findUnique({ where: { token: rt } })
    if (!stored || stored.expiresAt < new Date()) {
      return res.status(401).json({ message: 'Oturum süresi doldu.' })
    }

    const user = await prisma.user.findUnique({ where: { id: payload.sub } })
    if (!user) return res.status(401).json({ message: 'Kullanıcı bulunamadı.' })

    // Rotate refresh token
    await prisma.refreshToken.delete({ where: { token: rt } })
    const newRefreshToken = generateRefreshToken(user)
    await storeRefreshToken(user.id, newRefreshToken)

    const token = generateAccessToken(user)
    res.cookie('refreshToken', newRefreshToken, COOKIE_OPTS)
    res.json({ token })
  } catch (err) {
    next(err)
  }
}

// ── Email Verification ────────────────────────────────────────────────────────
export async function verifyEmail(req, res, next) {
  try {
    const { token } = req.query
    if (!token) return res.status(400).json({ message: 'Token eksik.' })

    const user = await prisma.user.findFirst({ where: { verifyToken: token } })
    if (!user) return res.status(400).json({ message: 'Geçersiz doğrulama linki.' })

    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true, verifyToken: null },
    })

    res.redirect(`${process.env.FRONTEND_URL}?verified=true`)
  } catch (err) {
    next(err)
  }
}

export async function resendVerification(req, res, next) {
  try {
    const { email } = req.body
    const user = await prisma.user.findUnique({ where: { email } })

    // Always return 200 to avoid email enumeration
    if (user && !user.emailVerified) {
      const verifyToken = uuidv4()
      await prisma.user.update({ where: { id: user.id }, data: { verifyToken } })
      await sendVerificationEmail(email, verifyToken).catch(() => {})
    }

    res.json({ message: 'Doğrulama e-postası gönderildi.' })
  } catch (err) {
    next(err)
  }
}

// ── Password Reset ────────────────────────────────────────────────────────────
export async function forgotPassword(req, res, next) {
  try {
    const { email } = req.body
    const user = await prisma.user.findUnique({ where: { email } })

    if (user) {
      const resetToken   = uuidv4()
      const resetExpiry  = new Date(Date.now() + 60 * 60 * 1000) // 1 hour

      await prisma.user.update({
        where: { id: user.id },
        data: { resetToken, resetTokenExpiry: resetExpiry },
      })

      await sendPasswordResetEmail(email, resetToken).catch(() => {})
    }

    res.json({ message: 'Şifre sıfırlama e-postası gönderildi.' })
  } catch (err) {
    next(err)
  }
}

export async function resetPassword(req, res, next) {
  try {
    const { token, password } = req.body

    const user = await prisma.user.findFirst({
      where: { resetToken: token, resetTokenExpiry: { gt: new Date() } },
    })
    if (!user) return res.status(400).json({ message: 'Geçersiz veya süresi dolmuş link.' })

    const passwordHash = await bcrypt.hash(password, 12)
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, resetToken: null, resetTokenExpiry: null },
    })

    // Revoke all refresh tokens for security
    await prisma.refreshToken.deleteMany({ where: { userId: user.id } })

    res.json({ message: 'Şifreniz başarıyla güncellendi.' })
  } catch (err) {
    next(err)
  }
}

// ── OAuth Callback ─────────────────────────────────────────────────────────────
export async function oauthCallback(req, res) {
  try {
    const user = req.user
    if (!user) return res.redirect(`${process.env.FRONTEND_URL}/login?error=oauth`)

    const token        = generateAccessToken(user)
    const refreshToken = generateRefreshToken(user)
    await storeRefreshToken(user.id, refreshToken)

    res.cookie('refreshToken', refreshToken, COOKIE_OPTS)
    res.redirect(`${process.env.FRONTEND_URL}?token=${token}`)
  } catch (err) {
    logger.error('OAuth callback error:', err)
    res.redirect(`${process.env.FRONTEND_URL}/login?error=oauth`)
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
async function storeRefreshToken(userId, token) {
  await prisma.refreshToken.create({
    data: {
      token,
      userId,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  })
}
