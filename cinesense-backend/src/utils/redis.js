// src/utils/redis.js
import Redis from 'ioredis'
import { logger } from './logger.js'

let redis

try {
  redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 3000,
  })

  redis.on('error', (err) => {
    logger.warn('Redis error (cache disabled):', err.message)
  })
} catch {
  logger.warn('Redis not available – caching disabled')
}

export async function getCache(key) {
  if (!redis) return null
  try {
    const val = await redis.get(key)
    return val ? JSON.parse(val) : null
  } catch {
    return null
  }
}

export async function setCache(key, value, ttlSeconds = 300) {
  if (!redis) return
  try {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds)
  } catch {
    // silent
  }
}

export async function deleteCache(key) {
  if (!redis) return
  try {
    await redis.del(key)
  } catch {
    // silent
  }
}

export default redis
