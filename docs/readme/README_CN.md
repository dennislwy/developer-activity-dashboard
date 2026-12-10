<div align="center">

# Developer Activity Dashboard

**基于异步 FastAPI 后端、独立同步 Worker 与 React + TypeScript 前端的 GitLab 提交数据分析看板。**

[![Python 3.13+](https://img.shields.io/badge/python-3.13%2B-3776AB?logo=python&logoColor=white)](../../backend/pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](../../frontend/package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](../../frontend/tsconfig.json)
[![uv](https://img.shields.io/badge/managed%20with-uv-DE5FE9)](https://docs.astral.sh/uv/)
[![Ruff](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/astral-sh/ruff/main/assets/badge/v2.json)](https://github.com/astral-sh/ruff)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](../../LICENSE)

[English](../../README.md) | **简体中文** | [繁體中文](README_TW.md) | [日本語](README_JA.md) | [한국어](README_KO.md) | [Bahasa Melayu](README_MY.md)

[界面预览](#界面预览) · [核心功能](#核心功能) · [系统架构](#系统架构) · [快速开始](#快速开始) · [本地开发](#本地开发) · [配置说明](#配置说明) · [文档资源](#文档资源)

<br />

<img src="../media/dashboard-showcase.gif" alt="Developer Activity Dashboard 功能演示动图，展示浅色与深色模式、仓库分布、活跃趋势、GitLab 分组、开发者详情与提交详情弹窗" width="100%" />

</div>

---

Developer Activity Dashboard 从 GitLab 仓库拉取提交历史与代码行变更统计，写入本地 SQLite 或 PostgreSQL 数据库，将 Git 作者邮箱映射到开发者档案，并提供交互式分析视图与 CSV 导出能力。

## 界面预览

|                                                   总览看板（浅色 · 按开发者）                                                   |                                                深色模式与仓库分布（按仓库）                                                |
| :-----------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------: |
| ![总览看板，展示 KPI 指标卡、Lines changed 堆叠柱状图以及包含照片与首字母头像的开发者贡献列表](../media/dashboard-overview.png) | ![深色模式下的总览看板，展示纵向 3 列排布的仓库分布与活跃开发者头像堆叠及 Lines changed 图表](../media/dashboard-dark.png) |
|                                        *并排查看代码变更量、增删行数与开发者贡献排名。*                                         |              *切换至 **By repository**（按页面记住偏好），查看可搜索的 3 列仓库分布与按开发者堆叠的柱状图。*               |

|                            每日、星期与时段活跃趋势                             |                                        GitLab 分组与项目对比                                        |
| :-----------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------: |
| ![本地时区下的每日、星期与小时代码活跃度堆叠图表](../media/activity-trends.png) | ![项目页面，展示包含头像堆叠的活跃产品分组卡片以及可展开的项目对比树](../media/projects-groups.png) |
| *完整补零的时间轴在日期范围超过 2 个月时自动切换为 **按月（Monthly）** 视图。*  |                *浏览嵌套 GitLab 分组、活跃仓库数量、开发者头像堆叠与可折叠分组树。*                 |

|                                             单个项目分析                                             |                                                 开发者总览                                                  |
| :--------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------: |
| ![单个项目详情页，展示 Core API 的 KPI、每日活跃度图表与开发者贡献排名](../media/project-detail.png) | ![开发者总览页，展示照片与首字母头像汇总卡片以及按仓库堆叠的开发者贡献图](../media/developers-overview.png) |
|                     *下钻任意仓库，查看每日/每月、星期与小时趋势及贡献者排名。*                      |                      *结合自定义照片头像与自动首字母回退，直观对比团队成员代码产出。*                       |

|                                           单个开发者档案                                           |                                           提交记录浏览器与详情弹窗                                            |
| :------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------: |
| ![单个开发者详情页，展示每日活跃度图表与支持搜索分页的项目分布卡片](../media/developer-detail.png) | ![提交记录浏览器与提交详情弹窗，展示增删行数、SHA 复制、分支标签与可点击跳转链接](../media/commits-modal.png) |
|               *查看个人产出、可搜索的 **Project distribution** 与日常编码时段节律。*               |                  *支持搜索、排序、查看完整提交信息与分支标签，并导出防公式注入的 CSV 文件。*                  |

## 核心功能

- **多维活跃度分析**：提供 KPI 汇总卡片（总变更行数、新增、删除、提交数）、支持图例折叠的 **Lines changed** 堆叠图、在 Dashboard 与项目分组页自动持久化的 **By developer / By repository** 切换开关、超过 2 个月自动切换为 **Monthly** 的补零 **Daily** 时间轴、覆盖 Dashboard / 项目分组 / 单个项目 / 单个开发者详情页的 **Weekday** 与本地 **Hour** 分布图，以及支持搜索、分页和活跃开发者头像堆叠的贡献排行榜。
- **GitLab 分组与子组层级**：支持发现并批量纳管 GitLab 分组及嵌套子组（可选排除已归档或待删除仓库），提供产品分组卡片与专属分组详情页（具备与 Dashboard 一致的图表体系及可搜索、可排序的成员仓库表），并在仓库跨命名空间移动时自动同步路径与分组归属。
- **全局持久化筛选与浏览器时区**：周一为首日的日历日期范围选择器（内置 11 个快捷预设，包括 `Last 7 days`、`Last 30 days`、`This week`、`This month`、`This year`、`Last year`）、多选开发者与按命名空间分组的项目筛选器，以及自动识别浏览器时区（`?tz=<IANA>`）并回退至服务端 `REPORTING_TIMEZONE`。
- **提交浏览器、通知中心与 CSV 导出**：服务端搜索、排序与分页的提交日志，顶栏 **Sync & Activity** 弹窗实时展示最近提交与同步健康状态，交互式提交详情弹窗（可点击跳转项目与开发者页、管理员内联作者映射、SHA 复制、分支标签、父提交数、GitLab 直达链接），以及防公式注入的全量 CSV 导出。
- **独立 GitLab 同步 Worker**：基于 GitLab REST API v4 的定时轮询与手动/回溯同步任务，支持多分支拉取、提交统计回退补齐、分组与项目元数据自动对账、按主机限流与退避重试，以及日志和错误记录中的敏感凭据自动脱敏。
- **开发者管理、头像与身份映射**：提供管理员界面与 API 用于新增、编辑、停用和删除开发者，内置 16 种色盲友好图表配色（Okabe-Ito 与 Paul Tol），支持上传或移除自定义头像（推荐 `192 × 192` px、最大 `200 KB`，无图自动回退为首字母头像）或直接从 GitLab 导入头像，支持绑定多个 Git 邮箱并回溯重映射历史提交，以及未映射 Git 作者分类处理面板。
- **权限管理与安全机制**：基于角色的访问控制（`admin` 与 `viewer`），采用 Argon2id 密码哈希与 HS256 JWT 认证，Fernet 加密只写型 GitLab 访问令牌，支持 **Last login** 记录的用户管理界面与 CLI，以及浅色 / 深色 / 跟随系统主题切换。
- **双数据库可移植性**：默认使用 SQLite（`aiosqlite`，WAL 模式），也可无缝切换至 PostgreSQL（`asyncpg`），共用同一套 SQLAlchemy 异步代码与 Alembic 迁移历史。

## 系统架构

```mermaid
flowchart LR
    Browser["Browser"] --> Frontend["Frontend<br/>React + Vite / Nginx"]
    Frontend -- "/api/v1" --> API["Backend API<br/>FastAPI + Uvicorn"]
    API --> DB[("SQLite / PostgreSQL")]
    Worker["Sync Worker<br/>asyncio polling loop"] --> DB
    Worker -- "REST API v4" --> GitLab["GitLab"]
```

| 层级            | 技术栈                                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **前端**        | React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, Radix UI / shadcn/ui, Recharts, TanStack Query v5, React Router v7 (`pnpm`) |
| **后端 API**    | Python 3.14 (`>=3.13`), FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2 (async), Alembic, Scalar OpenAPI (`uv`)                    |
| **同步 Worker** | 独立 `asyncio` Worker (`app.worker_main`), `httpx`, GitLab REST API v4                                                         |
| **数据库**      | SQLite (`aiosqlite`，默认) 或 PostgreSQL 17 (`asyncpg`)                                                                        |
| **安全认证**    | Argon2id (`pwdlib`), HS256 JWT (`pyjwt`), Fernet 令牌加密 (`cryptography`)                                                     |
| **容器部署**    | Docker Compose (`nginx:1.27-alpine` 反向代理 + Python 3.14 slim 运行时)                                                        |

## 快速开始

使用 **Docker Compose** 快速启动完整服务栈：

### 前置条件

- Docker 与 Docker Compose

### 1. 配置环境变量

复制根目录模板并生成所需密钥：

```sh
cp .env.example .env
```

生成 `JWT_SECRET_KEY` 与 `CREDENTIAL_ENCRYPTION_KEY`，并在 `.env` 中设置 `SEED_ADMIN_PASSWORD`（仅依赖 Python 标准库，也可通过 `docker compose run --rm --no-deps api python -c ...` 在容器内生成）：

```sh
python -c "import secrets; print(secrets.token_urlsafe(48))"
python -c "import base64, secrets; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"
```

> [!IMPORTANT]
> 请妥善备份并保持 `CREDENTIAL_ENCRYPTION_KEY` 不变。它用于加密存储在数据库中的 GitLab 访问令牌；轮换或丢失将导致既有令牌无法解密。在 `APP_ENV=production` 模式下，如果 `JWT_SECRET_KEY` 为空、仍使用默认占位值或长度不足 32 位，后端将拒绝启动；如果 `CREDENTIAL_ENCRYPTION_KEY` 为空，后端将拒绝加解密凭据。

### 2. 构建并启动服务

```sh
docker compose up -d --build
```

### 3. 初始化管理员账号

根据 `.env` 中的 `SEED_ADMIN_*` 创建初始管理员账号：

```sh
docker compose run --rm api python -m app.db.seed --admin-only
```

> [!TIP]
> 省略 `--admin-only` 可同时导入示例开发者、示例项目及 32 天窗口内的工作日示例提交，方便在连接 GitLab 前体验界面。

### 4. 访问应用

- **Dashboard 前端**：<http://localhost:8080>
- **Scalar API 文档**（仅宿主机）：<http://localhost:8000/scalar>
- **Swagger UI**（仅宿主机）：<http://localhost:8000/docs>

| 服务       | 用途                                              | 宿主机端口                       |
| ---------- | ------------------------------------------------- | -------------------------------- |
| `frontend` | Nginx 托管 React 构建产物并将 `/api` 代理至 `api` | `FRONTEND_PORT` (`8080`)         |
| `api`      | 执行 `alembic upgrade head` 后启动 FastAPI        | `127.0.0.1:${API_PORT}` (`8000`) |
| `worker`   | 在 `api` 健康检查通过后运行 GitLab 同步 Worker    | —                                |
| `postgres` | 可选 PostgreSQL 17 服务（`--profile postgres`）   | —                                |

### 可选：在 Docker 中使用 PostgreSQL

默认情况下，`api` 与 `worker` 通过 `backend_data` 卷共享 SQLite 数据库。如需改用 PostgreSQL：

1. 在 `.env` 中取消注释 PostgreSQL 的 `DATABASE_URL`：

   ```dotenv
   DATABASE_URL=postgresql+asyncpg://app_user:app_password@postgres:5432/developer_activity
   ```

2. 使用 `postgres` profile 启动服务栈：

   ```sh
   docker compose --profile postgres up -d --build
   ```

## 本地开发

### 前置条件

- **Python 3.14**（见 `backend/.python-version`；`pyproject.toml` 支持 `>=3.13`）与 [uv](https://docs.astral.sh/uv/)
- **Node.js 22+**（或 20+）与 [pnpm](https://pnpm.io/)

### 方式 A：一键启动脚本（Windows PowerShell）

1. 首次准备后端环境并初始化示例数据：

   ```powershell
   Copy-Item backend\.env.example backend\.env
   cd backend
   uv sync
   uv run alembic upgrade head
   uv run python -m app.db.seed
   cd ..
   ```

2. 一键同时启动后端 API、GitLab 同步 Worker 与 Vite 开发服务器：

   ```powershell
   .\start_all.ps1
   ```

   常用参数：`-Install`（执行 `uv sync` 与 `pnpm install`）、`-Migrate`（执行 `alembic upgrade head`）、`-NoReload`、`-Open`、`-BackendHost`、`-BackendPort`、`-FrontendHost`、`-FrontendPort`。按 `Ctrl+C` 即可干净停止全部三个进程树。

### 方式 B：手动分别启动各服务

**后端 API 与同步 Worker**（两个终端，均在 `backend/` 目录下）：

```sh
cd backend
cp .env.example .env
uv sync
uv run alembic upgrade head
uv run python -m app.db.seed

# 终端 1 — API 服务 (http://127.0.0.1:8000)
uv run uvicorn app.main:app --reload --reload-dir app --port 8000

# 终端 2 — GitLab 同步 Worker
uv run python -m app.worker_main
```

**前端**（第三个终端，在 `frontend/` 目录下）：

```sh
cd frontend
pnpm install
pnpm dev
```

访问 <http://localhost:5173>。Vite 开发服务器会自动将 `/api/*` 请求代理至 `http://127.0.0.1:8000`。

> [!NOTE]
> `backend/.env.example` 中的默认开发管理员凭据为用户名 `acmeadmin`（邮箱 `admin@acme.com`）、密码 `changeme123`。可在 `backend/` 目录下随时运行 `uv run python -m app.cli --help` 管理账号或重置密码。

## 配置说明

- **Docker Compose**：根目录 [`.env.example`](../../.env.example)（复制为 `.env`）。
- **本地后端**：[`backend/.env.example`](../../backend/.env.example)（复制为 `backend/.env`），包含全部 29 项后端配置及默认值。
- **前端**：[`frontend/.env.example`](../../frontend/.env.example)（`VITE_API_BASE_URL`，默认为 `/api/v1`）。

| 变量                         | 默认值                              | 说明                                                                       |
| ---------------------------- | ----------------------------------- | -------------------------------------------------------------------------- |
| `APP_ENV`                    | `development`                       | `development`、`test` 或 `production`（Docker 默认为 `production`）        |
| `DATABASE_URL`               | `sqlite+aiosqlite:///./data/app.db` | 异步 SQLAlchemy 连接串（`sqlite+aiosqlite://` 或 `postgresql+asyncpg://`） |
| `JWT_SECRET_KEY`             | *(开发占位值)*                      | HS256 JWT 签名密钥 — **生产环境必填**（`>= 32` 字符且不可使用占位值）      |
| `CREDENTIAL_ENCRYPTION_KEY`  | `""`                                | GitLab 令牌 Fernet 加密密钥 — **生产环境必填**                             |
| `REPORTING_TIMEZONE`         | `Asia/Kuala_Lumpur`                 | 同步计算 `report_date` 的默认 IANA 时区，以及未传 `?tz=` 时的回退时区      |
| `EXCLUDE_MERGE_COMMITS`      | `true`                              | 报表中排除 `parent_count > 1` 的合并提交                                   |
| `UNKNOWN_AUTHOR_POLICY`      | `exclude`                           | 未映射开发者提交的处理策略：`exclude` 或 `include_unknown`                 |
| `MAX_REPORT_DAYS`            | `366`                               | 单次报表查询允许的最大天数跨度                                             |
| `SYNC_INTERVAL_SECONDS`      | `900`                               | 活跃项目定时同步间隔（秒）                                                 |
| `SYNC_INITIAL_BACKFILL_DAYS` | `90`                                | 项目首次同步的初始回溯天数                                                 |
| `GITLAB_SYNC_ALL_REFS`       | `true`                              | 同步仓库全部分支而非仅默认分支                                             |
| `GITLAB_COLLECT_BRANCH_REFS` | `true`                              | 拉取并记录每条提交所属分支名称                                             |
| `VITE_API_BASE_URL`          | `/api/v1`                           | 前端 API 基础路径（Docker 构建参数 / Vite 环境变量）                       |

## 测试与代码质量

### 后端（`backend/`）

```sh
cd backend
uv run pytest
uv run ruff check .
uv run ruff format --check .
uv run mypy app
```

如需同时针对 PostgreSQL 与 SQLite 运行后端测试套件，可在运行 `uv run pytest` 前将 `TEST_POSTGRES_URL` 指向一个可访问的独立测试库（`postgresql+asyncpg://...`）。

### 前端（`frontend/`）

```sh
cd frontend
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## 项目结构

```text
developer-activity-dashboard/
├── backend/                  # FastAPI API、领域服务、Alembic 迁移与同步 Worker
│   ├── alembic/              # 数据库迁移历史
│   ├── app/
│   │   ├── api/v1/           # 版本化 REST 路由 (/api/v1)
│   │   ├── core/             # 配置、JWT 认证、Fernet 加密、脱敏日志
│   │   ├── db/               # 异步引擎/会话、ORM 注册与初始化种子脚本
│   │   ├── domains/          # analytics, auth, commits, developers, integrations, projects, sync
│   │   ├── cli.py            # 用户管理管理员 CLI
│   │   ├── main.py           # FastAPI 应用入口
│   │   └── worker_main.py    # 独立 GitLab 同步 Worker 主循环
│   ├── docs/                 # 后端架构、数据库、接口文档及交互式 HTML 手册
│   └── tests/                # Pytest 异步集成与迁移测试
├── frontend/                 # React + TypeScript + Vite 单页应用
│   ├── src/
│   │   ├── components/       # 图表、筛选器、布局、项目弹窗、报表组件与 Radix/shadcn UI
│   │   ├── context/          # 认证、全局筛选与主题上下文
│   │   ├── hooks/            # TanStack Query 与持久化 UI 偏好 Hooks
│   │   ├── pages/            # Dashboard, Projects, Project Groups, Developers, Commits, Integrations, Sync, Users
│   │   ├── types/            # 共享 TypeScript API 请求与响应类型
│   │   └── lib/              # API 客户端、日期预设、分组与贡献者工具函数
│   ├── docs/                 # 前端架构文档
│   └── tests/                # Vitest + Testing Library 测试套件
├── docs/
│   ├── media/                # 桌面端预览 PNG、演示 GIF、示例头像与生成脚本
│   └── readme/               # 多语言 README（README_CN.md、README_TW.md、README_JA.md、README_KO.md、README_MY.md）
├── docker-compose.yml        # 全栈容器编排配置
├── start_all.ps1             # Windows 一键本地开发启动脚本
└── .env.example              # Docker Compose 环境变量模板
```

## 文档资源

- **子项目指南**：[`backend/README.md`](../../backend/README.md) · [`frontend/README.md`](../../frontend/README.md)
- **后端内部文档**：[`how-backend-works.md`](../../backend/docs/how-backend-works.md) · [`how-sync-worker-works.md`](../../backend/docs/how-sync-worker-works.md) · [`database.md`](../../backend/docs/database.md) · [`endpoints.md`](../../backend/docs/endpoints.md)
- **可视化 HTML 手册**：[`backend/docs/show-me-html/`](../../backend/docs/show-me-html/)（后端架构、同步 Worker、数据库表结构、API 接口） · [`frontend/docs/show-me-html/how-frontend-works.html`](../../frontend/docs/show-me-html/how-frontend-works.html)（前端架构）
- **前端内部文档**：[`how-frontend-works.md`](../../frontend/docs/how-frontend-works.md)
- **交互式 API 文档**（API 运行时可访问）：`/scalar`（Scalar）与 `/docs`（Swagger UI）
