// src/routes/recommend.js
import { Router } from 'express'
import { body } from 'express-validator'
import * as recommendCtrl from '../controllers/recommendController.js'
import { optionalAuth } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'

export const recommendRouter = Router()

recommendRouter.post('/',
  optionalAuth,
  [
    body('moodProfile').isObject(),
    body('moodProfile.moodScore').isInt({ min: 1, max: 10 }),
    body('moodProfile.viewingContext').isIn(['alone', 'friends', 'family', 'date']),
    body('moodProfile.availableTime').isIn(['under90', '90to120', 'over120']),
    body('moodProfile.intensity').isIn(['light', 'medium', 'intense']),
    body('moodProfile.genres').isArray({ min: 1 }),
  ],
  validate,
  recommendCtrl.getRecommendations
)
