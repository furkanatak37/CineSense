// src/index.js
import 'dotenv/config'
import { createServer } from 'http'
import app from './app.js'
import { initSocket } from './socket/index.js'
import { logger } from './utils/logger.js'

const PORT = process.env.PORT || 5000

const httpServer = createServer(app)
initSocket(httpServer)

httpServer.listen(PORT, () => {
  logger.info(`🎬 CineSense backend running on port ${PORT} [${process.env.NODE_ENV}]`)
})

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received. Shutting down gracefully.')
  httpServer.close(() => process.exit(0))
})
