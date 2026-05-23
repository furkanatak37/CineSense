// src/routes/movies.js
import { Router } from 'express'
import { query, param, body } from 'express-validator'
import * as moviesCtrl from '../controllers/moviesController.js'
import { authMiddleware, optionalAuth } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'

export const moviesRouter = Router()

// ── Search ──────────────────────────────────────────────────────────────────
moviesRouter.get('/search',
  optionalAuth,
  [
    query('q').optional().trim(),
    query('genre').optional().trim(),
    query('year').optional().isInt({ min: 1900, max: 2030 }).toInt(),
    query('rating').optional().isFloat({ min: 0, max: 10 }).toFloat(),
    query('language').optional().trim(),
    query('page').optional().isInt({ min: 1 }).toInt().default(1),
  ],
  validate,
  moviesCtrl.searchMovies
)

// ── Movie detail ─────────────────────────────────────────────────────────────
moviesRouter.get('/:movieId',
  optionalAuth,
  param('movieId').notEmpty(),
  validate,
  moviesCtrl.getMovieById
)

// ── AI explanation ────────────────────────────────────────────────────────────
moviesRouter.post('/:movieId/explain',
  optionalAuth,
  [
    param('movieId').notEmpty(),
    body('moodProfile').isObject(),
  ],
  validate,
  moviesCtrl.explainRecommendation
)

// ── Ratings ──────────────────────────────────────────────────────────────────
moviesRouter.post('/:movieId/ratings',
  authMiddleware,
  [
    param('movieId').notEmpty(),
    body('stars').isInt({ min: 1, max: 5 }),
    body('reviewText').optional().trim().isLength({ max: 2000 }),
  ],
  validate,
  moviesCtrl.submitRating
)

moviesRouter.put('/:movieId/ratings',
  authMiddleware,
  [
    param('movieId').notEmpty(),
    body('stars').isInt({ min: 1, max: 5 }),
    body('reviewText').optional().trim().isLength({ max: 2000 }),
  ],
  validate,
  moviesCtrl.editRating
)
