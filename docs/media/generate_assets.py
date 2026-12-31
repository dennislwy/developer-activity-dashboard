"""Reproducible screenshot and showcase GIF generator for docs/media/.

Seeds a temporary isolated SQLite database with fictional ACME engineering data
(leaving backend/data/app.db untouched), serves the built React frontend plus the
FastAPI backend on a temporary localhost port, captures 1920x1440 desktop PNGs via
`agent-browser`, and builds an optimized `dashboard-showcase.gif` via `ffmpeg`.

Usage (from repository root):
    backend/.venv/Scripts/python.exe docs/media/generate_assets.py
    # or on Linux / macOS:
    backend/.venv/bin/python docs/media/generate_assets.py
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import hashlib
import json
import random
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

MEDIA_DIR = Path(__file__).resolve().parent
AVATARS_DIR = MEDIA_DIR / "avatars"
REPO_ROOT = MEDIA_DIR.parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
FRONTEND_DIST = REPO_ROOT / "frontend" / "dist"
SESSION_NAME = "docs-media-generator"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from cryptography.fernet import Fernet  # noqa: E402
from fastapi.responses import FileResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
import uvicorn  # noqa: E402

import app.db.models  # noqa: E402, F401
from app.core.config import Settings  # noqa: E402
from app.core.security import CredentialCipher, hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import create_engine_from_url, create_session_factory  # noqa: E402
from app.domains.auth.repository import UserRepository  # noqa: E402
from app.domains.commits.models import Commit, CommitBranch, CommitFile  # noqa: E402
from app.domains.developers.repository import DeveloperRepository  # noqa: E402
from app.domains.integrations.models import IntegrationConnection  # noqa: E402
from app.domains.projects.models import GitLabGroup, Project  # noqa: E402
from app.domains.sync.models import ProjectSyncState, SyncRun  # noqa: E402
from app.main import create_app  # noqa: E402


# Fictional ACME engineering team: 3 photo avatars + 3 initials avatars.
DEMO_DEVS: list[tuple[str, str, str, str, str, str | None]] = [
    ("Dennis Lee", "Staff Engineer", "#0072B2", "#dceeff", "dennis.lee@acme.dev", "dennis-lee.png"),
    ("Maya Lin", "Senior Backend Engineer", "#009E73", "#d4f1e8", "maya.lin@acme.dev", "maya-lin.png"),
    ("Sofia Reyes", "Frontend Lead", "#E69F00", "#fef3d6", "sofia.reyes@acme.dev", "sofia-reyes.png"),
    ("Liam Patel", "Platform Engineer", "#CC79A7", "#f6e0ec", "liam.patel@acme.dev", None),
    ("Noah Kim", "ML Engineer", "#56B4E9", "#dff2fc", "noah.kim@acme.dev", None),
    ("Hannah Osei", "Full-Stack Developer", "#D55E00", "#fce3d2", "hannah.osei@acme.dev", None),
]

DEMO_GROUPS = [
    (100, None, "Acme Engineering", "acme", "acme", "Core engineering organization"),
    (101, 100, "Cloud Platform", "cloud-platform", "acme/cloud-platform", "Core APIs, auth, and billing infrastructure"),
    (102, 100, "Vision & AI", "vision-ai", "acme/vision-ai", "Real-time video analytics and inference pipelines"),
    (103, 100, "Developer Tools", "developer-tools", "acme/developer-tools", "Web console, CLI, and shared UI libraries"),
]

DEMO_PROJECTS = [
    (2001, 101, "Core API", "acme/cloud-platform/core-api", "Primary FastAPI gateway and reporting services", "#0072B2"),
    (2002, 101, "Auth Gateway", "acme/cloud-platform/auth-gateway", "OIDC token issuance, RBAC, and session lifecycle", "#009E73"),
    (2003, 101, "Billing Engine", "acme/cloud-platform/billing-engine", "Subscription metering and invoice ledger", "#E69F00"),
    (2004, 101, "Notification Hub", "acme/cloud-platform/notification-hub", "Webhook dispatcher and real-time event fanout", "#CC79A7"),
    (2005, 102, "Stream Worker", "acme/vision-ai/stream-worker", "Distributed RTSP stream ingestion worker", "#56B4E9"),
    (2006, 102, "Inference Engine", "acme/vision-ai/inference-engine", "Model serving and embedding extraction pipeline", "#D55E00"),
    (2007, 102, "Edge Telemetry", "acme/vision-ai/edge-telemetry", "Device health metrics and heartbeat collector", "#332288"),
    (2008, 103, "Web Console", "acme/developer-tools/web-console", "React + TypeScript analytics web application", "#44AA99"),
    (2009, 103, "CLI Toolkit", "acme/developer-tools/cli-toolkit", "Developer provisioning and migration CLI", "#882255"),
    (2010, 103, "Design System", "acme/developer-tools/design-system", "Accessible UI tokens and chart primitives", "#999933"),
]

COMMIT_TITLES = [
    "feat(analytics): add monthly activity rollups for multi-month ranges",
    "fix(sync): retry transient GitLab 502 responses with jittered backoff",
    "refactor(auth): tighten refresh token rotation and audit last login",
    "feat(ui): render active developer avatar stacks on group summary cards",
    "perf(queries): add composite index on commits(project_id, committed_at)",
    "feat(workers): stream batch diff stats with bounded concurrency",
    "fix(charts): collapse stacked chart legends beyond ten active repos",
    "feat(projects): reconcile moved repository namespaces during group sync",
    "chore(ci): pin container digests and enable strict typecheck gate",
    "feat(export): sanitize formula prefixes in full-dataset CSV exports",
    "fix(timezone): apply browser IANA timezone to weekday and hour buckets",
    "feat(identities): remap historical commits when linking author emails",
    "refactor(api): normalize paginated responses across domain routers",
    "test(migrations): verify SQLite and PostgreSQL schema upgrade roundtrip",
    "feat(theme): polish dark-mode surface contrast and focus rings",
]

BRANCHES = ["main", "develop", "feat/reporting-v2", "fix/sync-stability"]

SHOWCASE_SEQUENCE = [
    "dashboard-overview.png",
    "dashboard-dark.png",
    "activity-trends.png",
    "insights-and-churn.png",
    "projects-groups.png",
    "project-group-detail.png",
    "project-detail.png",
    "project-hotspots.png",
    "developers-overview.png",
    "developer-detail.png",
    "commits-modal.png",
    "sync-file-exclusions.png",
]

PROJECT_FILE_POOLS: dict[str, list[str]] = {
    "Core API": [
        "backend/app/domains/analytics/service.py",
        "backend/app/domains/analytics/repository.py",
        "backend/app/domains/analytics/filters.py",
        "backend/app/api/v1/analytics.py",
        "backend/app/domains/sync/service.py",
        "backend/alembic/versions/0009_reporting_indexes.sql",
        "Dockerfile",
        "backend/pyproject.toml",
    ],
    "Auth Gateway": [
        "services/auth/token_service.go",
        "services/auth/rbac_middleware.go",
        "services/auth/policies.sql",
        "deploy/helm/values.yaml",
        "scripts/rotate-keys.sh",
    ],
    "Billing Engine": [
        "billing/ledger/invoice_service.py",
        "billing/ledger/metering.py",
        "billing/migrations/0014_usage_rollup.sql",
        "billing/config.yaml",
    ],
    "Notification Hub": [
        "hub/dispatch/webhook_worker.go",
        "hub/dispatch/retry_queue.go",
        "hub/templates/digest.html",
        "Dockerfile",
    ],
    "Stream Worker": [
        "worker/ingest/rtsp_pipeline.py",
        "worker/ingest/frame_buffer.cpp",
        "worker/ingest/frame_buffer.hpp",
        "Dockerfile",
    ],
    "Inference Engine": [
        "inference/models/embeddings.py",
        "inference/models/batch_runner.py",
        "inference/protos/predict.proto",
        "inference/requirements.toml",
    ],
    "Edge Telemetry": [
        "edge/agent/heartbeat.rs",
        "edge/agent/metrics_collector.rs",
        "edge/deploy/systemd.sh",
    ],
    "Web Console": [
        "frontend/src/pages/DashboardPage.tsx",
        "frontend/src/components/reports/KpiGrid.tsx",
        "frontend/src/components/reports/HotspotsCard.tsx",
        "frontend/src/components/filters/FilterBar.tsx",
        "frontend/src/context/FilterContext.tsx",
        "frontend/src/index.css",
        "frontend/package.json",
    ],
    "CLI Toolkit": [
        "cli/src/commands/provision.ts",
        "cli/src/commands/migrate.ts",
        "cli/src/lib/config.ts",
        "scripts/release.sh",
    ],
    "Design System": [
        "packages/ui/src/tokens.css",
        "packages/ui/src/charts/StackedBar.tsx",
        "packages/ui/src/primitives/Dialog.tsx",
        "packages/ui/package.json",
    ],
}


def resolve_binary(name: str) -> str:
    found = shutil.which(name) or shutil.which(f"{name}.cmd") or shutil.which(f"{name}.exe")
    if not found:
        raise FileNotFoundError(f"Required CLI '{name}' was not found on PATH.")
    return found


def build_settings(db_path: Path) -> Settings:
    db_uri = "sqlite+aiosqlite:///" + db_path.as_posix()
    return Settings(
        app_env="development",
        database_url=db_uri,
        jwt_secret_key="demo-screenshot-secret-key-not-for-production-use-only",
        credential_encryption_key=Fernet.generate_key().decode(),
        reporting_timezone="Asia/Kuala_Lumpur",
        seed_admin_email="dennis.lee@acme.dev",
        seed_admin_username="dennis.lee",
        seed_admin_display_name="Dennis Lee",
        seed_admin_password="demopass123",
        enable_api_docs=False,
    )


async def seed_demo_db(settings: Settings) -> tuple[str, str, str]:
    """Create schema and populate fictional ACME data.

    Returns `(dennis_id, core_api_id, cloud_platform_group_id)`.
    """
    engine = create_engine_from_url(settings.database_url)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = create_session_factory(engine)
    rng = random.Random(20261210)
    now_utc = datetime.now(UTC).replace(minute=15, second=0, microsecond=0)

    async with session_factory() as session:
        user_repo = UserRepository(session)
        await user_repo.create(
            email=settings.seed_admin_email,
            username=settings.seed_admin_username,
            display_name=settings.seed_admin_display_name,
            role="admin",
            password_hash=hash_password(settings.seed_admin_password),
            is_active=True,
        )
        await user_repo.create(
            email="viewer@acme.dev",
            username="viewer",
            display_name="Jordan Taylor",
            role="viewer",
            password_hash=hash_password("viewerpass123"),
            is_active=True,
        )

        dev_repo = DeveloperRepository(session)
        devs = []
        for name, role, color, avatar_color, email, avatar_file in DEMO_DEVS:
            dev = await dev_repo.create_developer(
                display_name=name,
                role=role,
                color=color,
                avatar_color=avatar_color,
                is_active=True,
            )
            if avatar_file:
                avatar_path = AVATARS_DIR / avatar_file
                if avatar_path.is_file():
                    dev.avatar_data = avatar_path.read_bytes()
                    dev.avatar_content_type = "image/png"
                    dev.avatar_updated_at = now_utc - timedelta(days=3)
            await dev_repo.add_identity(developer_id=dev.id, email_normalized=email)
            devs.append((dev, email))

        cipher = CredentialCipher(settings)
        connection = IntegrationConnection(
            provider="gitlab",
            name="Acme GitLab",
            base_url="https://gitlab.example.com",
            encrypted_credential=cipher.encrypt("glpat-demo-placeholder"),
            status="connected",
            is_active=True,
            last_verified_at=now_utc - timedelta(minutes=8),
        )
        session.add(connection)
        await session.flush()

        groups_by_gid: dict[int, GitLabGroup] = {}
        for gid, parent_gid, name, path, full_path, desc in DEMO_GROUPS:
            group = GitLabGroup(
                connection_id=connection.id,
                gitlab_group_id=gid,
                parent_gitlab_group_id=parent_gid,
                name=name,
                path=path,
                full_path=full_path,
                description=desc,
                web_url=f"https://gitlab.example.com/groups/{full_path}",
                file_exclusion_mode="extend" if gid == 101 else "inherit",
                file_exclusion_patterns_json=(
                    json.dumps(["**/generated/**", "openapi/*.yaml"]) if gid == 101 else None
                ),
            )
            session.add(group)
            groups_by_gid[gid] = group
        await session.flush()

        projects = []
        for pid, gid, name, repo_path, desc, color in DEMO_PROJECTS:
            proj = Project(
                connection_id=connection.id,
                gitlab_project_id=pid,
                gitlab_group_id=gid,
                name=name,
                repository_path=repo_path,
                description=desc,
                web_url=f"https://gitlab.example.com/{repo_path}",
                default_branch="main",
                color=color,
                is_active=True,
            )
            session.add(proj)
            await session.flush()
            finished_at = now_utc - timedelta(minutes=rng.randint(2, 14))
            session.add(
                ProjectSyncState(
                    project_id=proj.id,
                    last_success_at=finished_at,
                    watermark_at=now_utc - timedelta(minutes=2),
                )
            )
            session.add(
                SyncRun(
                    project_id=proj.id,
                    status="succeeded",
                    trigger="scheduled",
                    claimed_by="worker-demo-1",
                    requested_at=finished_at - timedelta(seconds=42),
                    started_at=finished_at - timedelta(seconds=38),
                    finished_at=finished_at,
                    commits_imported=rng.randint(45, 95),
                    commits_updated=rng.randint(2, 12),
                    commits_unmapped=0,
                    attempt=1,
                    max_attempts=3,
                )
            )
            projects.append(proj)

        # Deterministic, varied commits over the last 365 days across working hours so the
        # 12-month Activity matrix on the Developer detail page is populated across all 52 weeks.
        dev_weights = [1.85, 1.4, 1.25, 1.0, 0.85, 0.7]
        proj_weights = [1.85, 1.4, 1.15, 0.95, 1.5, 1.25, 0.8, 1.65, 0.85, 0.65]
        hour_pool = [9, 10, 10, 11, 11, 12, 14, 14, 15, 15, 16, 16, 17, 18, 20]

        commit_counter = 0
        commits_batch: list[Commit] = []
        files_batch: list[CommitFile] = []
        branches_batch: list[CommitBranch] = []
        for days_ago in range(364, -1, -1):
            day_dt = now_utc - timedelta(days=days_ago)
            weekday = day_dt.weekday()
            # Keep natural quiet gaps on some weekends/days and busier sprint waves across the year.
            if weekday < 5:
                sprint_wave = 1.45 if ((days_ago // 14) % 3 == 0) else 0.9
                base_commits = max(0, int(round(rng.randint(3, 10) * sprint_wave)))
            else:
                base_commits = rng.choices([0, 1, 2, 3], weights=[4, 3, 2, 1], k=1)[0]

            for _ in range(base_commits):
                commit_counter += 1
                dev_idx = rng.choices(range(len(devs)), weights=dev_weights, k=1)[0]
                proj_idx = rng.choices(range(len(projects)), weights=proj_weights, k=1)[0]
                dev, email = devs[dev_idx]
                proj = projects[proj_idx]

                local_hour = rng.choice(hour_pool)
                minute = rng.randint(0, 59)
                committed_at = day_dt.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(
                    hours=local_hour - 8, minutes=minute
                )
                if committed_at > now_utc:
                    committed_at = now_utc - timedelta(minutes=rng.randint(15, 90))

                # Varied XS/S/M/L/XL commit sizes for realistic commit-size distribution bars.
                size_profiles = [
                    (6, 2),
                    (22, 10),
                    (85, 35),
                    (210, 90),
                    (460, 180),
                ]
                base_add, base_del = rng.choices(
                    size_profiles, weights=[14, 28, 32, 18, 8], k=1
                )[0]
                additions = max(2, int(base_add * rng.uniform(0.7, 1.35)))
                deletions = max(1, int(base_del * rng.uniform(0.65, 1.35)))
                title = COMMIT_TITLES[(commit_counter + proj_idx) % len(COMMIT_TITLES)]
                sha = hashlib.sha1(f"{proj.id}:{commit_counter}:{title}".encode()).hexdigest()

                excluded_add = rng.randint(120, 480) if (days_ago == 0 or commit_counter % 5 == 0) else 0
                excluded_del = rng.randint(40, 180) if excluded_add > 0 else 0
                commit_id = uuid.uuid4()
                commits_batch.append(
                    Commit(
                        id=commit_id,
                        project_id=proj.id,
                        sha=sha,
                        author_name=dev.display_name,
                        author_email=email,
                        developer_id=dev.id,
                        authored_at=committed_at - timedelta(minutes=rng.randint(1, 25)),
                        committed_at=committed_at,
                        report_date=(committed_at + timedelta(hours=8)).date(),
                        title=title,
                        message=f"{title}\n\nIncludes unit tests and updated query metrics.",
                        parent_count=1,
                        additions=additions,
                        deletions=deletions,
                        raw_additions=additions + excluded_add,
                        raw_deletions=deletions + excluded_del,
                        files_indexed=True,
                        stats_complete=True,
                        web_url=f"{proj.web_url}/-/commit/{sha}",
                    )
                )

                file_pool = PROJECT_FILE_POOLS.get(
                    proj.name,
                    [f"src/{proj.name.lower().replace(' ', '_')}/service.py"],
                )
                chosen_files = rng.sample(file_pool, k=min(len(file_pool), rng.randint(2, 3)))
                rem_add, rem_del = additions, deletions
                for idx_f, file_path in enumerate(chosen_files):
                    if idx_f == len(chosen_files) - 1:
                        fa, fd = rem_add, rem_del
                    else:
                        fa = max(1, rem_add // 2)
                        fd = max(0, rem_del // 2)
                        rem_add -= fa
                        rem_del -= fd
                    files_batch.append(
                        CommitFile(
                            commit_id=commit_id,
                            file_path=file_path,
                            additions=fa,
                            deletions=fd,
                            is_generated=False,
                            is_excluded=False,
                        )
                    )
                if excluded_add > 0:
                    files_batch.append(
                        CommitFile(
                            commit_id=commit_id,
                            file_path="openapi.json",
                            additions=excluded_add,
                            deletions=excluded_del,
                            is_generated=True,
                            is_excluded=True,
                        )
                    )

                branch_name = BRANCHES[(commit_counter + dev_idx) % len(BRANCHES)]
                branches_batch.append(
                    CommitBranch(
                        commit_id=commit_id,
                        branch_name=branch_name,
                        observed_at=committed_at,
                    )
                )

        session.add_all(commits_batch)
        session.add_all(files_batch)
        session.add_all(branches_batch)

        await session.commit()
        dennis_id = str(devs[0][0].id)
        core_api_id = str(projects[0].id)
        cloud_platform_group_key = f"g-{groups_by_gid[101].gitlab_group_id}"

    await engine.dispose()
    return dennis_id, core_api_id, cloud_platform_group_key


def mount_frontend(application) -> None:
    if not (FRONTEND_DIST / "index.html").is_file():
        raise FileNotFoundError(
            f"Built frontend bundle not found at {FRONTEND_DIST}. Run 'pnpm build' in frontend/ first."
        )

    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        application.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    index_file = FRONTEND_DIST / "index.html"

    @application.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(index_file))


def wait_for_server(base_url: str, timeout_s: float = 20.0) -> None:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"{base_url}/api/v1/healthz", timeout=2) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("Demo server did not become healthy in time.")


def login_api(base_url: str) -> str:
    payload = json.dumps(
        {"email": "dennis.lee@acme.dev", "password": "demopass123", "remember_me": True}
    ).encode("utf-8")
    req = urllib.request.Request(
        f"{base_url}/api/v1/auth/login",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=5) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return data["access_token"]


def build_showcase_gif(ffmpeg_bin: str, work_dir: Path, gif_width: int = 1280) -> Path:
    """Assemble all feature screenshots into a smooth, palette-optimized animated GIF."""
    output_gif = MEDIA_DIR / "dashboard-showcase.gif"
    palette_png = work_dir / "palette.png"
    slides = [MEDIA_DIR / name for name in SHOWCASE_SEQUENCE]

    hold_s = 2.4
    fade_s = 0.35
    fps = 10

    inputs: list[str] = []
    for slide in slides:
        if not slide.is_file():
            raise FileNotFoundError(f"Missing screenshot for GIF: {slide}")
        inputs.extend(["-loop", "1", "-t", f"{hold_s + fade_s:.2f}", "-i", str(slide)])

    filter_parts: list[str] = []
    for idx in range(len(slides)):
        filter_parts.append(
            f"[{idx}:v]scale={gif_width}:-1:flags=lanczos,fps={fps},format=rgba[v{idx}]"
        )

    prev = "v0"
    for idx in range(1, len(slides)):
        offset = idx * hold_s
        nxt = f"xf{idx}"
        filter_parts.append(
            f"[{prev}][v{idx}]xfade=transition=fade:duration={fade_s:.2f}:offset={offset:.2f}[{nxt}]"
        )
        prev = nxt

    filter_complex = ";".join(filter_parts)

    # Pass 1: generate optimal global 256-color palette
    cmd_palette = [
        ffmpeg_bin,
        "-y",
        "-loglevel",
        "error",
        *inputs,
        "-filter_complex",
        f"{filter_complex};[{prev}]palettegen=max_colors=256:stats_mode=diff[pal]",
        "-map",
        "[pal]",
        str(palette_png),
    ]
    subprocess.run(cmd_palette, check=True)

    # Pass 2: render final optimized GIF using the palette
    cmd_gif = [
        ffmpeg_bin,
        "-y",
        "-loglevel",
        "error",
        *inputs,
        "-i",
        str(palette_png),
        "-filter_complex",
        f"{filter_complex};[{prev}][{len(slides)}:v]paletteuse=dither=sierra2_4a:diff_mode=rectangle[out]",
        "-map",
        "[out]",
        "-loop",
        "0",
        str(output_gif),
    ]
    subprocess.run(cmd_gif, check=True)
    return output_gif


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Capture 1920x1440 screenshots and showcase GIF into docs/media/.")
    parser.add_argument("--port", type=int, default=18421, help="Temporary localhost port for demo server.")
    parser.add_argument("--width", type=int, default=1920, help="Browser viewport width in pixels.")
    parser.add_argument("--height", type=int, default=1440, help="Browser viewport height in pixels.")
    parser.add_argument("--gif-width", type=int, default=1280, help="Target width in pixels for dashboard-showcase.gif.")
    parser.add_argument("--skip-gif", action="store_true", help="Capture PNG screenshots only without generating the GIF.")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    agent_browser = resolve_binary("agent-browser")
    ffmpeg_bin = None if args.skip_gif else resolve_binary("ffmpeg")
    base_url = f"http://127.0.0.1:{args.port}"

    t0 = time.monotonic()

    def log(msg: str) -> None:
        print(f"[{time.monotonic() - t0:6.1f}s] {msg}", flush=True)

    def run_ab(*ab_args: str, check: bool = True) -> str:
        cmd = [agent_browser, "--session", SESSION_NAME, *ab_args]
        res = subprocess.run(cmd, capture_output=True, text=True, shell=False, timeout=45)
        if check and res.returncode != 0:
            raise RuntimeError(
                f"agent-browser failed ({res.returncode}): {' '.join(cmd)}\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}"
            )
        return res.stdout.strip()

    def run_eval(js: str) -> str:
        encoded = base64.b64encode(js.encode("utf-8")).decode("ascii")
        return run_ab("eval", "-b", encoded)

    def capture_png(filename: str) -> None:
        href = run_eval("window.location.href")
        if base_url not in href:
            raise RuntimeError(f"Browser navigated away before capturing {filename}: {href}")
        run_ab("screenshot", str(MEDIA_DIR / filename))
        log(f"Captured {filename} ({href})")

    def blur_focus() -> None:
        run_eval("if (document.activeElement instanceof HTMLElement) document.activeElement.blur();")
        time.sleep(0.2)

    def select_last_30_days() -> None:
        run_eval(
            """(() => {
                const btn = document.querySelector('button[aria-label="Select date range"]');
                if (btn) btn.click();
            })()"""
        )
        time.sleep(0.35)
        run_eval(
            """(() => {
                const btns = Array.from(document.querySelectorAll('button'));
                const target = btns.find((b) => b.textContent && b.textContent.trim() === 'Last 30 days');
                if (target) target.click();
            })()"""
        )
        time.sleep(1.3)
        blur_focus()

    MEDIA_DIR.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="dad-media-", ignore_cleanup_errors=True) as tmp_dir:
        work_dir = Path(tmp_dir)
        db_path = work_dir / "demo_preview.db"
        settings = build_settings(db_path)
        dennis_id, core_api_id, cloud_platform_group_id = asyncio.run(seed_demo_db(settings))
        log(
            f"Seeded temporary demo DB (Dennis Lee: {dennis_id}, Core API: {core_api_id}, "
            f"Cloud Platform: {cloud_platform_group_id})"
        )

        application = create_app(settings)
        mount_frontend(application)

        config = uvicorn.Config(application, host="127.0.0.1", port=args.port, log_level="warning")
        server = uvicorn.Server(config)
        thread = threading.Thread(target=server.run, daemon=True)
        thread.start()

        try:
            wait_for_server(base_url)
            token = login_api(base_url)
            log(f"Demo server healthy at {base_url} and authenticated as Dennis Lee.")

            run_ab("close", check=False)
            run_ab("open", f"{base_url}/login")
            run_ab("set", "viewport", str(args.width), str(args.height))
            run_eval(
                f"""(() => {{
                    localStorage.setItem('dad_access_token', {json.dumps(token)});
                    localStorage.setItem('dad_theme', 'light');
                    localStorage.setItem('dad_dashboard_stack_by', 'developer');
                    localStorage.setItem('dad_project_group_stack_by', 'developer');
                }})()"""
            )

            # 1. Dashboard Overview (Light, By developer, Last 30 days)
            run_ab("open", f"{base_url}/dashboard")
            time.sleep(1.5)
            select_last_30_days()
            capture_png("dashboard-overview.png")

            # 2. Activity Trends (Weekly, Weekday & Hour charts scrolled cleanly below sticky topbar)
            run_eval(
                """(() => {
                    const headings = Array.from(document.querySelectorAll('h2'));
                    const weekly = headings.find((h) => h.textContent && h.textContent.includes('Code activity (Daily)'));
                    const card = weekly ? weekly.closest('section') : null;
                    if (card) {
                        const rect = card.getBoundingClientRect();
                        window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - 80), behavior: 'instant' });
                    }
                })()"""
            )
            time.sleep(0.5)
            capture_png("activity-trends.png")

            # 2b. Language & File-Type Breakdown + Commit Size & Code Churn (Dashboard insights row)
            run_eval(
                """(() => {
                    const headings = Array.from(document.querySelectorAll('h2'));
                    const target = headings.find((h) => h.textContent && h.textContent.includes('Language'));
                    const card = target ? target.closest('section') : null;
                    if (card) {
                        const rect = card.getBoundingClientRect();
                        window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - 84), behavior: 'instant' });
                    }
                })()"""
            )
            time.sleep(0.5)
            capture_png("insights-and-churn.png")

            # 3. Dashboard Dark Mode (By repository — full-width 3-column Repository breakdown + Lines changed)
            run_eval(
                """(() => {
                    localStorage.setItem('dad_theme', 'dark');
                    localStorage.setItem('dad_dashboard_stack_by', 'project');
                })()"""
            )
            run_ab("open", f"{base_url}/dashboard?stack_by=project")
            time.sleep(1.5)
            select_last_30_days()
            capture_png("dashboard-dark.png")

            # Return to Light mode for remaining pages
            run_eval("localStorage.setItem('dad_theme', 'light')")

            # 4. Projects & GitLab Groups (expand first group so nested repos + avatar stacks shine)
            run_ab("open", f"{base_url}/projects")
            time.sleep(1.5)
            select_last_30_days()
            run_eval(
                """(() => {
                    const btn = Array.from(document.querySelectorAll('button')).find(
                        (b) => b.getAttribute('aria-label') === 'Expand Cloud Platform'
                    );
                    if (btn) btn.click();
                })()"""
            )
            time.sleep(0.4)
            blur_focus()
            capture_png("projects-groups.png")

            # 5. Individual Project Group Page (Cloud Platform — header with File exclusion rules, KPIs, charts)
            run_ab("open", f"{base_url}/projects/groups/{cloud_platform_group_id}")
            time.sleep(1.5)
            select_last_30_days()
            capture_png("project-group-detail.png")

            # 6. Individual Project Page (Core API — KPIs, Daily, Weekly, Weekday & Hour)
            run_ab("open", f"{base_url}/projects/{core_api_id}")
            time.sleep(1.5)
            select_last_30_days()
            capture_png("project-detail.png")

            # 6b. Project Code Hotspots (Core API — Top files / Top folders, Devs avatar stacks)
            run_eval(
                """(() => {
                    const headings = Array.from(document.querySelectorAll('h2'));
                    const target = headings.find((h) => h.textContent && h.textContent.includes('Code hotspots'));
                    const card = target ? target.closest('section') : null;
                    if (card) {
                        const rect = card.getBoundingClientRect();
                        window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - 84), behavior: 'instant' });
                    }
                })()"""
            )
            time.sleep(0.5)
            capture_png("project-hotspots.png")

            # 7. Developers Overview Page (photo + initials avatar mix across cards & table)
            run_ab("open", f"{base_url}/developers")
            time.sleep(1.5)
            select_last_30_days()
            capture_png("developers-overview.png")

            # 8. Individual Developer Page (Dennis Lee — KPIs, Daily, Project distribution & Weekly)
            run_ab("open", f"{base_url}/developers/{dennis_id}")
            time.sleep(1.5)
            select_last_30_days()
            capture_png("developer-detail.png")

            # 9. Commit Explorer & Commit Detail Modal
            run_ab("open", f"{base_url}/commits")
            time.sleep(1.5)
            select_last_30_days()
            run_eval(
                """(() => {
                    const row = document.querySelector('table tbody tr');
                    if (row) row.click();
                })()"""
            )
            time.sleep(0.9)
            blur_focus()
            capture_png("commits-modal.png")

            # 10. Sync & File Exclusion Rules (expanded global exclusion patterns + healthy sync table)
            run_ab("open", f"{base_url}/sync")
            time.sleep(1.5)
            run_eval(
                """(() => {
                    const btn = Array.from(document.querySelectorAll('button')).find(
                        (b) => b.textContent && b.textContent.includes('Configure rules')
                    );
                    if (btn) btn.click();
                })()"""
            )
            time.sleep(0.5)
            blur_focus()
            run_eval(
                """(() => {
                    const section = document.querySelector('section[aria-label="File exclusion rules"]');
                    if (section) {
                        const rect = section.getBoundingClientRect();
                        window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - 72), behavior: 'instant' });
                    }
                })()"""
            )
            time.sleep(0.4)
            capture_png("sync-file-exclusions.png")

        finally:
            run_ab("close", check=False)
            server.should_exit = True
            thread.join(timeout=5)

        if ffmpeg_bin:
            gif_path = build_showcase_gif(ffmpeg_bin, work_dir, gif_width=args.gif_width)
            size_mb = gif_path.stat().st_size / (1024 * 1024)
            log(f"Generated {gif_path.name} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
