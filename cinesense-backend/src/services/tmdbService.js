// src/services/tmdbService.js
import axios from 'axios'
import { logger } from '../utils/logger.js'

const tmdbClient = axios.create({
  baseURL: process.env.TMDB_BASE_URL || 'https://api.themoviedb.org/3',
  params: { api_key: process.env.TMDB_API_KEY },
  timeout: 8000,
})

const GENRE_MAP = {
  Action: 28, Adventure: 12, Animation: 16, Comedy: 35, Crime: 80,
  Documentary: 99, Drama: 18, Family: 10751, Fantasy: 14, History: 36,
  Horror: 27, Music: 10402, Mystery: 9648, Romance: 10749,
  'Sci-Fi': 878, Thriller: 53, War: 10752, Western: 37,
  Korean: null, // handled via language
}

const LANGUAGE_MAP = {
  English: 'en', Turkish: 'tr', Korean: 'ko', French: 'fr', Japanese: 'ja',
}

// ── Search movies ──────────────────────────────────────────────────────────────
export async function search({ query, genre, year, rating, language, page = 1 }) {
  try {
    if (query) {
      const { data } = await tmdbClient.get('/search/movie', {
        params: {
          query,
          page,
          year,
          language: 'tr-TR',
          include_adult: false,
        },
      })
      return {
        results: data.results.map(normalizeMovie),
        page: data.page,
        totalPages: data.total_pages,
        totalResults: data.total_results,
      }
    }

    // No query → use discover
    return discover({ genres: genre ? [genre] : [], year, rating, language, page })
  } catch (err) {
    logger.error('TMDB search error:', err.message)
    return { results: [], page: 1, totalPages: 0, totalResults: 0 }
  }
}

// ── Discover movies ────────────────────────────────────────────────────────────
export async function discover({
  genres = [],
  language,
  sortBy = 'popularity.desc',
  minVoteCount = 50,
  minRating = 0,
  year,
  page = 1,
}) {
  try {
    const genreIds = genres
      .map(g => GENRE_MAP[g])
      .filter(Boolean)
      .join(',')

    const params = {
      sort_by: sortBy,
      'vote_count.gte': minVoteCount,
      'vote_average.gte': minRating,
      include_adult: false,
      language: 'tr-TR',
      page,
    }

    if (genreIds) params.with_genres = genreIds
    if (language && LANGUAGE_MAP[language]) params.with_original_language = LANGUAGE_MAP[language]
    if (year) params.primary_release_year = year

    const { data } = await tmdbClient.get('/discover/movie', { params })

    return {
      results: data.results.map(normalizeMovie),
      page: data.page,
      totalPages: data.total_pages,
      totalResults: data.total_results,
    }
  } catch (err) {
    logger.error('TMDB discover error:', err.message)
    return { results: [], page: 1, totalPages: 0, totalResults: 0 }
  }
}

// ── Get movie details ─────────────────────────────────────────────────────────
export async function getMovieDetails(movieId) {
  try {
    // movieId may be our uuid or a tmdbId
    const tmdbId = parseInt(movieId, 10)
    const id = isNaN(tmdbId) ? movieId : tmdbId

    const { data } = await tmdbClient.get(`/movie/${id}`, {
      params: {
        language: 'tr-TR',
        append_to_response: 'credits,videos,watch/providers',
      },
    })

    return normalizeMovieDetail(data)
  } catch (err) {
    if (err.response?.status === 404) return null
    logger.error('TMDB getMovieDetails error:', err.message)
    return null
  }
}

// ── Normalizers ───────────────────────────────────────────────────────────────
function normalizeMovie(m) {
  return {
    movieId: String(m.id),
    tmdbId: m.id,
    title: m.title,
    originalTitle: m.original_title,
    overview: m.overview,
    // posterUrl is what MovieCard expects
    posterUrl: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
    posterPath: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
    backdropPath: m.backdrop_path ? `https://image.tmdb.org/t/p/w1280${m.backdrop_path}` : null,
    releaseDate: m.release_date,
    year: m.release_date ? m.release_date.slice(0, 4) : null,
    // averageRating is what MovieCard expects
    averageRating: m.vote_average || null,
    voteAverage: m.vote_average,
    voteCount: m.vote_count,
    popularity: m.popularity,
    originalLanguage: m.original_language,
    genres: m.genre_ids || [],
    runtime: m.runtime || null,
  }
}

function normalizeMovieDetail(m) {
  const normalized = {
    ...normalizeMovie(m),
    runtime: m.runtime,
    genres: (m.genres || []).map(g => g.name),
    tagline: m.tagline,
    status: m.status,
    budget: m.budget,
    revenue: m.revenue,
    homepage: m.homepage,
    imdbId: m.imdb_id,
    cast: (m.credits?.cast || []).slice(0, 10).map(c => ({
      id: c.id,
      name: c.name,
      character: c.character,
      profilePath: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : null,
    })),
    director: (m.credits?.crew || []).find(c => c.job === 'Director')?.name || null,
    trailer: (m.videos?.results || []).find(v => v.type === 'Trailer' && v.site === 'YouTube') || null,
    streamingProviders: normalizeProviders(m['watch/providers']?.results),
  }
  return normalized
}

function normalizeProviders(providers) {
  if (!providers) return {}
  const tr = providers?.TR || providers?.US || {}
  return {
    flatrate: (tr.flatrate || []).map(p => ({ name: p.provider_name, logo: `https://image.tmdb.org/t/p/w45${p.logo_path}` })),
    rent: (tr.rent || []).map(p => ({ name: p.provider_name, logo: `https://image.tmdb.org/t/p/w45${p.logo_path}` })),
    buy: (tr.buy || []).map(p => ({ name: p.provider_name, logo: `https://image.tmdb.org/t/p/w45${p.logo_path}` })),
  }
}