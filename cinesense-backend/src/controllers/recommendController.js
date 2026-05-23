// src/controllers/recommendController.js
import { aiRecommend, fallbackRecommend } from '../services/recommendService.js'
import { logger } from '../utils/logger.js'

const AI_TIMEOUT_MS = 12_000

export async function getRecommendations(req, res, next) {
  try {
    const { moodProfile } = req.body

    let result
    let isFallback = false

    try {
      // Race AI against timeout
      result = await Promise.race([
        aiRecommend(moodProfile),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('AI_TIMEOUT')), AI_TIMEOUT_MS)
        ),
      ])
    } catch (err) {
      if (err.message === 'AI_TIMEOUT' || err.status >= 500) {
        logger.warn('AI recommendation timed out; using fallback.')
        result = await fallbackRecommend(moodProfile)
        isFallback = true
      } else {
        throw err
      }
    }

    res.json({ movies: result, isFallback })
  } catch (err) {
    next(err)
  }
}
