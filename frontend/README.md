# Developer Activity Dashboard — Frontend

React + TypeScript + Vite single-page application for the **Developer Activity Dashboard**, connected to the FastAPI `/api/v1` backend.

## Prerequisites

- Node.js 20+
- `pnpm` 10+ (lockfile: `pnpm-lock.yaml`)
- Running FastAPI backend at `http://127.0.0.1:8000` (see `../backend/README.md`)

## Quick Start

### Using the PowerShell script (Windows)

From the repository root:

```powershell
.\frontend\start-frontend.ps1
```

The script runs `pnpm install` automatically when `node_modules` is missing and starts the Vite dev server at `http://localhost:5173`.

| Parameter | Default | Description |
| --- | --- | --- |
| `-BindHost` | `localhost` | Interface address to bind Vite to |
| `-Port` | `5173` | TCP port to listen on |
| `-Open` | `false` | Open the app in the default browser on startup |
| `-Install` | `false` | Force `pnpm install` before starting the server |

Example:

```powershell
.\frontend\start-frontend.ps1 -Install -Open
```

### Manual commands

```bash
cd frontend
pnpm install
pnpm dev
```

Open `http://localhost:5173`. Vite proxies all `/api/*` requests directly to `http://127.0.0.1:8000`.

## Environment Variables

Copy `.env.example` to `.env.local` if you need to override the API base path:

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/api/v1` | Base URL prefix for all backend REST requests |

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the Vite development server on port `5173` |
| `pnpm typecheck` | Run strict TypeScript project checks (`tsc -b --noEmit`) |
| `pnpm lint` | Run ESLint across `src/` and `tests/` |
| `pnpm test` | Execute Vitest + Testing Library unit and integration tests |
| `pnpm build` | Typecheck and build the production bundle in `dist/` |
| `pnpm preview` | Preview the built production bundle locally |

## Architecture Documentation

See [`docs/how-frontend-works.md`](docs/how-frontend-works.md) for detailed architecture notes covering routing, authentication, global filter serialization, TanStack Query hooks, and chart rendering.
