# Deployment Guide — VeloceCRM

## 1. Environment Variables
Copy `backend/.env.example` -> `backend/.env` and `frontend/.env.example` -> `frontend/.env.local`.
- **Database:** Set `DATABASE_URL=pglite://./data/veloce-pglite` for zero-daemon local mode or `postgresql://user:pass@host:5432/velocecrm?sslmode=require` for managed PostgreSQL 16.
- **Cache/Queue:** Leave `REDIS_URL` blank for local in-process worker & memory TTL cache; set `REDIS_URL=rediss://...` in production for BullMQ + Redis.
- **External Integrations:** Provide `GEMINI_API_KEY`, `RESEND_API_KEY`, and `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` when enabling live production APIs; omit them to run in Sandbox mode.

## 2. Docker Compose (PostgreSQL 16 + Redis 7 + API + Web)
```bash
docker compose up -d --build
docker compose exec backend npx prisma migrate deploy
docker compose exec backend npm run db:seed
```

## 3. Managed Cloud Deployment (Vercel + Render / AWS)
1. **Database:** Provision PostgreSQL 16 (Neon / RDS / Render) and Redis 7 (Upstash / Render Redis).
2. **Backend (Render / ECS):** Build `backend/Dockerfile`, set production env vars, run `npx prisma migrate deploy` as release command, and configure `/api/v1/health` as readiness probe.
3. **Frontend (Vercel):** Set root directory to `frontend/`, configure `NEXT_PUBLIC_API_URL=https://api.your-domain.com/api/v1`, and deploy.
