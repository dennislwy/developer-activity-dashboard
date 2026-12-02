# Developer Activity Dashboard

GitLab commit activity dashboard: a FastAPI backend with a sync worker ([backend/](backend/README.md)) and a React frontend ([frontend/](frontend/README.md)).

## Run with Docker

The root `docker-compose.yml` starts the API, the sync worker and the frontend.

1. Copy the environment file:

   ```sh
   cp .env.example .env
   ```

2. In `.env`, set `JWT_SECRET_KEY`, `CREDENTIAL_ENCRYPTION_KEY` and `SEED_ADMIN_PASSWORD`. The commands for the keys are in `.env.example`.
3. Build and start the stack:

   ```sh
   docker compose up -d --build
   ```

4. Create the admin user from the `SEED_ADMIN_*` values in `.env`:

   ```sh
   docker compose run --rm api python -m app.db.seed --admin-only
   ```

   Without `--admin-only`, the seed script also adds demo developers, projects and commits.

5. Open <http://localhost:8080>. On the Docker host, the Scalar API docs are on <http://localhost:8000/scalar>.

| Service | Purpose | Host port |
|---|---|---|
| `frontend` | nginx serves the built app and forwards `/api` to `api` | `FRONTEND_PORT` (8080) |
| `api` | Runs Alembic migrations, then the FastAPI app | `API_PORT` (8000), on `127.0.0.1` only |
| `worker` | GitLab sync worker; starts after `api` is healthy | – |
| `postgres` | Optional; only with `--profile postgres` | – |

SQLite data is kept in the `backend_data` volume, which the API and the worker share. To use PostgreSQL, set `DATABASE_URL` to the postgres URL in `.env` and run `docker compose --profile postgres up -d --build`.
