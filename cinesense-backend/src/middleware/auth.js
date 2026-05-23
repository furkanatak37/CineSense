// src/middleware/auth.js
import { verifyAccessToken } from '../utils/jwt.js'
import prisma from '../utils/prisma.js'

export async function authMiddleware(req, res, next) {
  try {
    const header = req.headers.authorization
    if (!header?.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Yetkilendirme başlığı eksik.' })
    }

    const token = header.slice(7)
    const payload = verifyAccessToken(token)

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, firstName: true, lastName: true, emailVerified: true },
    })

    if (!user) return res.status(401).json({ message: 'Kullanıcı bulunamadı.' })

    req.user = user
    next()
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Oturum süresi doldu.' })
    }
    return res.status(401).json({ message: 'Geçersiz token.' })
  }
}

// For routes that work with or without auth
export async function optionalAuth(req, _res, next) {
  try {
    const header = req.headers.authorization
    if (header?.startsWith('Bearer ')) {
      const payload = verifyAccessToken(header.slice(7))
      req.user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, email: true, firstName: true, lastName: true },
      })
    }
  } catch {
    // No-op: proceed as guest
  }
  next()
}
