# Expense Tracker

Full-stack expense tracker with JWT authentication, per-user data isolation, a Spring Boot 3.5 backend (Java 21 target, compatible with JDK 25), a React + Vite frontend, and Docker Compose deployment behind nginx.

## Stack

- **Backend (`backend/`)**: Java 21 (`maven.compiler.release=21`), Spring Boot 3.5.16, Maven, Spring Security, Spring Data JPA, PostgreSQL, jjwt `0.13.0`, Spring Boot Actuator
- **Frontend (`frontend/`)**: React 19, Vite, React Router (plain JavaScript)
- **Database**: PostgreSQL 16 (H2 in-memory for integration tests)
- **Deployment**: Docker Compose (`postgres`, `backend`, `frontend` served by nginx with `/api/` reverse proxy)

## Environment Variables

Copy `.env.example` to `.env` before running in production and replace the secrets:

```powershell
Copy-Item .env.example .env
```

All variables are listed in `.env.example`. `.env` is excluded by `.gitignore`.

| Variable | Description |
| --- | --- |
| `POSTGRES_DB` | Database name for the Postgres container |
| `POSTGRES_USER` | Database user for the Postgres container |
| `POSTGRES_PASSWORD` | Database password for the Postgres container |
| `POSTGRES_PORT` | Host port mapped to Postgres (`5432`) |
| `DB_URL` | JDBC URL used by Spring Boot |
| `DB_USER` | JDBC username used by Spring Boot |
| `DB_PASSWORD` | JDBC password used by Spring Boot |
| `JWT_SECRET` | HS256 signing secret (minimum 32 bytes/characters) |
| `JWT_EXPIRATION_MINUTES` | JWT lifetime in minutes (`60`) |
| `CORS_ALLOWED_ORIGINS` | Allowed origins for direct local dev calls (`http://localhost:5173`) |
| `BACKEND_PORT` | Host port mapped to backend (`8080`) |
| `FRONTEND_PORT` | Host port mapped to frontend nginx (`3000`) |

## Run with Docker Compose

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

## Run Tests

Backend integration tests use an in-memory H2 database and verify user isolation, 401 on missing/fake/expired tokens, 401 with identical messages for wrong email and wrong password, BCrypt hashing, JWT claims/expiry, validation, and public `/actuator/health`:

```powershell
cd backend
mvn test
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

## API Summary

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register with `email` and `password` (min 8 chars, stored as BCrypt hash) |
| `POST` | `/api/auth/login` | Public | Authenticate and receive JWT (`sub` = user id, 60-minute expiry) |
| `GET` | `/actuator/health` | Public | Service health check |
| `GET` | `/api/expenses` | Bearer JWT | List the authenticated user's expenses (optional `?category=...`) |
| `GET` | `/api/expenses/{id}` | Bearer JWT | Get one expense owned by the user (`404` otherwise) |
| `POST` | `/api/expenses` | Bearer JWT | Create an expense (`title`, `amount`, `category`, `spentOn`) |
| `PUT` | `/api/expenses/{id}` | Bearer JWT | Update an expense owned by the user (`404` otherwise) |
| `DELETE` | `/api/expenses/{id}` | Bearer JWT | Delete an expense owned by the user (`404` otherwise) |
