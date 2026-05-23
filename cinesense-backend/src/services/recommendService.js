// src/services/recommendService.js
import Groq from 'groq-sdk'
import * as tmdb from './tmdbService.js'
import { getCache, setCache } from '../utils/redis.js'
import { logger } from '../utils/logger.js'

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })

const MODEL = 'llama-3.3-70b-versatile'

// ── Mood profile → duration map ───────────────────────────────────────────────
const DURATION_MAP = {
  under90:   { lte: 90 },
  '90to120': { gte: 90, lte: 120 },
  over120:   { gte: 120 },
}

const INTENSITY_GENRES = {
  light:   ['Comedy', 'Animation', 'Family', 'Romance'],
  medium:  ['Drama', 'Mystery', 'Thriller', 'Adventure'],
  intense: ['Action', 'Horror', 'Crime', 'War'],
}

// ── Main AI Recommendation ────────────────────────────────────────────────────
export async function aiRecommend(moodProfile) {
  const cacheKey = `ai_rec:${JSON.stringify(moodProfile)}`
  const cached   = await getCache(cacheKey)
  if (cached) return cached

  // Step 1: Ask Groq which movies to fetch
  const prompt = buildRecommendPrompt(moodProfile)

  let aiData
  try {
    const response = await groq.chat.completions.create({
      model: MODEL,
      max_tokens: 1024,
      temperature: 0.7,
      messages: [
        {
          role: 'system',
          content: `Sen bir film öneri uzmanısın. Kullanıcının ruh haline göre TMDB'den aranacak anahtar kelimeleri ve filtreleri JSON formatında döndür.
Sadece JSON döndür, başka hiçbir şey yazma. Markdown backtick kullanma.

Format:
{
  "searchTerms": ["keyword1", "keyword2"],
  "genres": ["Genre1", "Genre2"],
  "minRating": 6.5,
  "matchScores": { "keyword1": 92, "keyword2": 88 },
  "rationale": "kısa açıklama"
}`,
        },
        { role: 'user', content: prompt },
      ],
    })

    const text = response.choices[0]?.message?.content || '{}'
    aiData = JSON.parse(text.replace(/```json|```/g, '').trim())
  } catch (err) {
    logger.warn('Groq response parse failed, using fallback', { err: err.message })
    return fallbackRecommend(moodProfile)
  }

  // Step 2: Fetch actual movies from TMDB using Groq's suggestions
  const duration = DURATION_MAP[moodProfile.availableTime]
  const genres   = aiData.genres?.length ? aiData.genres : moodProfile.genres

  const allMovies = []
  for (const term of (aiData.searchTerms || []).slice(0, 3)) {
    const results = await tmdb.search({
      query: term,
      genre: genres[0],
      language: moodProfile.language,
      rating: aiData.minRating || 6,
    })
    allMovies.push(...(results.results || []))
  }

  // Step 3: Deduplicate, score, and pick top 10
  const seen   = new Set()
  const unique = allMovies.filter(m => {
    if (seen.has(m.movieId)) return false
    seen.add(m.movieId)
    return true
  })

  const scored = unique
    .filter(m => applyDurationFilter(m, duration))
    .map((m, i) => ({
      ...m,
      matchScore: Math.max(65, 95 - i * 3),
    }))
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 10)

  await setCache(cacheKey, scored, 600) // 10 min
  return scored
}

// ── AI Explanation ─────────────────────────────────────────────────────────────
export async function explainWithAI(movie, moodProfile) {
  const cacheKey = `explain:${movie.movieId}:${JSON.stringify(moodProfile)}`
  const cached   = await getCache(cacheKey)
  if (cached) return cached

  let explanation
  try {
    const response = await groq.chat.completions.create({
      model: MODEL,
      max_tokens: 300,
      temperature: 0.5,
      messages: [
        {
          role: 'system',
          content: 'Sen kısa ve samimi açıklamalar yapan bir film öneri asistanısın. Türkçe cevap ver. 2-3 cümle ile sınırlı kal.',
        },
        {
          role: 'user',
          content: `Film: "${movie.title}" (${movie.releaseDate?.slice(0, 4) || '?'})
Türler: ${(movie.genres || []).join(', ')}
Süre: ${movie.runtime || '?'} dk
Puan: ${movie.voteAverage || '?'}/10

Kullanıcı profili:
- Ruh hali skoru: ${moodProfile.moodScore}/10
- İzleme ortamı: ${moodProfile.viewingContext}
- Müsait süre: ${moodProfile.availableTime}
- Yoğunluk tercihi: ${moodProfile.intensity}
- Türler: ${(moodProfile.genres || []).join(', ')}

Bu film neden bu kullanıcıya önerildi? Kısa ve ilgi çekici bir açıklama yap.`,
        },
      ],
    })

    explanation = response.choices[0]?.message?.content?.trim()
      || 'Bu film, ruh halinize ve tercihlerinize uygun görünüyor.'
  } catch (err) {
    logger.warn('Groq explanation failed', { err: err.message })
    explanation = 'Bu film, ruh halinize ve tercihlerinize uygun görünüyor.'
  }

  await setCache(cacheKey, explanation, 3600)
  return explanation
}

// ── Fallback rule-based recommendation ────────────────────────────────────────
export async function fallbackRecommend(moodProfile) {
  const cacheKey = `fallback_rec:${JSON.stringify(moodProfile)}`
  const cached   = await getCache(cacheKey)
  if (cached) return cached

  const genres = [
    ...moodProfile.genres,
    ...(INTENSITY_GENRES[moodProfile.intensity] || []),
  ]
  const duration = DURATION_MAP[moodProfile.availableTime]
  const sortBy   = moodProfile.moodScore >= 7 ? 'popularity.desc' : 'vote_average.desc'

  const results = await tmdb.discover({
    genres: genres.slice(0, 2),
    language: moodProfile.language,
    sortBy,
    minVoteCount: 100,
    minRating: 6,
  })

  const movies = (results.results || [])
    .filter(m => applyDurationFilter(m, duration))
    .slice(0, 10)
    .map((m, i) => ({ ...m, matchScore: Math.max(60, 88 - i * 3) }))

  await setCache(cacheKey, movies, 600)
  return movies
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function buildRecommendPrompt(p) {
  const viewingLabels = {
    alone:   'yalnız izliyor',
    friends: 'arkadaşlarıyla izliyor',
    family:  'aile ile izliyor',
    date:    'sevgilisiyle izliyor',
  }
  const intensityLabels = {
    light:   'hafif, neşeli filmler',
    medium:  'orta yoğunlukta dramalar',
    intense: 'yoğun aksiyon veya derin dramalar',
  }
  const timeLabels = {
    under90:   '90 dakikadan kısa',
    '90to120': '90-120 dakika',
    over120:   '120 dakikadan uzun',
  }

  return `Kullanıcı profili:
- Ruh hali skoru: ${p.moodScore}/10 (${p.moodScore <= 4 ? 'kötü hissediyor' : p.moodScore <= 7 ? 'orta hissediyor' : 'harika hissediyor'})
- İzleme ortamı: ${viewingLabels[p.viewingContext]}
- Müsait süre: ${timeLabels[p.availableTime]}
- Yoğunluk tercihi: ${intensityLabels[p.intensity]}
- Tercih edilen türler: ${p.genres.join(', ')}
- Dil: ${p.language || 'farketmez'}

Bu profile göre TMDB'de aranacak en iyi film anahtar kelimelerini ve filtreleri belirle.`
}

function applyDurationFilter(movie, duration) {
  if (!movie.runtime || !duration) return true
  if (duration.lte && movie.runtime > duration.lte) return false
  if (duration.gte && movie.runtime < duration.gte) return false
  return true
}