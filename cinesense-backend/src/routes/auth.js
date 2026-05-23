// src/routes/auth.js
import { Router } from 'express'
import passport from 'passport'
import { body } from 'express-validator'
import * as authCtrl from '../controllers/authController.js'
import { validate }   from '../middleware/validate.js'
import { authMiddleware } from '../middleware/auth.js'
import { authLimiter }   from '../middleware/rateLimiter.js'

export const authRouter = Router()

// ── Local auth ──────────────────────────────────────────────────────────────
authRouter.post('/register',
  authLimiter,
  [
    body('firstName').trim().notEmpty().withMessage('Ad gereklidir'),
    body('lastName').trim().notEmpty().withMessage('Soyad gereklidir'),
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 8 }).withMessage('Şifre en az 8 karakter olmalıdır'),
  ],
  validate,
  authCtrl.register
)

authRouter.post('/login',
  authLimiter,
  [
    body('email').isEmail().normalizeEmail(),
    body('password').notEmpty(),
  ],
  validate,
  authCtrl.login
)

authRouter.post('/logout',   authMiddleware, authCtrl.logout)
authRouter.post('/refresh',  authCtrl.refresh)

// ── Email verification ──────────────────────────────────────────────────────
authRouter.get('/verify-email',      authCtrl.verifyEmail)
authRouter.post('/resend-verification',
  authLimiter,
  body('email').isEmail().normalizeEmail(),
  validate,
  authCtrl.resendVerification
)

// ── Password reset ──────────────────────────────────────────────────────────
authRouter.post('/forgot-password',
  authLimiter,
  body('email').isEmail().normalizeEmail(),
  validate,
  authCtrl.forgotPassword
)
authRouter.post('/reset-password',
  authLimiter,
  [
    body('token').notEmpty(),
    body('password').isLength({ min: 8 }),
  ],
  validate,
  authCtrl.resetPassword
)

// ── OAuth ───────────────────────────────────────────────────────────────────
authRouter.get('/oauth/google',
  passport.authenticate('google', { scope: ['profile', 'email'] })
)
authRouter.get('/oauth/google/callback',
  passport.authenticate('google', { session: false, failureRedirect: `${process.env.FRONTEND_URL}/login?error=oauth` }),
  authCtrl.oauthCallback
)

authRouter.get('/oauth/github',
  passport.authenticate('github', { scope: ['user:email'] })
)
authRouter.get('/oauth/github/callback',
  passport.authenticate('github', { session: false, failureRedirect: `${process.env.FRONTEND_URL}/login?error=oauth` }),
  authCtrl.oauthCallback
)
