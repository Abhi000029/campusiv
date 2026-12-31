# CampusIV

> **Plan smarter. Visit better.**

CampusIV is an AI/ML-powered Industrial Visit (IV) planning platform for colleges. Students and faculty coordinators can discover partner companies, generate structured itineraries with Gemini, receive ML-based recommendations, and manage group trips.

This repository delivers **Phase 1**: the animated launch experience, passwordless OTP authentication, SQLite persistence with Alembic migrations, JWT httpOnly cookie sessions, AI/ML service scaffolds, and automated tests.

---

## Architecture Overview

```text
campusiv/
├── backend/
│   ├── alembic/                    # Schema migrations (0001_initial_schema)
│   ├── alembic.ini
│   ├── app/
│   │   ├── main.py                 # FastAPI app factory, CORS, security headers, lifespan
│   │   ├── core/
│   │   │   ├── config.py           # Pydantic Settings + python-dotenv (.env loader)
│   │   │   ├── security.py         # CSPRNG OTP, HMAC-SHA256 hashing, JWT encode/decode
│   │   │   ├── logging.py          # Structured logging + sensitive-field redaction
│   │   │   ├── exceptions.py       # Domain exceptions + centralized JSON error handlers
│   │   │   └── rate_limit.py       # Thread-safe sliding-window rate limiter
│   │   ├── db/
│   │   │   ├── base.py             # SQLAlchemy DeclarativeBase
│   │   │   ├── session.py          # Engine + SQLite WAL/FK pragmas + get_db dependency
│   │   │   └── init_db.py          # Idempotent table creation script
│   │   ├── models/                 # users, otp_codes, refresh_tokens (indexed)
│   │   ├── schemas/                # Pydantic v2 request/response envelopes
│   │   ├── services/
│   │   │   ├── otp_delivery.py     # Pluggable OTPDeliveryProvider ABC (+ SMS stub)
│   │   │   ├── email_service.py    # SMTP sender (dev console fallback in APP_ENV=development)
│   │   │   ├── otp_service.py      # Cooldown, expiry, 3-attempt limit, single-use burn
│   │   │   ├── auth_service.py     # Registration, login, verification, session revocation
│   │   │   ├── ai_service.py       # Scaffold: official google-genai SDK (AI_API_KEY)
│   │   │   └── recommendation_service.py  # Scaffold: scikit-learn TF-IDF recommender
│   │   └── routers/
│   │       ├── deps.py             # Rate limits, cookie/Bearer token extraction
│   │       ├── health.py           # GET /health
│   │       └── auth.py             # /auth/* endpoints
│   └── tests/                      # pytest unit & integration suite
├── frontend/
│   ├── src/
│   │   ├── api/                    # Fetch client (credentials: include) + auth API
│   │   ├── components/             # BrandLogo, SplashScreen, OtpInput, AuthLayout, Toast
│   │   ├── hooks/                  # useAuth, useToast, useCountdown
│   │   ├── pages/                  # LoginPage, RegisterPage, VerifyOtpPage, DashboardPage
│   │   └── types/                  # Shared TypeScript interfaces
│   ├── vite.config.ts              # Dev proxy forwarding /auth and /health to FastAPI
│   └── tailwind.config.js          # CampusIV design tokens (#0B1F3A, #2563EB, #14B8A6)
├── .env.example
├── requirements.txt
└── README.md
```

---

## Database Schema (SQLite: `campusiv.db`)

| Table | Key Columns | Indexes / Constraints |
|---|---|---|
| `users` | `id`, `full_name`, `email`, `phone`, `college`, `department`, `year`, `role` (`student`/`coordinator`), `is_verified`, `created_at`, `last_login` | Unique indexes on `email`, `phone` |
| `otp_codes` | `id`, `email`, `otp_hash`, `expires_at`, `attempts`, `is_used`, `created_at` | Indexes on `email`, `(email, created_at)` |
| `refresh_tokens` | `id`, `user_id` (FK -> `users.id` ON DELETE CASCADE), `token_hash`, `expires_at`, `revoked`, `created_at` | Unique index on `token_hash`, index on `user_id` |

All queries use parameterized SQLAlchemy ORM statements. Plain-text OTPs and raw refresh tokens are never persisted.

---

## API Reference

Interactive Swagger UI: `http://127.0.0.1:8000/docs`  
ReDoc: `http://127.0.0.1:8000/redoc`

| Method | Path | Purpose | Status Codes |
|---|---|---|---|
| `GET` | `/health` | Service and database health check | `200` |
| `POST` | `/auth/register` | Validate profile, save pending user, send 6-digit OTP | `201`, `409`, `422`, `429` |
| `POST` | `/auth/login` | Send 6-digit OTP to existing user email | `200`, `404`, `422`, `429` |
| `POST` | `/auth/verify-otp` | Verify OTP, mark verified, issue JWT httpOnly cookies | `200`, `400`, `404`, `422` |
| `POST` | `/auth/resend-otp` | Resend OTP respecting 30s cooldown & rate limits | `200`, `404`, `422`, `429` |
| `GET` | `/auth/me` | Fetch authenticated user (cookie or Bearer header) | `200`, `401` |
| `POST` | `/auth/logout` | Revoke refresh token in DB and clear cookies | `200` |

### Consistent Response Envelopes

Success:
```json
{
  "success": true,
  "message": "Verification code sent to your registered email.",
  "data": { "email": "priya@nitt.edu", "expires_in_seconds": 300, "resend_cooldown_seconds": 30, "channel": "email" }
}
```

Error:
```json
{
  "success": false,
  "error": {
    "code": "OTP_INVALID",
    "message": "Invalid verification code. 2 attempt(s) remaining.",
    "details": { "remaining_attempts": 2 }
  }
}
```

---

## Setup & Run Instructions

### 1. Configure Environment Variables

From the `campusiv/` root directory:

```bash
cp .env.example .env
```

For Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Generate strong secrets for `JWT_SECRET_KEY`, `JWT_REFRESH_SECRET_KEY`, and `OTP_PEPPER_SECRET` before deploying to staging/production:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

- **Local Development**: Leave `SMTP_HOST=` empty and `APP_ENV=development` — OTP codes are printed clearly to the backend console.
- **SMTP Email**: Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, and `SMTP_FROM_EMAIL`.
- **Future AI Layer**: Set `AI_API_KEY` to your Gemini API key (loaded strictly via `python-dotenv`, never hardcoded).

### 2. Backend Setup & Run

```bash
cd campusiv
python -m venv .venv

# Windows PowerShell
.\.venv\Scripts\Activate.ps1
# macOS / Linux
source .venv/bin/activate

pip install -r requirements.txt

# Apply database migrations (creates campusiv.db)
cd backend
alembic upgrade head

# Start FastAPI dev server
uvicorn app.main:app --reload --port 8000
```

API will be available at `http://127.0.0.1:8000` (Swagger at `http://127.0.0.1:8000/docs`).

### 3. Frontend Setup & Run

In a second terminal:

```bash
cd campusiv/frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/auth` and `/health` to `http://127.0.0.1:8000` so `httpOnly` session cookies work seamlessly during local development.

### 4. Run Automated Tests

```bash
cd campusiv/backend
pytest -v
```

---

## Key Design Decisions

1. **Passwordless HMAC-SHA256 OTP**: OTP codes are generated with Python's `secrets` module and hashed via HMAC-SHA256 bound to the normalized email + `OTP_PEPPER_SECRET`. Verification uses `hmac.compare_digest` to prevent timing attacks, burns codes immediately upon success or max attempts, and enforces 5-minute expiry and 30s resend cooldowns.
2. **Pluggable OTP Delivery (`OTPDeliveryProvider`)**: Business logic never depends directly on SMTP. Swapping in Twilio or MSG91 in a later phase only requires implementing `send_otp()` and switching `OTP_DELIVERY_CHANNEL=sms`.
3. **Dual Auth Support (httpOnly Cookie Primary + Bearer Fallback)**: Browsers authenticate via `httpOnly`, `SameSite=lax` cookies (mitigating XSS token theft), while `Authorization: Bearer` remains supported for mobile apps, Swagger, and API testing. Refresh tokens are stored SHA-256 hashed in SQLite and revoked server-side on logout.
4. **Re-registration Grace Handling**: If a student starts registering, leaves before verifying, and submits again later, the pending unverified record updates and receives a fresh OTP instead of locking them out with a `409`.
5. **Production Secret Guard**: In `APP_ENV=production`, startup fails fast if default/placeholder JWT or OTP pepper secrets are detected.
6. **Accessible 60fps Launch Animation**: Splash screen animates pure SVG paths (`pathLength`) and GPU-composited transforms via Framer Motion while respecting `prefers-reduced-motion`.

---

## Roadmap (Later Phases)

- **Phase 2 — Company Listing & AI Itinerary Generator**
  - Verified company catalog with domain tags, city, capacity, fee, and visit slots (`companies` table + `/api/v1/companies` router).
  - Gemini-powered itinerary drafting via `app/services/ai_service.py` using `AI_API_KEY`.
- **Phase 3 — ML Recommendations & Trip/Group Management**
  - Content-based + collaborative company ranking via `app/services/recommendation_service.py` (scikit-learn).
  - Trip builder, student rosters, consent forms, faculty approval workflow, and bookings.
- **Phase 4 — Admin Panel & Operations**
  - Company verification workflow, college onboarding, SMS OTP rollout (Twilio/MSG91), Redis-backed rate limiting, analytics dashboards, and audit logs.
