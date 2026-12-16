- Use `vite` and `pnpm`.
- Use React 19, TypeScript, shadcn/ui, and Tailwind CSS v4.

## Automatic documentation update

When frontend code changes, create or update the matching Markdown doc in `docs/` in the same pass:

- **App architecture, routes, state, charts, or user workflows** (`src/App.tsx`, `src/pages/`, `src/components/`, `src/context/`, `src/hooks/`, `src/lib/`): `docs/how-frontend-works.md`.

Rules for every updated doc:
- Follow `docs/templates/<name>.template.md` when present to keep headings, tables, and diagrams consistent.
- Set `**Last Updated: YYYY-MM-DD HH:mm:ss**` at the top of the file.
- Verify every modified route, component, workflow, or test inventory entry is reflected accurately, then follow `docs/AGENTS.md` for `docs/show-me-html/` regeneration.

## Automatic documentation update

When frontend code changes, create or update the matching Markdown doc in `docs/` in the same pass:

- **App architecture, routes, state, charts, or user workflows** (`src/App.tsx`, `src/pages/`, `src/components/`, `src/context/`, `src/hooks/`, `src/lib/`): `docs/how-frontend-works.md`.

Rules for every updated doc:
- Follow `docs/templates/<name>.template.md` when present to keep headings, tables, and diagrams consistent.
- Set `> Last Updated: YYYY-MM-DD HH:mm:ss` at the top of the file.
- Verify every modified route, component, workflow, or test inventory entry is reflected accurately, then follow `docs/AGENTS.md` for `docs/show-me-html/` regeneration.

# For non-claude code agents only

- Follow coding rules in `.claude/rules`.
