// src/routes/reviews.js
import { Router } from 'express'
import { body, param } from 'express-validator'
import * as reviewsCtrl from '../controllers/reviewsController.js'
import { authMiddleware } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'

export const reviewsRouter = Router()

reviewsRouter.post('/:reviewId/report',
  authMiddleware,
  [
    param('reviewId').notEmpty(),
    body('reason').trim().notEmpty().isLength({ max: 500 }),
  ],
  validate,
  reviewsCtrl.reportReview
)
