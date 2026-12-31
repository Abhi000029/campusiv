# Running CampusIV with Docker & PostgreSQL

CampusIV supports **both** local SQLite development (`campusiv.db`) and a production-style **Docker Compose + PostgreSQL 16** stack with zero code changes.

## Services in `docker-compose.yml`
| Service | Image / Build | Port | Purpose |
| :--- | :--- | :--- | :--- |
| `db` | `postgres:16-alpine` | `127.0.0.1:5432` | Persistent PostgreSQL database (`campusiv_postgres_data` volume) |
| `backend` | `backend/Dockerfile` | `127.0.0.1:8000` | FastAPI API; waits for DB, runs `alembic upgrade head`, seeds catalog |
| `frontend` | `frontend/Dockerfile` | `5173 -> 80` | Built React SPA served by Nginx with `/auth`, `/api`, `/health` reverse proxy |

## Quick Start (Docker Desktop Required)

1. From the `campusiv/` folder, optionally copy `.env.docker.example` to `.env.docker` and fill in `AI_API_KEY`, `SMTP_*`, `ADMIN_EMAILS`, and strong secrets:
   ```bash
   cp .env.docker.example .env.docker
   ```
   *(If you already have a `.env` file, Docker Compose reads it automatically.)*

2. Build and start the full stack:
   ```bash
   docker compose up --build -d
   ```
   Or with a dedicated Docker env file:
   ```bash
   docker compose --env-file .env.docker up --build -d
   ```

3. Open the app:
   - **Frontend:** `http://localhost:5173`
   - **API Swagger Docs:** `http://127.0.0.1:8000/docs`
   - **Health Check:** `http://localhost:5173/health`

## Common Commands

```bash
# Check container health & status
docker compose ps

# Follow backend logs (migrations, startup, requests)
docker compose logs -f backend

# Run Alembic migration status inside the backend container
docker compose exec backend alembic current

# Stop containers (keeps PostgreSQL data volume intact)
docker compose down

# Stop containers AND delete the PostgreSQL volume (fresh DB)
docker compose down -v
```

## Notes on PostgreSQL Compatibility
- `DATABASE_URL` automatically normalizes `postgres://` and `postgresql://` URLs to SQLAlchemy's modern **`postgresql+psycopg://`** driver (`psycopg` v3).
- SQLite `PRAGMA` hooks and Alembic batch table rewrites are enabled **only** when running on SQLite; PostgreSQL uses native connection pooling (`DB_POOL_SIZE`, `DB_MAX_OVERFLOW`) and native `ALTER TABLE` migrations.
- URL-encoded `%` characters inside PostgreSQL passwords are safely escaped for Alembic's `configparser`.
- In production behind HTTPS, set `APP_ENV=production`, `COOKIE_SECURE=true`, strong 32+ char JWT/OTP secrets, and a strong `POSTGRES_PASSWORD`.
