- Use `uv` as the Python package manager.

## Automatic documentation update

When backend code changes, create or update the matching Markdown doc in `docs/` in the same pass:

- **API routes/schemas** (`app/api/`): `docs/endpoints.md` (grouped by domain section).
- **Database tables/migrations** (`app/domains/*/models.py`, `alembic/versions/`): `docs/database.md` (grouped by domain section).
- **Sync worker/ingestion** (`app/worker_main.py`, `app/domains/sync/`): `docs/how-sync-worker-works.md`.
- **Core architecture/config/auth** (`app/main.py`, `app/core/`): `docs/how-backend-works.md`.

Rules for every updated doc:
- Follow `docs/templates/<name>.template.md` when present (for example, `docs/templates/database.template.md` for `docs/database.md`) to keep headings, tables, and diagrams consistent.
- Set `**Last Updated: YYYY-MM-DD HH:mm:ss**` at the top of the file.
- Verify every modified endpoint, table/column, or behavior is reflected accurately, then follow `docs/AGENTS.md` for `docs/show-me-html/` regeneration.

# For non-claude code agents only

- Follow coding rules in `.claude/rules`.
