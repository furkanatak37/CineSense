// src/routes/users.js
import { Router } from 'express'
import { body, param } from 'express-validator'
import * as usersCtrl from '../controllers/usersController.js'
import { authMiddleware } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'

export const usersRouter = Router()

// All user routes require authentication
usersRouter.use(authMiddleware)

// ── Profile ──────────────────────────────────────────────────────────────────
usersRouter.get('/me', usersCtrl.getProfile)
usersRouter.put('/me',
  [
    body('firstName').optional().trim().notEmpty(),
    body('lastName').optional().trim().notEmpty(),
  ],
  validate,
  usersCtrl.updateProfile
)

// ── Watchlist ─────────────────────────────────────────────────────────────────
usersRouter.get('/me/watchlist', usersCtrl.getWatchlist)

usersRouter.post('/me/watchlist',
  body('movieId').notEmpty(),
  validate,
  usersCtrl.addToWatchlist
)

usersRouter.delete('/me/watchlist/:movieId',
  param('movieId').notEmpty(),
  validate,
  usersCtrl.removeFromWatchlist
)

usersRouter.patch('/me/watchlist/:movieId',
  [
    param('movieId').notEmpty(),
    body('status').isIn(['WATCHED', 'UNWATCHED']),
  ],
  validate,
  usersCtrl.updateWatchlistStatus
)

// ── History ───────────────────────────────────────────────────────────────────
usersRouter.get('/me/history', usersCtrl.getHistory)
