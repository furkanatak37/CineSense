// src/services/emailService.js
import nodemailer from 'nodemailer'
import { logger } from '../utils/logger.js'

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: parseInt(process.env.SMTP_PORT || '587'),
  secure: process.env.SMTP_PORT === '465',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
})

const BASE_URL = process.env.FRONTEND_URL || 'http://localhost:5173'
const FROM     = process.env.EMAIL_FROM    || 'CineSense <noreply@cinesense.app>'

export async function sendVerificationEmail(to, token) {
  const link = `${process.env.VITE_API_URL || 'http://localhost:5000/api/v1'}/auth/verify-email?token=${token}`

  await transporter.sendMail({
    from: FROM,
    to,
    subject: 'CineSense – E-posta Adresinizi Doğrulayın',
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto">
        <h2 style="color:#e11d48">🎬 CineSense</h2>
        <p>Hoş geldiniz! Hesabınızı aktifleştirmek için aşağıdaki butona tıklayın:</p>
        <a href="${link}" style="display:inline-block;padding:12px 24px;background:#e11d48;color:#fff;border-radius:8px;text-decoration:none;font-weight:bold">
          E-postamı Doğrula
        </a>
        <p style="color:#888;font-size:12px;margin-top:24px">
          Bu link 24 saat geçerlidir. Eğer bu hesabı siz oluşturmadıysanız bu e-postayı görmezden gelin.
        </p>
      </div>
    `,
  })

  logger.info(`Verification email sent to ${to}`)
}

export async function sendPasswordResetEmail(to, token) {
  const link = `${BASE_URL}/reset-password?token=${token}`

  await transporter.sendMail({
    from: FROM,
    to,
    subject: 'CineSense – Şifre Sıfırlama',
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto">
        <h2 style="color:#e11d48">🎬 CineSense</h2>
        <p>Şifrenizi sıfırlamak için aşağıdaki butona tıklayın:</p>
        <a href="${link}" style="display:inline-block;padding:12px 24px;background:#e11d48;color:#fff;border-radius:8px;text-decoration:none;font-weight:bold">
          Şifremi Sıfırla
        </a>
        <p style="color:#888;font-size:12px;margin-top:24px">
          Bu link 1 saat geçerlidir. Eğer şifre sıfırlama talebinde bulunmadıysanız bu e-postayı görmezden gelin.
        </p>
      </div>
    `,
  })

  logger.info(`Password reset email sent to ${to}`)
}
