// src/controllers/moviesController.js
import * as tmdb       from '../services/tmdbService.js'
import { explainWithAI } from '../services/recommendService.js'
import prisma            from '../utils/prisma.js'
import { getCache, setCache } from '../utils/redis.js'

// ── Search ────────────────────────────────────────────────────────────────────
export async function searchMovies(req, res, next) {
  try {
    const { q, genre, year, rating, language, page = 1 } = req.query

    const cacheKey = `search:${JSON.stringify({ q, genre, year, rating, language, page })}`
    const cached = await getCache(cacheKey)
    if (cached) return res.json(cached)

    const results = await tmdb.search({ query: q, genre, year, rating, language, page })

    await setCache(cacheKey, results, 300) // cache 5 min
    res.json(results)
  } catch (err) {
    next(err)
  }
}

// ── Movie detail ──────────────────────────────────────────────────────────────
export async function getMovieById(req, res, next) {
  try {
    const { movieId } = req.params

    const cacheKey = `movie:${movieId}`
    const cached = await getCache(cacheKey)
    if (cached) return res.json(cached)

    const movie = await tmdb.getMovieDetails(movieId)
    if (!movie) return res.status(404).json({ message: 'Film bulunamadı.' })

    await setCache(cacheKey, movie, 3600) // cache 1 hour
    res.json(movie)
  } catch (err) {
    next(err)
  }
}

// ── AI Explanation ────────────────────────────────────────────────────────────
export async function explainRecommendation(req, res, next) {
  try {
    const { movieId } = req.params
    const { moodProfile } = req.body

    const movie = await tmdb.getMovieDetails(movieId)
    if (!movie) return res.status(404).json({ message: 'Film bulunamadı.' })

    const explanation = await explainWithAI(movie, moodProfile)
    res.json({ explanation })
  } catch (err) {
    next(err)
  }
}

// ── Submit Rating ─────────────────────────────────────────────────────────────
export async function submitRating(req, res, next) {
  try {
    const { movieId } = req.params
    const { stars, reviewText } = req.body
    const userId = req.user.id

    // Ensure movie exists in our DB (upsert from TMDB)
    await ensureMovieInDb(movieId)

    const existing = await prisma.rating.findUnique({
      where: { userId_movieId: { userId, movieId } },
    })
    if (existing) return res.status(409).json({ message: 'Bu filmi zaten değerlendirdiniz.' })

    const rating = await prisma.rating.create({
      data: { userId, movieId, stars, reviewText },
    })

    res.status(201).json(rating)
  } catch (err) {
    next(err)
  }
}

// ── Edit Rating ───────────────────────────────────────────────────────────────
export async function editRating(req, res, next) {
  try {
    const { movieId } = req.params
    const { stars, reviewText } = req.body
    const userId = req.user.id

    const rating = await prisma.rating.findUnique({
      where: { userId_movieId: { userId, movieId } },
    })
    if (!rating) return res.status(404).json({ message: 'Değerlendirme bulunamadı.' })

    const updated = await prisma.rating.update({
      where: { userId_movieId: { userId, movieId } },
      data: { stars, reviewText },
    })

    res.json(updated)
  } catch (err) {
    next(err)
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
async function ensureMovieInDb(movieId) {
  const exists = await prisma.movie.findUnique({ where: { id: movieId } })
  if (!exists) {
    // Try to find by tmdbId
    const tmdbIdNum = parseInt(movieId, 10)
    if (!isNaN(tmdbIdNum)) {
      const byTmdb = await prisma.movie.findUnique({ where: { tmdbId: tmdbIdNum } })
      if (byTmdb) return byTmdb
    }

    const data = await tmdb.getMovieDetails(movieId)
    if (!data) return null

    return prisma.movie.upsert({
      where: { tmdbId: data.tmdbId },
      update: {},
      create: {
        id: data.movieId,
        tmdbId: data.tmdbId,
        title: data.title,
        overview: data.overview,
        posterPath: data.posterPath,
        backdropPath: data.backdropPath,
        releaseDate: data.releaseDate,
        runtime: data.runtime,
        voteAverage: data.voteAverage,
        voteCount: data.voteCount,
        popularity: data.popularity,
        originalLanguage: data.originalLanguage,
        genres: data.genres || [],
      },
    })
  }
  return exists
}
