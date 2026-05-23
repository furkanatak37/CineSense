// src/middleware/errorHandler.js
import { logger } from '../utils/logger.js'

export function errorHandler(err, req, res, _next) {
  logger.error(`${req.method} ${req.path} → ${err.message}`)

  // Prisma errors
  if (err.code === 'P2002') {
    return res.status(409).json({ message: 'Bu kayıt zaten mevcut.' })
  }
  if (err.code === 'P2025') {
    return res.status(404).json({ message: 'Kayıt bulunamadı.' })
  }

  // Axios (TMDB) errors
  if (err.isAxiosError) {
    const status = err.response?.status || 503
    return res.status(status).json({ message: 'Dış servis hatası. Lütfen tekrar deneyin.' })
  }

  const status = err.status || err.statusCode || 500
  const message = process.env.NODE_ENV === 'production' && status === 500
    ? 'Sunucu hatası oluştu.'
    : err.message || 'Sunucu hatası oluştu.'

  res.status(status).json({ message })
}
