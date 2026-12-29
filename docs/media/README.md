# Preview Media Assets (`docs/media/`)

This folder stores the desktop preview PNGs, the animated showcase GIF, sample developer photo avatars, and the reproducible generator script referenced by the root [`README.md`](../../README.md).

All screenshots use an **isolated temporary SQLite database** seeded with fictional ACME engineering data. Running the generator never modifies `backend/data/app.db` and never exposes private repository or employee data.

## Asset Inventory

All static screenshots are captured at **`1920 × 1440`** (4:3 high-resolution desktop viewport) with `Last 30 days` selected and authenticated as the fictional admin user **Dennis Lee** (`dennis.lee@acme.dev`).

| File | Resolution | Theme | View & Highlights |
| --- | --- | --- | --- |
| `dashboard-showcase.gif` | `1280 × 960` | Light + Dark | Animated walkthrough cycling through all 12 feature screenshots (`2.4s` hold, `0.35s` crossfade, 10 fps, palette-optimized) |
| `dashboard-overview.png` | `1920 × 1440` | Light | Dashboard (**By developer**): FilterBar with **Outlier cap** & **Share**, **Export summary CSV**, KPI cards with period deltas, **Lines changed**, and **Developer contribution** |
| `dashboard-dark.png` | `1920 × 1440` | Dark | Dashboard (**By repository**): vertical-flow 3-column **Repository breakdown** with active developer avatar stacks and **Lines changed** |
| `activity-trends.png` | `1920 × 1440` | Light | Dashboard **Code activity (Daily)**, **Code activity (Weekly)** (14+ day ranges), **Code activity (Weekday)**, and local-timezone **Code activity (Hour)** charts |
| `insights-and-churn.png` | `1920 × 1440` | Light | Dashboard **Language & file-type breakdown** alongside **Commit size & code churn** (XS–XL spread, avg/median/P90, net lines, additions vs. deletions balance) |
| `projects-groups.png` | `1920 × 1440` | Light | Projects page: **Active product groups** cards and expanded **Project comparison** tree with avatar stacks |
| `project-group-detail.png` | `1920 × 1440` | Light | Individual product group page (`Cloud Platform`): **Extends exclusion rules** badge, **File exclusion rules** action, KPIs with period deltas, **Lines changed**, and **Developer contribution** |
| `project-detail.png` | `1920 × 1440` | Light | Individual project page (`Core API`): KPIs with period deltas, **Code activity (Daily)**, **Developer contribution**, and **Code activity (Weekly)** |
| `project-hotspots.png` | `1920 × 1440` | Light | Individual project page (`Core API`): **Code hotspots** (**Top files** / **Top folders**, **By lines** / **By commits**, search filter, language pills, and **Devs** avatar stacks) |
| `developers-overview.png` | `1920 × 1440` | Light | Developers page: **Developer summary cards** (3 photo avatars + 3 initials avatars) and stacked **Developer contributions** |
| `developer-detail.png` | `1920 × 1440` | Light | Individual developer page (`Dennis Lee`): photo avatar header, 12-month **Activity matrix** (**Commits / Lines** toggle, click-to-filter days), KPIs, **Code activity (Daily)**, and searchable 4-per-page **Project distribution** |
| `commits-modal.png` | `1920 × 1440` | Light | **Commit activity** explorer with the **Commit detail** modal open (raw vs. counted lines, excluded generated file badge, SHA copy, branch tag, clickable links) |
| `sync-file-exclusions.png` | `1920 × 1440` | Light | **Sync** page with **File exclusion rules** expanded (41 default glob patterns, GitLab generated-file toggle, indexed commit coverage, and synced repository table) |
| `avatars/*.png` | `192 × 192` | — | Fictional studio portraits (`dennis-lee.png`, `maya-lin.png`, `sofia-reyes.png`, each `< 50 KB`) loaded into the demo DB |

## Prerequisites

1. **Backend virtual environment** installed (`backend/.venv` via `uv sync` in `backend/`).
2. **Production frontend bundle** built (`frontend/dist` via `pnpm build` in `frontend/`).
3. **`agent-browser`** CLI installed on `PATH` (`npm i -g agent-browser && agent-browser install`).
4. **`ffmpeg`** installed on `PATH` (required to assemble `dashboard-showcase.gif` and resize custom avatars).

## Recreating All Assets (One Command)

First rebuild the frontend if UI code has changed, then run [`generate_assets.py`](generate_assets.py) from the repository root:

### Windows (PowerShell)

```powershell
cd frontend; pnpm build; cd ..
backend\.venv\Scripts\python.exe docs\media\generate_assets.py
```

### Linux / macOS

```sh
(cd frontend && pnpm build)
backend/.venv/bin/python docs/media/generate_assets.py
```

### Script Options

| Flag | Default | Description |
| --- | --- | --- |
| `--width` | `1920` | Browser viewport width in pixels |
| `--height` | `1440` | Browser viewport height in pixels |
| `--gif-width` | `1280` | Output width of `dashboard-showcase.gif` (height scales proportionally) |
| `--port` | `18421` | Temporary localhost port used by the embedded FastAPI + static SPA server |
| `--skip-gif` | `false` | Capture the 12 PNG screenshots only and skip `ffmpeg` GIF assembly |

Example (re-capture PNGs only on a different port):

```powershell
backend\.venv\Scripts\python.exe docs\media\generate_assets.py --port 19000 --skip-gif
```

## How the Generator Works

1. **Temporary database**: Creates a temporary directory (`tempfile.TemporaryDirectory`) with `demo_preview.db` and creates all SQLAlchemy tables via `Base.metadata.create_all`.
2. **Deterministic fictional seed** (`random.Random(20261210)`):
   - **Admin login**: `Dennis Lee` (`dennis.lee@acme.dev`, username `dennis.lee`, role `admin`).
   - **6 ACME developers** (mix of photo + initials avatars):
     - Photo avatars (`docs/media/avatars/*.png`): `Dennis Lee`, `Maya Lin`, `Sofia Reyes`.
     - Initials avatars: `Liam Patel` (`LP`), `Noah Kim` (`NK`), `Hannah Osei` (`HO`).
   - **GitLab hierarchy**: 1 root group (`acme`) + 3 product groups (`Cloud Platform` with group-level `extend` exclusion rules, `Vision & AI`, `Developer Tools`) containing 10 repositories with succeeded sync runs.
   - **Commit history**: 365 days of indexed commits with per-file stats (including excluded generated files such as `openapi.json`) spread across weekdays, working hours (`Asia/Kuala_Lumpur`), and branches (`main`, `develop`, `feat/reporting-v2`, `fix/sync-stability`) so the 12-month **Activity matrix** fills across all 52 weeks.
3. **Self-contained server**: Mounts `frontend/dist` onto `create_app(settings)` and runs Uvicorn in a background thread on `127.0.0.1:<port>`.
4. **Headless capture**: Authenticates via `POST /api/v1/auth/login`, injects `dad_access_token` into `localStorage` via `agent-browser --session docs-media-generator eval -b <base64>` (base64 encoding avoids Windows `cmd.exe` quoting issues), selects `Last 30 days`, blurs button focus rings, and saves all 12 PNGs into `docs/media/`.
5. **GIF assembly**: Runs two-pass `ffmpeg` (`xfade` + `palettegen` + `paletteuse` with `dither=sierra2_4a`) over `SHOWCASE_SEQUENCE` to write `docs/media/dashboard-showcase.gif`.
6. **Cleanup**: Always closes the `agent-browser` session, stops Uvicorn, and deletes the temporary database directory.

## Updating Sample Photo Avatars

Developer avatars in this application have an ideal size of `192 × 192` px and a maximum size of `200 KB`. To replace or add a sample photo avatar under `docs/media/avatars/`:

1. Save a square portrait image (AI-generated or royalty-free fictional headshot; never use real private employee photos).
2. Resize and crop it to `192 × 192` px PNG with `ffmpeg`:

   ```sh
   ffmpeg -y -i source-portrait.jpg -vf "scale=192:192:force_original_aspect_ratio=increase,crop=192:192" docs/media/avatars/new-dev.png
   ```

3. Reference the filename in `DEMO_DEVS` inside [`generate_assets.py`](generate_assets.py) and re-run the script.

## Notes for AI Agents

- Always run `pnpm build` in `frontend/` before running `generate_assets.py` so `frontend/dist` reflects the latest UI changes.
- On Windows, run `generate_assets.py` outside restricted sandboxes because `aiosqlite` async loops, localhost port binding, and Chrome CDP (`agent-browser`) require local socket access.
- After regenerating assets, visually inspect every updated PNG to confirm clean contrast, no clipped headings under the sticky topbar, no stray focus outlines, and no private data before updating `README.md` or committing.
