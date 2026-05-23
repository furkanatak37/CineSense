// src/utils/passport.js
import passport from 'passport'
import { Strategy as GoogleStrategy } from 'passport-google-oauth20'
import { Strategy as GitHubStrategy } from 'passport-github2'
import prisma from './prisma.js'
import { logger } from './logger.js'

const BASE = process.env.OAUTH_CALLBACK_BASE || 'http://localhost:5000/api/v1/auth/oauth'

async function findOrCreateOAuthUser({ provider, providerId, email, firstName, lastName }) {
  // Try by providerId
  let user = await prisma.user.findFirst({ where: { provider, providerId } })
  if (user) return user

  // Try by email
  if (email) {
    user = await prisma.user.findUnique({ where: { email } })
    if (user) {
      return prisma.user.update({
        where: { id: user.id },
        data: { provider, providerId, emailVerified: true },
      })
    }
  }

  // Create new user
  return prisma.user.create({
    data: {
      email: email || `${provider}.${providerId}@cinesense.app`,
      firstName: firstName || 'Kullanıcı',
      lastName: lastName || '',
      provider,
      providerId,
      emailVerified: true,
    },
  })
}

// ── Google ────────────────────────────────────────────────────────────────────
if (process.env.GOOGLE_CLIENT_ID) {
  passport.use(new GoogleStrategy(
    {
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: `${BASE}/google/callback`,
    },
    async (_accessToken, _refreshToken, profile, done) => {
      try {
        const email     = profile.emails?.[0]?.value
        const firstName = profile.name?.givenName  || profile.displayName || 'Kullanıcı'
        const lastName  = profile.name?.familyName || ''
        const user = await findOrCreateOAuthUser({ provider: 'google', providerId: profile.id, email, firstName, lastName })
        done(null, user)
      } catch (err) {
        logger.error('Google OAuth error:', err)
        done(err)
      }
    }
  ))
}

// ── GitHub ────────────────────────────────────────────────────────────────────
if (process.env.GITHUB_CLIENT_ID) {
  passport.use(new GitHubStrategy(
    {
      clientID: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
      callbackURL: `${BASE}/github/callback`,
      scope: ['user:email'],
    },
    async (_accessToken, _refreshToken, profile, done) => {
      try {
        const email     = profile.emails?.[0]?.value
        const nameParts = (profile.displayName || profile.username || 'Kullanıcı').split(' ')
        const firstName = nameParts[0]
        const lastName  = nameParts.slice(1).join(' ') || ''
        const user = await findOrCreateOAuthUser({ provider: 'github', providerId: String(profile.id), email, firstName, lastName })
        done(null, user)
      } catch (err) {
        logger.error('GitHub OAuth error:', err)
        done(err)
      }
    }
  ))
}
