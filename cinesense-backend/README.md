# 🎬 CineSense Backend

Node.js + Express + Socket.io + Prisma + Claude AI ile yazılmış film öneri ve watch party backend'i.

---

## Mimari

```
src/
├── index.js              # HTTP server + Socket.io başlatma
├── app.js                # Express app, middleware, rotalar
├── routes/               # Route tanımları
│   ├── auth.js           # /api/v1/auth/*
│   ├── movies.js         # /api/v1/movies/*
│   ├── recommend.js      # /api/v1/recommend
│   ├── users.js          # /api/v1/users/*
│   └── reviews.js        # /api/v1/reviews/*
├── controllers/          # İş mantığı
│   ├── authController.js
│   ├── moviesController.js
│   ├── recommendController.js
│   ├── usersController.js
│   └── reviewsController.js
├── services/
│   ├── recommendService.js   # Claude AI + fallback öneri motoru
│   ├── tmdbService.js        # TMDB API entegrasyonu
│   └── emailService.js       # Nodemailer (doğrulama + şifre sıfırlama)
├── middleware/
│   ├── auth.js           # JWT doğrulama
│   ├── validate.js       # express-validator
│   ├── rateLimiter.js    # Rate limiting
│   └── errorHandler.js   # Global hata yönetimi
├── socket/
│   └── index.js          # Socket.io Watch Party mantığı
└── utils/
    ├── jwt.js            # Token üretme/doğrulama
    ├── prisma.js         # Prisma client singleton
    ├── redis.js          # Önbellek yardımcıları
    ├── logger.js         # Winston logger
    └── passport.js       # Google + GitHub OAuth stratejileri
prisma/
├── schema.prisma         # Veritabanı şeması
└── seed.js               # Demo veri
```

---

## Kurulum

### 1. Bağımlılıkları yükle

```bash
npm install
```

### 2. Ortam değişkenlerini ayarla

```bash
cp .env.example .env
# .env dosyasını düzenle
```

Gerekli API anahtarları:
- **TMDB_API_KEY** → https://www.themoviedb.org/settings/api (ücretsiz)
- **ANTHROPIC_API_KEY** → https://console.anthropic.com
- **DATABASE_URL** → PostgreSQL bağlantı dizisi
- **JWT_SECRET** + **REFRESH_TOKEN_SECRET** → güvenli rastgele dizeler

### 3. Veritabanını hazırla

```bash
# PostgreSQL çalışıyor olmalı
npm run db:push       # Şemayı uygula
npm run db:generate   # Prisma client oluştur
npm run db:seed       # Demo veri ekle (opsiyonel)
```

### 4. Redis (opsiyonel ama önerilir)

```bash
# macOS
brew install redis && brew services start redis

# Docker
docker run -d -p 6379:6379 redis:alpine
```

Redis yoksa önbellekleme devre dışı kalır, sistem çalışmaya devam eder.

### 5. Geliştirme sunucusunu başlat

```bash
npm run dev
# → http://localhost:5000
```

---

## API Referansı

### Auth

| Method | Path | Auth | Açıklama |
|--------|------|------|----------|
| POST | `/api/v1/auth/register` | - | Kayıt |
| POST | `/api/v1/auth/login` | - | Giriş |
| POST | `/api/v1/auth/logout` | ✓ | Çıkış |
| POST | `/api/v1/auth/refresh` | cookie | Token yenile |
| GET  | `/api/v1/auth/verify-email` | - | E-posta doğrula |
| POST | `/api/v1/auth/forgot-password` | - | Şifre sıfırlama e-postası |
| POST | `/api/v1/auth/reset-password` | - | Şifre sıfırla |
| GET  | `/api/v1/auth/oauth/google` | - | Google OAuth |
| GET  | `/api/v1/auth/oauth/github` | - | GitHub OAuth |

### Filmler

| Method | Path | Auth | Açıklama |
|--------|------|------|----------|
| GET  | `/api/v1/movies/search?q=&genre=&year=&rating=&language=` | opt | Arama |
| GET  | `/api/v1/movies/:movieId` | opt | Film detayı |
| POST | `/api/v1/movies/:movieId/explain` | opt | AI açıklama |
| POST | `/api/v1/movies/:movieId/ratings` | ✓ | Değerlendirme ekle |
| PUT  | `/api/v1/movies/:movieId/ratings` | ✓ | Değerlendirme güncelle |

### Öneri

| Method | Path | Auth | Açıklama |
|--------|------|------|----------|
| POST | `/api/v1/recommend` | opt | AI film önerisi al |

Body:
```json
{
  "moodProfile": {
    "moodScore": 7,
    "viewingContext": "friends",
    "availableTime": "90to120",
    "intensity": "medium",
    "genres": ["Comedy", "Drama"],
    "language": "English"
  }
}
```

### Kullanıcı

| Method | Path | Auth | Açıklama |
|--------|------|------|----------|
| GET    | `/api/v1/users/me` | ✓ | Profil |
| PUT    | `/api/v1/users/me` | ✓ | Profil güncelle |
| GET    | `/api/v1/users/me/watchlist` | ✓ | İzleme listesi |
| POST   | `/api/v1/users/me/watchlist` | ✓ | Listeye ekle |
| DELETE | `/api/v1/users/me/watchlist/:movieId` | ✓ | Listeden çıkar |
| PATCH  | `/api/v1/users/me/watchlist/:movieId` | ✓ | Durumu güncelle |
| GET    | `/api/v1/users/me/history` | ✓ | İzleme geçmişi |

### Yorumlar

| Method | Path | Auth | Açıklama |
|--------|------|------|----------|
| POST | `/api/v1/reviews/:reviewId/report` | ✓ | Yorum raporla |

---

## Socket.io – Watch Party

```
Bağlantı: ws://localhost:5000
Auth: socket.handshake.auth.token (JWT, opsiyonel)

Olaylar (emit):
  party:join          { sessionCode }
  party:start         (sadece host)
  party:submit-mood   { moodProfile }

Olaylar (dinle):
  party:participant-joined  { participant, participants }
  party:participant-left    { participantId, participants }
  party:participant-ready   { participantId, participants }
  party:started             { timestamp }
  party:results             { results: Movie[] }
  party:error               { message }
```

---

## Ortam Değişkenleri

| Değişken | Zorunlu | Açıklama |
|----------|---------|----------|
| `DATABASE_URL` | ✓ | PostgreSQL bağlantı dizisi |
| `JWT_SECRET` | ✓ | Access token sırrı |
| `REFRESH_TOKEN_SECRET` | ✓ | Refresh token sırrı |
| `TMDB_API_KEY` | ✓ | TMDB API anahtarı |
| `ANTHROPIC_API_KEY` | ✓ | Claude API anahtarı |
| `REDIS_URL` | - | Redis (varsayılan: localhost:6379) |
| `SMTP_*` | - | E-posta için |
| `GOOGLE_CLIENT_ID/SECRET` | - | Google OAuth için |
| `GITHUB_CLIENT_ID/SECRET` | - | GitHub OAuth için |
| `FRONTEND_URL` | - | CORS için (varsayılan: localhost:5173) |
