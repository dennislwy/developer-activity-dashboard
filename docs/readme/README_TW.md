<div align="center">

# Developer Activity Dashboard

**結合非同步 FastAPI 後端、獨立同步 Worker 與 React + TypeScript 前端的 GitLab 提交數據分析儀表板。**

[![Python 3.13+](https://img.shields.io/badge/python-3.13%2B-3776AB?logo=python&logoColor=white)](../../backend/pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](../../frontend/package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](../../frontend/tsconfig.json)
[![uv](https://img.shields.io/badge/managed%20with-uv-DE5FE9)](https://docs.astral.sh/uv/)
[![Ruff](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/astral-sh/ruff/main/assets/badge/v2.json)](https://github.com/astral-sh/ruff)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](../../LICENSE)

[English](../../README.md) | [简体中文](README_CN.md) | **繁體中文** | [日本語](README_JA.md) | [한국어](README_KO.md) | [Bahasa Melayu](README_MY.md)

[介面預覽](#介面預覽) · [核心功能](#核心功能) · [系統架構](#系統架構) · [快速開始](#快速開始) · [本機開發](#本機開發) · [設定說明](#設定說明) · [文件資源](#文件資源)

<br />

<img src="../media/dashboard-showcase.gif" alt="Developer Activity Dashboard 功能展示動畫，呈現淺色與深色主題、KPI 前期比較變動、儲存庫分佈、每日與每週活躍趨勢、語言分佈與提交規模程式碼變動洞察、GitLab 群組、含貢獻者頭像堆疊的程式碼熱點、12 個月活躍度矩陣的開發者個人頁面、提交檔案排除明細與全域排除規則" width="100%" />

</div>

---

Developer Activity Dashboard 會從 GitLab 儲存庫同步提交歷史與程式碼行數變更統計至本機 SQLite 或 PostgreSQL 資料庫，將 Git 作者電子郵件對應到開發者個人檔案，並提供互動式報表檢視與 CSV 匯出功能。

## 介面預覽

|                                                  總覽儀表板（淺色 · 依開發者）                                                  |                                                深色模式與儲存庫分佈（依儲存庫）                                                |
| :-----------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------: |
| ![總覽儀表板，顯示 KPI 指標卡、Lines changed 堆疊長條圖以及包含相片與縮寫頭像的開發者貢獻清單](../media/dashboard-overview.png) | ![深色模式下的總覽儀表板，顯示縱向 3 欄排列的儲存庫分佈與活躍開發者頭像堆疊及 Lines changed 圖表](../media/dashboard-dark.png) |
|                                       *並排檢視程式碼變更量、增刪行數與開發者貢獻排名。*                                        |               *切換至 **By repository**（依頁面記憶偏好），檢視可搜尋的 3 欄儲存庫分佈與依開發者堆疊的長條圖。*                |

|                                                 每日、每週、星期與時段活躍趨勢                                                 |                                        GitLab 群組與專案比較                                        |
| :--------------------------------------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------: |
| ![本機時區下的每日、每週、星期與小時程式碼活躍度堆疊圖表](../media/activity-trends.png)                                      | ![專案頁面，顯示包含頭像堆疊的活躍產品群組卡片以及可展開的專案比較樹](../media/projects-groups.png) |
| *完整補零的時間軸在 14 天以上區間會新增 **Code activity (Weekly)**，並在超過 2 個月時自動彙整為 **Daily → Monthly**。*       |               *瀏覽巢狀 GitLab 群組、活躍儲存庫數量、開發者頭像堆疊與可摺疊群組樹。*                |

|                                                     語言分佈、提交規模與程式碼變動                                                     |                                                   程式碼熱點與貢獻者頭像堆疊                                                    |
| :------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------: |
| ![總覽儀表板洞察列，顯示語言與檔案類型占比、XS–XL 提交規模分佈與程式碼增刪變動比例](../media/insights-and-churn.png) | ![單一專案的 Code hotspots 表格，顯示高頻檔案、語言類型、貢獻者頭像堆疊與增刪行數](../media/project-hotspots.png) |
|      *檢視未排除檔案的語言占比、XS–XL 提交規模分佈、平均/中位數/P90 規模、淨增行數，以及可選的 **Outlier cap** 異常值過濾。*       |       *在 **Top files** 與 **Top folders** 間切換，依行數或提交數排序，內嵌搜尋路徑，並點擊頭像直達任意貢獻者個人檔案。*        |

|                                            產品群組分析與排除規則級聯                                             |                                                    單一專案分析                                                     |
| :---------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------: |
| ![單一產品群組頁面，顯示 Cloud Platform KPI、群組排除規則徽章與堆疊圖表](../media/project-group-detail.png)       | ![單一專案詳情頁，顯示 Core API KPI、每日與每週活躍度圖表及開發者貢獻](../media/project-detail.png)                 |
| *透過 **By developer / By repository** 檢視彙總巢狀儲存庫，並呈現每週趨勢與群組層級排除規則覆寫。*                |              *深入檢視任一儲存庫的每日/每月、每週、星期與小時趨勢，以及貢獻者排名。*                                |

|                                                 開發者總覽                                                  |                                                 單一開發者檔案                                                  |
| :---------------------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------------------: |
| ![開發者總覽頁，顯示相片與縮寫頭像彙總卡片以及堆疊式開發者貢獻圖](../media/developers-overview.png)         | ![單一開發者檔案頁，顯示 12 個月 Activity matrix、每日活躍度圖表及支援搜尋分頁的專案分佈卡片](../media/developer-detail.png) |
|                       *整合自訂相片頭像與自動縮寫備援，直覺比較團隊成員的程式產出。*                        | *檢視 12 個月 **Activity matrix**（支援 **Commits / Lines** 切換與點擊任一天篩選）、**Project distribution** 與活躍趨勢。* |

|                                        提交紀錄瀏覽器與排除檔案明細                                         |                                                  同步健康度與檔案排除規則                                                   |
| :---------------------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------------------------------: |
| ![提交紀錄瀏覽器與提交詳情視窗，顯示納入計算與已排除的產生檔案、SHA 複製與分支標籤](../media/commits-modal.png) | ![同步頁面，展開全域 File exclusion rules、GitLab 產生檔案切換開關與已同步儲存庫表格](../media/sync-file-exclusions.png)   |
|     *逐筆檢視提交中納入計算與已排除的產生檔案、複製 SHA、查看分支標籤，並匯出防公式注入的 CSV 檔案。*       | *設定全域 glob 樣式、切換 GitLab 產生檔案排除開關、在本機重新計算統計，並監控儲存庫同步執行狀態。*                          |

## 核心功能

### 活躍度分析與洞察
- **核心 KPI、區間比較與堆疊趨勢** — 於 Dashboard、專案群組、單一專案與開發者檢視中，即時追蹤變更行數、新增、刪除與提交數，並在 KPI 卡片與貢獻排名自動呈現前期比較變動徽章（`vs prev Nd` 與 `New`）。
- **語言、檔案類型與程式碼熱點分析** — 檢視未排除檔案的語言與副檔名占比（`.py`、`.ts`、`.dart`、`Dockerfile`、`.sql` 等），並深入檢視 **Code hotspots**（**Top files** 與 **Top folders**，支援依行數或提交數排序，並在 **Devs** 欄位顯示貢獻者頭像堆疊）。
- **提交規模與程式碼變動洞察** — 掌握 XS–XL 提交規模分佈、平均/中位數/P90 規模、淨行數與增刪比例，搭配可選的 **Outlier cap**（單筆提交 `500`–`5,000` 行上限），跨所有報表與匯出維持一致。
- **多維視角與互動圖表** — 一鍵切換 **By developer** 與 **By repository** 視角，點擊圖例項目即可顯示或隱藏個別系列；在 14 天以上區間顯示 **Code activity (Weekly)**，並於超過 2 個月時自動將 **Daily → Monthly** 彙整。
- **開發節奏一目了然** — 透過 12 個月開發者 **Activity matrix**（支援 **Commits / Lines** 切換與點擊日期篩選），搭配依檢視者瀏覽器時區自動調整的 **Weekday** 與本機 **Hour** 圖表，掌握開發時段習慣。
- **可分享 URL 篩選與 CSV 匯出** — 內建 11 個日曆快捷預設、記憶式多選開發者與專案篩選器及同步至 URL 的查詢參數，支援一鍵 **Share** 複製連結，並提供防公式注入的 **Summary CSV** 與 **Commit CSV** 匯出。

### GitLab 同步與專案組織
- **自動對應群組層級** — 批次追蹤 GitLab 群組與巢狀子群組；儲存庫跨命名空間搬移時自動更新路徑與歸屬。
- **高可靠背景同步 Worker** — 開箱支援多分支擷取、依主機限流退避、按需回補同步，以及日誌機密自動遮蔽。
- **分級檔案排除規則** — 透過全域 → 群組 → 專案的層級規則（`inherit`、`extend`、`override`）排除遷移檔、鎖定檔、OpenAPI 規格、產生程式碼與建置目錄，並支援本機即時重算。
- **提交瀏覽器與 CSV 匯出** — 快速搜尋、排序並檢視提交細節（分支標籤、行數統計、GitLab 直達連結），支援防公式注入的 CSV 匯出。
- **頂部即時動態流** — 透過頂部列 **Sync & Activity** 隨時掌握儲存庫同步健康度，一鍵開啟近期提交。

### 團隊成員與身分治理
- **統一開發者檔案** — 將多組 Git 電子郵件合併至同一開發者名下，自動回溯重新對應歷史提交。
- **自訂頭像與無障礙配色** — 直接匯入 GitLab 頭像或上傳個人照片（無圖自動顯示縮寫），內建 16 種色盲友善圖表配色。
- **未對應作者快速認領** — 集中列出未知 Git 提交者，幾秒內完成內嵌歸屬指派。

### 安全與部署
- **角色權限與憑證加密** — 支援 `admin` / `viewer` 角色、Argon2id 密碼雜湊、HS256 JWT 驗證與 Fernet 加密 GitLab 權杖。
- **使用者、密碼與多主題體驗** — 透過介面或 CLI 管理帳號、追蹤 **Last login**、支援自助變更密碼與管理員重設後強制變更密碼，並支援淺色 / 深色 / 依系統外觀主題。
- **管理員系統日誌與 CSV 匯出** — 在 **System -> System logs** 中搜尋、篩選、檢視結構化 JSON 明細並匯出持久化的驗證、使用者管理、同步 Worker 與錯誤事件。
- **零摩擦雙資料庫選擇** — 預設以 SQLite（WAL 模式）立即啟動，隨時無縫擴充至 PostgreSQL，共用同一套程式碼與遷移紀錄。

## 系統架構

```mermaid
flowchart LR
    Browser["Browser"] --> Frontend["Frontend<br/>React + Vite / Nginx"]
    Frontend -- "/api/v1" --> API["Backend API<br/>FastAPI + Uvicorn"]
    API --> DB[("SQLite / PostgreSQL")]
    Worker["Sync Worker<br/>asyncio polling loop"] --> DB
    Worker -- "REST API v4" --> GitLab["GitLab"]
```

| 層級            | 技術堆疊                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **前端**        | React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, Radix UI / shadcn/ui, Recharts, TanStack Query v5, React Router v7 (`pnpm`) |
| **後端 API**    | Python 3.14 (`>=3.13`), FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2 (async), Alembic, Scalar OpenAPI (`uv`)                    |
| **同步 Worker** | 獨立 `asyncio` Worker (`app.worker_main`), `httpx`, GitLab REST API v4                                                         |
| **資料庫**      | SQLite (`aiosqlite`，預設) 或 PostgreSQL 17 (`asyncpg`)                                                                        |
| **安全驗證**    | Argon2id (`pwdlib`), HS256 JWT (`pyjwt`), Fernet 權杖加密 (`cryptography`)                                                     |
| **容器部署**    | Docker Compose (`nginx:1.27-alpine` 反向代理 + Python 3.14 slim 執行環境)                                                      |

## 快速開始

使用 **Docker Compose** 快速啟動完整服務：

### 前置需求

- Docker 與 Docker Compose

### 1. 設定環境變數

複製根目錄範本並產生所需金鑰：

```sh
cp .env.example .env
```

產生 `JWT_SECRET_KEY` 與 `CREDENTIAL_ENCRYPTION_KEY`，並在 `.env` 中設定 `SEED_ADMIN_PASSWORD`（僅需 Python 標準函式庫，亦可透過 `docker compose run --rm --no-deps api python -c ...` 於容器內產生）：

```sh
python -c "import secrets; print(secrets.token_urlsafe(48))"
python -c "import base64, secrets; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"
```

> [!IMPORTANT]
> 請妥善備份並保持 `CREDENTIAL_ENCRYPTION_KEY` 不變。它用來加密儲存於資料庫中的 GitLab 個人存取權杖；輪替或遺失將導致既有權杖無法解密。在 `APP_ENV=production` 模式下，若 `JWT_SECRET_KEY` 為空、仍為預設佔位字串或長度少於 32 字元，後端將拒絕啟動；若 `CREDENTIAL_ENCRYPTION_KEY` 為空，後端將拒絕加解密憑證。

### 2. 建置並啟動服務

```sh
docker compose up -d --build
```

### 3. 建立初始管理員帳號

依據 `.env` 中的 `SEED_ADMIN_*` 建立管理員帳號：

```sh
docker compose run --rm api python -m app.db.seed --admin-only
```

> [!TIP]
> 省略 `--admin-only` 可一併匯入示範開發者、示範專案與 32 天區間內的工作日範例提交，方便在連接 GitLab 前先體驗介面。

### 4. 開啟應用程式

- **Dashboard 前端**：<http://localhost:8080>
- **Scalar API 文件**：<http://localhost:8080/api/scalar>
- **Swagger UI**：<http://localhost:8080/api/docs>

| 服務       | 用途                                              | 主機連接埠               |
| ---------- | ------------------------------------------------- | ------------------------ |
| `frontend` | Nginx 提供 React 建置檔案並將 `/api` 代理至 `api` | `FRONTEND_PORT` (`8080`) |
| `api`      | 執行 `alembic upgrade head` 後啟動 FastAPI        | —                        |
| `worker`   | 於 `api` 通過健康檢查後執行 GitLab 同步 Worker    | —                                |
| `postgres` | 選用 PostgreSQL 17 服務（`--profile postgres`）   | —                                |

### 選用：在 Docker 中使用 PostgreSQL

預設情況下，`api` 與 `worker` 透過 `backend_data` 磁碟區共用 SQLite 資料庫。若要改用 PostgreSQL：

1. 在 `.env` 中取消註解 PostgreSQL 的 `DATABASE_URL`：

   ```dotenv
   DATABASE_URL=postgresql+asyncpg://app_user:app_password@postgres:5432/developer_activity
   ```

2. 以 `postgres` profile 啟動服務：

   ```sh
   docker compose --profile postgres up -d --build
   ```

## 本機開發

### 前置需求

- **Python 3.14**（見 `backend/.python-version`；`pyproject.toml` 支援 `>=3.13`）與 [uv](https://docs.astral.sh/uv/)
- **Node.js 22+**（或 20+）與 [pnpm](https://pnpm.io/)

### 方式 A：一鍵啟動腳本（Windows PowerShell）

1. 初次設定後端環境並建立範例資料：

   ```powershell
   Copy-Item backend\.env.example backend\.env
   cd backend
   uv sync
   uv run alembic upgrade head
   uv run python -m app.db.seed
   cd ..
   ```

2. 一鍵同時啟動後端 API、GitLab 同步 Worker 與 Vite 開發伺服器：

   ```powershell
   .\start_all.ps1
   ```

   常用旗標：`-Install`（執行 `uv sync` 與 `pnpm install`）、`-Migrate`（執行 `alembic upgrade head`）、`-NoReload`、`-Open`、`-BackendHost`、`-BackendPort`、`-FrontendHost`、`-FrontendPort`。按下 `Ctrl+C` 即可乾淨停止全部三個程序樹。

### 方式 B：手動個別啟動服務

**後端 API 與同步 Worker**（兩個終端機，皆於 `backend/` 目錄下）：

```sh
cd backend
cp .env.example .env
uv sync
uv run alembic upgrade head
uv run python -m app.db.seed

# 終端機 1 — API 伺服器 (http://127.0.0.1:8000)
uv run uvicorn app.main:app --reload --reload-dir app --port 8000

# 終端機 2 — GitLab 同步 Worker
uv run python -m app.worker_main
```

**前端**（第三個終端機，於 `frontend/` 目錄下）：

```sh
cd frontend
pnpm install
pnpm dev
```

開啟 <http://localhost:5173>。Vite 開發伺服器會自動將 `/api/*` 請求代理至 `http://127.0.0.1:8000`。

> [!NOTE]
> `backend/.env.example` 內建的開發管理員帳密為帳號 `acmeadmin`（電子郵件 `admin@acme.com`）、密碼 `changeme123`。隨時可在 `backend/` 執行 `uv run python -m app.cli --help` 管理帳號或重設密碼。

## 設定說明

- **Docker Compose**：根目錄 [`.env.example`](../../.env.example)（複製為 `.env`）。
- **本機後端**：[`backend/.env.example`](../../backend/.env.example)（複製為 `backend/.env`），列出全部 29 項後端設定與預設值。
- **前端**：[`frontend/.env.example`](../../frontend/.env.example)（`VITE_API_BASE_URL`，預設為 `/api/v1`）。

| 變數                         | 預設值                              | 說明                                                                           |
| ---------------------------- | ----------------------------------- | ------------------------------------------------------------------------------ |
| `APP_ENV`                    | `development`                       | `development`、`test` 或 `production`（Docker 預設為 `production`）            |
| `DATABASE_URL`               | `sqlite+aiosqlite:///./data/app.db` | 非同步 SQLAlchemy 連線字串（`sqlite+aiosqlite://` 或 `postgresql+asyncpg://`） |
| `JWT_SECRET_KEY`             | *(開發佔位字串)*                    | HS256 JWT 簽章密鑰 — **正式環境必填**（`>= 32` 字元且不可使用佔位字串）        |
| `CREDENTIAL_ENCRYPTION_KEY`  | `""`                                | GitLab 權杖 Fernet 加密金鑰 — **正式環境必填**                                 |
| `REPORTING_TIMEZONE`         | `Asia/Kuala_Lumpur`                 | 同步計算 `report_date` 的預設 IANA 時區，以及未帶 `?tz=` 時的回退時區          |
| `EXCLUDE_MERGE_COMMITS`      | `true`                              | 報表中排除 `parent_count > 1` 的合併提交                                       |
| `UNKNOWN_AUTHOR_POLICY`      | `exclude`                           | 未對應開發者提交的處理策略：`exclude` 或 `include_unknown`                     |
| `MAX_REPORT_DAYS`            | `366`                               | 單次報表查詢允許的最大天數範圍                                                 |
| `SYNC_INTERVAL_SECONDS`      | `900`                               | 活躍專案排程同步間隔（秒）                                                     |
| `SYNC_INITIAL_BACKFILL_DAYS` | `90`                                | 專案首次同步的初始回補天數                                                     |
| `GITLAB_SYNC_ALL_REFS`       | `true`                              | 同步儲存庫所有分支而非僅預設分支                                               |
| `GITLAB_COLLECT_BRANCH_REFS` | `true`                              | 擷取並記錄每筆提交所屬分支名稱                                                                 |
| `ENABLE_API_DOCS`            | `true`                              | 啟用 Swagger UI（`/api/docs`）、Scalar（`/api/scalar`）與 OpenAPI 結構描述（`/api/openapi.json`） |
| `VITE_API_BASE_URL`          | `/api/v1`                           | 前端 API 基底路徑（Docker 建置參數 / Vite 環境變數）                                           |

## 測試與程式碼品質

### 後端（`backend/`）

```sh
cd backend
uv run pytest
uv run ruff check .
uv run ruff format --check .
uv run mypy app
```

若要同時針對 PostgreSQL 與 SQLite 執行後端測試，可在執行 `uv run pytest` 前將 `TEST_POSTGRES_URL` 設為可連線的專用測試資料庫（`postgresql+asyncpg://...`）。

### 前端（`frontend/`）

```sh
cd frontend
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## 專案結構

```text
developer-activity-dashboard/
├── backend/                  # FastAPI API、領域服務、Alembic 遷移與同步 Worker
│   ├── alembic/              # 資料庫遷移紀錄
│   ├── app/
│   │   ├── api/v1/           # 版本化 REST 路由 (/api/v1)
│   │   ├── core/             # 設定、JWT 驗證、Fernet 加密、遮蔽日誌
│   │   ├── db/               # 非同步引擎/工作階段、ORM 註冊與種子資料腳本
│   │   ├── domains/          # analytics, auth, commits, developers, integrations, logs, projects, sync
│   │   ├── cli.py            # 使用者管理管理員 CLI
│   │   ├── main.py           # FastAPI 應用程式進入點
│   │   └── worker_main.py    # 獨立 GitLab 同步 Worker 主迴圈
│   ├── docs/                 # 後端架構、資料庫、端點文件及互動式 HTML 手冊
│   └── tests/                # Pytest 非同步整合與遷移測試
├── frontend/                 # React + TypeScript + Vite 單頁應用程式
│   ├── src/
│   │   ├── components/       # 圖表、篩選器、版面配置、專案對話框、報表元件與 Radix/shadcn UI
│   │   ├── context/          # 驗證、全域篩選與主題 Context
│   │   ├── hooks/            # TanStack Query 與記憶 UI 偏好 Hooks
│   │   ├── pages/            # Dashboard, Projects, Project Groups, Developers, Commits, Integrations, Sync, Users, System Logs
│   │   ├── types/            # 共用 TypeScript API 請求與回應型別
│   │   └── lib/              # API 用戶端、日期預設、群組與貢獻者輔助函式
│   ├── docs/                 # 前端架構文件
│   └── tests/                # Vitest + Testing Library 測試套件
├── docs/
│   ├── media/                # 桌面版預覽 PNG、展示 GIF、範例頭像與產生腳本
│   └── readme/               # 多語系 README（README_CN.md、README_TW.md、README_JA.md、README_KO.md、README_MY.md）
├── docker-compose.yml        # 全端容器編排設定
├── start_all.ps1             # Windows 一鍵本機開發啟動腳本
└── .env.example              # Docker Compose 環境變數範本
```

## 文件資源

- **子專案指南**：[`backend/README.md`](../../backend/README.md) · [`frontend/README.md`](../../frontend/README.md)
- **後端內部文件**：[`how-backend-works.md`](../../backend/docs/how-backend-works.md) · [`how-sync-worker-works.md`](../../backend/docs/how-sync-worker-works.md) · [`database.md`](../../backend/docs/database.md) · [`endpoints.md`](../../backend/docs/endpoints.md)
- **視覺化 HTML 手冊**：[`backend/docs/show-me-html/`](../../backend/docs/show-me-html/)（後端架構、同步 Worker、資料庫結構、API 端點） · [`frontend/docs/show-me-html/how-frontend-works.html`](../../frontend/docs/show-me-html/how-frontend-works.html)（前端架構）
- **前端內部文件**：[`how-frontend-works.md`](../../frontend/docs/how-frontend-works.md)
- **互動式 API 文件**：透過代理瀏覽 `/api/scalar`（Scalar）與 `/api/docs`（Swagger UI），或直接存取 API 伺服器的 `/scalar` 與 `/docs`
