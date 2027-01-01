# Expense Tracker

Full-stack expense tracker with JWT authentication, Indian Rupee (₹) formatting, per-user data isolation, a Spring Boot 3.5 backend (Java 21 target, compatible with JDK 25), a React + Vite frontend, local Docker Compose, and AWS EC2/RDS + Jenkins deployment files.

## Stack

- **Backend (`backend/`)**: Java 21 (`maven.compiler.release=21`), Spring Boot 3.5.16, Maven, Spring Security, Spring Data JPA, PostgreSQL, jjwt `0.13.0`, Spring Boot Actuator
- **Frontend (`frontend/`)**: React 19, Vite, React Router (plain JavaScript), `en-IN` INR currency formatting
- **Database**: PostgreSQL 16 (local Docker container for dev, AWS RDS PostgreSQL 16 for prod, H2 in-memory for integration tests)
- **CI/CD & Prod**: Jenkinsfile (tests in Docker, image builds tagged by short SHA, health check, automatic rollback), nginx reverse proxy, optional Prometheus + Grafana stack

## Environment Variables

Copy `.env.example` to `.env` before running in production and replace the secrets:

```powershell
Copy-Item .env.example .env
```

All local variables are listed in `.env.example`. Production server variables are listed in `deploy/env.server.example`. `.gitignore` excludes `.env` and `*.pem`.

| Variable | Description |
| --- | --- |
| `POSTGRES_DB` | Database name for the local Postgres container |
| `POSTGRES_USER` | Database user for the local Postgres container |
| `POSTGRES_PASSWORD` | Database password for the local Postgres container |
| `POSTGRES_PORT` | Host port mapped to Postgres (`5432`) |
| `DB_URL` | JDBC URL used by Spring Boot (use `?sslmode=require` for AWS RDS) |
| `DB_USER` | JDBC username used by Spring Boot |
| `DB_PASSWORD` | JDBC password used by Spring Boot |
| `JWT_SECRET` | HS256 signing secret (minimum 32 bytes/characters; generate with `openssl rand -base64 48`) |
| `JWT_EXPIRATION_MINUTES` | JWT lifetime in minutes (`60`) |
| `CORS_ALLOWED_ORIGINS` | Allowed origins for direct dev calls (`http://localhost:5173`) |
| `BACKEND_PORT` | Host port mapped to backend (`8080`) |
| `FRONTEND_PORT` | Host port mapped to frontend nginx (`3000`) |

## Run Locally with Docker Compose

```powershell
docker compose up --build -d
```

- Open the app: http://localhost:3000
- Backend health check (public): http://localhost:8080/actuator/health (also proxied at http://localhost:3000/actuator/health)
- Stop containers:

```powershell
docker compose down
```

- Stop and remove database volume:

```powershell
docker compose down -v
```

## Run Tests & Build

Backend integration tests use an in-memory H2 database and verify user isolation, 401 on missing/fake/expired tokens, 401 with distinct `USER_NOT_FOUND` and `WRONG_PASSWORD` codes/messages on login, BCrypt hashing, JWT claims/expiry, validation, and public `/actuator/health`:

```powershell
cd backend
mvn test
```

Frontend production build:

```powershell
cd frontend
npm install
npm run build
```

## Run Locally (Without Full Docker Stack)

1. Start PostgreSQL (or run only the `postgres` service from Docker Compose):

```powershell
docker compose up -d postgres
```

2. Run the backend (uses dev defaults in `backend/src/main/resources/application.properties` if env vars are unset):

```powershell
cd backend
mvn spring-boot:run
```

3. In another terminal, run the frontend dev server (Vite proxies `/api` to `http://localhost:8080`):

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

## AWS Deployment Files

See the beginner step-by-step guide in [docs/AWS-SETUP.md](docs/AWS-SETUP.md).

| File | Purpose |
| --- | --- |
| `docker-compose.prod.yml` | Production Compose stack (`backend` with `-Xmx256m`, internal `frontend`, and public `caddy:2-alpine` on ports 80/443 with TLS volumes, no Postgres container, reads `/opt/expense-tracker/.env`) |
| `Caddyfile` | Caddy reverse proxy config for automatic HTTPS on `our-expense-tracker.duckdns.org` → `frontend:80` |
| `docker-compose.monitoring.yml` | Optional Prometheus + Grafana stack (start only after resizing above 1 GB RAM) |
| `monitoring/prometheus.yml` | Prometheus scrape config |
| `Jenkinsfile` | Declarative CI/CD pipeline (tests in Maven container, build, deploy on `main`, 90s backend container health check, rollback, cleanup keeping last 3 tags) |
| `deploy/setup-server.sh` | Idempotent EC2 setup (4 GB swap, Docker + Compose v2 with Ubuntu repo fallback, Java 21, Jenkins 384m heap / 1 executor, `psql`) |
| `deploy/rollback.sh` | Redeploys the previous good image tag from `/opt/expense-tracker/.last_good_tag` |
| `deploy/env.server.example` | Template for `/opt/expense-tracker/.env` on the server |
| `docs/AWS-SETUP.md` | Full beginner guide for EC2 + RDS + Jenkins + GitHub webhook |
| `.gitattributes` | Enforces LF line endings (`* text=auto eol=lf`) for shell scripts |

## API Summary

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register with `email` and `password` (min 8 chars, stored as BCrypt hash) |
| `POST` | `/api/auth/login` | Public | Authenticate and receive JWT (`sub` = user id, 60-minute expiry). Unknown email returns `401` (`USER_NOT_FOUND`); wrong password returns `401` (`WRONG_PASSWORD`). |
| `GET` | `/actuator/health` | Public | Service health check |
| `GET` | `/api/expenses` | Bearer JWT | List the authenticated user's expenses (optional `?category=...`) |
| `GET` | `/api/expenses/{id}` | Bearer JWT | Get one expense owned by the user (`404` otherwise) |
| `POST` | `/api/expenses` | Bearer JWT | Create an expense (`title`, `amount`, `category`, `spentOn`) |
| `PUT` | `/api/expenses/{id}` | Bearer JWT | Update an expense owned by the user (`404` otherwise) |
| `DELETE` | `/api/expenses/{id}` | Bearer JWT | Delete an expense owned by the user (`404` otherwise) |
