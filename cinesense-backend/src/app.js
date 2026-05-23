// src/app.js
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import morgan from 'morgan'
import passport from 'passport'

import { authRouter }    from './routes/auth.js'
import { moviesRouter }  from './routes/movies.js'
import { recommendRouter } from './routes/recommend.js'
import { usersRouter }   from './routes/users.js'
import { reviewsRouter } from './routes/reviews.js'

import { errorHandler }  from './middleware/errorHandler.js'
import { apiLimiter }    from './middleware/rateLimiter.js'
import './utils/passport.js'    // passport strategies side-effect

const app = express()

// ── Security & parsing ──────────────────────────────────────────────────────
app.use(helmet())
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
}))
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())
app.use(morgan('dev'))
app.use(passport.initialize())

// ── Health check ────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'cinesense-api' }))

// ── API Routes ───────────────────────────────────────────────────────────────
const v1 = express.Router()
v1.use('/auth',    authRouter)
v1.use('/movies',  moviesRouter)
v1.use('/recommend', recommendRouter)
v1.use('/users',   usersRouter)
v1.use('/reviews', reviewsRouter)

app.use('/api/v1', apiLimiter, v1)

// ── Error handler (must be last) ─────────────────────────────────────────────
app.use(errorHandler)

export default app
