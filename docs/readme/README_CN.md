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

<img src="../media/dashboard-showcase.gif" alt="Developer Activity Dashboard 功能演示动图，展示浅色与深色模式、KPI 周期环比、仓库分布、每日与每周活跃趋势、语言分布与提交规模代码变动洞察、GitLab 分组、带贡献者头像堆叠的代码热点、含 12 个月活跃度矩阵的开发者档案、提交排除文件详情以及全局排除规则" width="100%" />

</div>

---

Developer Activity Dashboard 从 GitLab 仓库拉取提交历史与代码行变更统计，写入本地 SQLite 或 PostgreSQL 数据库，将 Git 作者邮箱映射到开发者档案，并提供交互式分析视图与 CSV 导出能力。

## 界面预览

|                                                   总览看板（浅色 · 按开发者）                                                   |                                                深色模式与仓库分布（按仓库）                                                |
| :-----------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------: |
| ![总览看板，展示 KPI 指标卡、Lines changed 堆叠柱状图以及包含照片与首字母头像的开发者贡献列表](../media/dashboard-overview.png) | ![深色模式下的总览看板，展示纵向 3 列排布的仓库分布与活跃开发者头像堆叠及 Lines changed 图表](../media/dashboard-dark.png) |
|                                        *并排查看代码变更量、增删行数与开发者贡献排名。*                                         |              *切换至 **By repository**（按页面记住偏好），查看可搜索的 3 列仓库分布与按开发者堆叠的柱状图。*               |

|                                         每日、每周、星期与时段活跃趋势                                         |                                        GitLab 分组与项目对比                                        |
| :--------------------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------: |
|        ![本地时区下的每日、每周、星期与小时代码活跃度堆叠图表](../media/activity-trends.png)        | ![项目页面，展示包含头像堆叠的活跃产品分组卡片以及可展开的项目对比树](../media/projects-groups.png) |
| *完整补零的时间轴在 14 天及以上范围展示 **Code activity (Weekly)**，并在超过 2 个月时自动聚合 **Daily → Monthly**。* |                *浏览嵌套 GitLab 分组、活跃仓库数量、开发者头像堆叠与可折叠分组树。*                 |

|                                                    语言分布、提交规模与代码变动                                                     |                                                  代码热点与贡献者头像堆叠                                                   |
| :---------------------------------------------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------------------------------: |
| ![总览看板洞察行，展示语言与文件类型占比、XS–XL 提交规模分布与代码增删变动比例](../media/insights-and-churn.png) | ![单个项目的 Code hotspots 表格，展示高频文件、语言类型、贡献者头像堆叠与增删行数](../media/project-hotspots.png) |
|      *查看未排除文件的语言占比、XS–XL 提交规模分布、均值/中位数/P90 规模、净增行数，以及可选的 **Outlier cap** 异常过滤。*       |       *在 **Top files** 与 **Top folders** 间切换，按行数或提交数排序，内联搜索路径，并直接点击头像跳转贡献者档案。*        |

|                                                     产品分组分析与排除规则级联                                                     |                                                     单个项目分析                                                     |
| :--------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------: |
| ![单个产品分组详情页，展示 Cloud Platform 的 KPI、分组排除规则徽标与堆叠图表](../media/project-group-detail.png) | ![单个项目详情页，展示 Core API 的 KPI、每日与每周活跃度图表以及开发者贡献排名](../media/project-detail.png) |
|         *通过 **By developer / By repository** 视图汇总嵌套仓库，查看每周趋势与分组级排除覆盖规则。*         |                      *下钻任意仓库，查看每日/每月、每周、星期与小时趋势及贡献者排名。*                       |

|                                                 开发者总览                                                  |                                                  单个开发者档案                                                   |
| :---------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------: |
| ![开发者总览页，展示照片与首字母头像汇总卡片以及按仓库堆叠的开发者贡献图](../media/developers-overview.png) | ![单个开发者详情页，展示 12 个月 Activity matrix、每日活跃度图表以及支持搜索分页的项目分布卡片](../media/developer-detail.png) |
|                      *结合自定义照片头像与自动首字母回退，直观对比团队成员代码产出。*                       |     *查看 12 个月 **Activity matrix**（支持 **Commits / Lines** 切换与点击单日筛选）、**Project distribution** 与趋势图表。*      |

|                                             提交记录浏览器与排除文件明细                                              |                                                同步健康度与文件排除规则                                                 |
| :-------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------: |
| ![提交记录浏览器与提交详情弹窗，展示计入与被排除的生成文件、SHA 复制与分支标签](../media/commits-modal.png) | ![同步页面，展示展开的全局文件排除规则、GitLab 生成文件开关与已同步仓库列表](../media/sync-file-exclusions.png) |
|       *检视每次提交中计入与被排除的生成文件、复制 SHA、查看分支标签，并导出防公式注入的 CSV 文件。*        |       *配置全局 glob 模式、切换 GitLab 生成文件排除开关、本地即时重算，并监控仓库同步运行状态。*       |

## 核心功能

### 活跃度分析与洞察
- **核心 KPI、周期环比与堆叠趋势** — 在 Dashboard、项目分组、单个项目与开发者视图中，实时追踪变更行数、新增、删除与提交数，并在 KPI 卡片与贡献排名中自动展示周期环比增减徽标（`vs prev Nd` 与 `New`）。
- **语言、文件类型与代码热点分析** — 洞察未排除文件的语言与扩展名占比（`.py`、`.ts`、`.dart`、`Dockerfile`、`.sql` 等），并下钻查看 **Code hotspots**（**Top files** 与 **Top folders**，支持按行数或提交数排序，并在 **Devs** 列展示活跃开发者头像堆叠）。
- **提交规模与代码变动分析** — 查看 XS–XL 提交规模分布、均值/中位数/P90 规模、净增行数与增删比例，并支持可选的 **Outlier cap**（单次提交 `500`–`5,000` 行上限），跨所有图表、表格与导出保持一致。
- **多维视角与交互图表** — 一键切换 **By developer** 与 **By repository** 视图，点击图例项可显示或隐藏单个系列；在 14 天及以上范围展示 **Code activity (Weekly)**，日期超过 2 个月时自动从 **Daily** 聚合为 **Monthly**。
- **编码节律一目了然** — 通过 12 个月开发者 **Activity matrix**（支持 **Commits / Lines** 切换与点击单日筛选）以及 **Weekday** 和本地 **Hour** 分布图洞察开发习惯，自动适配每位访问者的浏览器时区。
- **可分享 URL 筛选与 CSV 导出** — 内置 11 个日历快捷预设、持久化多选开发者与项目筛选器以及同步至 URL 的查询参数，支持一键 **Share** 复制当前视图链接，并提供防公式注入的 **Summary CSV** 与 **Commit CSV** 导出。

### GitLab 同步与项目组织
- **自动映射分组层级** — 批量纳管 GitLab 分组与嵌套子组；仓库跨命名空间移动时自动更新路径与归属。
- **高可靠后台同步 Worker** — 开箱支持多分支拉取、按主机限流退避、按需回溯补齐，以及日志凭据自动脱敏。
- **分级文件排除规则** — 通过全局 → 分组 → 项目的层级规则（`inherit`、`extend`、`override`）排除迁移脚本、锁文件、OpenAPI 规范、生成代码及构建目录，支持本地即时重算。
- **提交浏览器与 CSV 导出** — 快速搜索、排序并检视提交详情（分支标签、行数统计、GitLab 直达链接），支持防公式注入的 CSV 导出。
- **顶部实时动态流** — 通过顶栏 **Sync & Activity** 随时掌握仓库同步健康度，一键直达最新提交。

### 团队成员与身份治理
- **统一开发者档案** — 将多个 Git 邮箱合并到同一开发者名下，自动回溯重映射历史提交。
- **个性化头像与无障碍配色** — 直接导入 GitLab 头像或上传自定义照片（无图自动显示首字母），内置 16 种色盲友好图表配色。
- **未映射作者快速认领** — 集中呈现未知 Git 提交者，数秒内完成内联归属绑定。

### 安全与部署
- **角色权限与凭据加密** — 支持 `admin` / `viewer` 角色、Argon2id 密码哈希、HS256 JWT 认证与 Fernet 加密 GitLab 令牌。
- **用户、密码与多主题体验** — 通过界面或 CLI 管理账号、追踪 **Last login**、支持自助修改密码与管理员重置后强制改密，并支持浅色 / 深色 / 跟随系统主题。
- **管理员系统日志与 CSV 导出** — 在 **System -> System logs** 中搜索、筛选、检视结构化 JSON 详情并导出持久化的登录认证、用户管理、同步 Worker 与错误事件日志。
- **零摩擦双数据库支持** — 默认使用 SQLite（WAL 模式）即刻启动，随时无缝扩展至 PostgreSQL，共用一套代码与迁移历史。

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
- **Scalar API 文档**：<http://localhost:8080/api/scalar>
- **Swagger UI**：<http://localhost:8080/api/docs>

| 服务       | 用途                                              | 宿主机端口               |
| ---------- | ------------------------------------------------- | ------------------------ |
| `frontend` | Nginx 托管 React 构建产物并将 `/api` 代理至 `api` | `FRONTEND_PORT` (`8080`) |
| `api`      | 执行 `alembic upgrade head` 后启动 FastAPI        | —                        |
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
| `GITLAB_COLLECT_BRANCH_REFS` | `true`                              | 拉取并记录每条提交所属分支名称                                                                   |
| `ENABLE_API_DOCS`            | `true`                              | 启用 Swagger UI（`/api/docs`）、Scalar（`/api/scalar`）与 OpenAPI 规范（`/api/openapi.json`）    |
| `VITE_API_BASE_URL`          | `/api/v1`                           | 前端 API 基础路径（Docker 构建参数 / Vite 环境变量）                                             |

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
│   │   ├── domains/          # analytics, auth, commits, developers, integrations, logs, projects, sync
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
│   │   ├── pages/            # Dashboard, Projects, Project Groups, Developers, Commits, Integrations, Sync, Users, System Logs
│   │   ├── types/            # 共享 TypeScript API 请求与响应类型
│   │   └── lib/              # API 客户端、日期预设、分组与贡献者辅助函数、格式化工具函数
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
- **交互式 API 文档**：通过代理访问 `/api/scalar`（Scalar）与 `/api/docs`（Swagger UI），或直接访问 API 服务的 `/scalar` 与 `/docs`
