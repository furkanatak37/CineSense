// src/controllers/reviewsController.js
import prisma from '../utils/prisma.js'

export async function reportReview(req, res, next) {
  try {
    const { reviewId } = req.params
    const { reason } = req.body
    const userId = req.user.id

    const rating = await prisma.rating.findUnique({ where: { id: reviewId } })
    if (!rating) return res.status(404).json({ message: 'Yorum bulunamadı.' })

    const existing = await prisma.reviewReport.findUnique({
      where: { userId_ratingId: { userId, ratingId: reviewId } },
    })
    if (existing) return res.status(409).json({ message: 'Bu yorumu zaten raporladınız.' })

    const report = await prisma.reviewReport.create({
      data: { ratingId: reviewId, userId, reason },
    })

    res.status(201).json({ message: 'Raporunuz alındı, teşekkürler.', report })
  } catch (err) {
    next(err)
  }
}
