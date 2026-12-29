<div align="center">

# Developer Activity Dashboard

**非同期 FastAPI バックエンド、独立した同期ワーカー、React + TypeScript UI で構成された GitLab コミット分析ダッシュボード。**

[![Python 3.13+](https://img.shields.io/badge/python-3.13%2B-3776AB?logo=python&logoColor=white)](../../backend/pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](../../frontend/package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](../../frontend/tsconfig.json)
[![uv](https://img.shields.io/badge/managed%20with-uv-DE5FE9)](https://docs.astral.sh/uv/)
[![Ruff](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/astral-sh/ruff/main/assets/badge/v2.json)](https://github.com/astral-sh/ruff)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](../../LICENSE)

[English](../../README.md) | [简体中文](README_CN.md) | [繁體中文](README_TW.md) | **日本語** | [한국어](README_KO.md) | [Bahasa Melayu](README_MY.md)

[プレビュー](#プレビュー) · [主な機能](#主な機能) · [アーキテクチャ](#アーキテクチャ) · [クイックスタート](#クイックスタート) · [ローカル開発](#ローカル開発) · [設定](#設定) · [ドキュメント](#ドキュメント)

<br />

<img src="../media/dashboard-showcase.gif" alt="ライトモード・ダークモード、前期比較 KPI デルタ、リポジトリ別内訳、日次・週次アクティビティ推移、言語別内訳・コミット規模とコードチャーン分析、GitLab グループ、貢献者アバタースタック付きコードホットスポット、12 か月間のアクティビティマトリクス付き開発者プロフィール、コミット単位のファイル除外、グローバル除外ルールを紹介する Developer Activity Dashboard のアニメーションプレビュー" width="100%" />

</div>

---

Developer Activity Dashboard は、GitLab リポジトリからコミット履歴とコード変更行数の統計を取り込んでローカルの SQLite または PostgreSQL データベースに保存し、Git 作成者メールアドレスを開発者プロフィールへ紐付けて、インタラクティブなレポート画面と CSV エクスポートを提供します。

## プレビュー

|                                                              ダッシュボード概要（ライト · 開発者別）                                                               |                                                           ダークモードとリポジトリ別内訳（リポジトリ別）                                                           |
| :----------------------------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![KPI カード、Lines changed 積み上げ棒グラフ、写真とイニシャルアバター付きの Developer contribution を表示するダッシュボード概要](../media/dashboard-overview.png) | ![ダークモードで縦方向 3 列の Repository breakdown、アクティブ開発者アバタースタック、Lines changed チャートを表示するダッシュボード](../media/dashboard-dark.png) |
|                                             *変更行数、追加・削除行数、開発者別の貢献ランキングを並べて確認できます。*                                             |               ***By repository** に切り替える（ページ単位で設定を保存）と、検索可能な 3 列リポジトリ内訳と開発者別の積み上げ棒グラフを表示します。*                |

|                                          日次・週次・曜日別・時間帯別トレンド                                           |                                                       GitLab グループとプロジェクト比較                                                       |
| :-------------------------------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------------------------------------------------: |
| ![ローカルタイムゾーンでの日次・週次・曜日別・時間帯別コードアクティビティ積み上げチャート](../media/activity-trends.png) | ![アバタースタック付きのアクティブ製品グループカードと展開済みプロジェクト比較ツリーを表示する Projects ページ](../media/projects-groups.png) |
| *ゼロ埋めされたタイムラインは、14 日以上の期間で **Code activity (Weekly)** を追加表示し、期間が 2 か月を超えると自動的に **Daily → Monthly** へ切り替わります。* |           *ネストされた GitLab グループ、アクティブリポジトリ数、アバタースタック、折りたたみ可能なグループツリーを探索できます。*            |

|                                                          言語別内訳・コミット規模＆コードチャーン                                                           |                                                                 コードホットスポット＆貢献者アバター                                                                 |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![言語・ファイル種別内訳と XS〜XL コミット規模分布・コードチャーンバランスを並べて表示するダッシュボードインサイト](../media/insights-and-churn.png) | ![Top files、言語種別、貢献者アバタースタック、追加・削除行数を表示する個別プロジェクトの Code hotspots テーブル](../media/project-hotspots.png) |
|  *除外対象外ファイルの言語割合に加え、XS〜XL コミット規模分布、平均/中央値/P90 サイズ、純増行数、任意の **Outlier cap** フィルタリングを確認できます。*  |         ***Top files** と **Top folders** を切り替え、行数・コミット数で並べ替え、パス検索やアバタークリックでの開発者プロフィール遷移が行えます。*          |

|                                                     製品グループ分析と除外ルール継承                                                     |                                                                 個別プロジェクト分析                                                                 |
| :--------------------------------------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Cloud Platform の KPI、グループ除外ルールバッジ、積み上げチャートを表示する個別製品グループページ](../media/project-group-detail.png) | ![Core API の KPI、日次・週次アクティビティチャート、Developer contribution を表示する個別プロジェクトページ](../media/project-detail.png) |
|   ***By developer / By repository** ビュー、週次トレンド、グループ単位の除外ルール上書きを使って、ネストされたリポジトリを集計します。*    |                    *任意のリポジトリへドリルダウンし、日次/月次・週次・曜日別・時間帯別の推移と貢献者ランキングを確認できます。*                    |

|                                                                       開発者一覧                                                                       |                                                                     個別開発者プロフィール                                                                     |
| :----------------------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![写真アバターとイニシャルアバターのサマリーカードおよび積み上げ Developer contributions を表示する開発者一覧ページ](../media/developers-overview.png) | ![12 か月間の Activity matrix、日次アクティビティチャート、検索・ページング対応の Project distribution を表示する個別開発者プロフィール](../media/developer-detail.png) |
|                         *カスタム写真アバターと自動イニシャル表示を組み合わせて、チームメンバーのアウトプットを比較できます。*                         |           *12 か月間の **Activity matrix**（**Commits / Lines** 切り替え、任意の日をクリックして絞り込み）、**Project distribution**、各種トレンドを確認できます。*            |

|                                                   コミットエクスプローラーと除外ファイル内訳                                                    |                                                         同期ヘルスとファイル除外ルール                                                         |
| :-------------------------------------------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------------------------------------: |
| ![集計対象および除外された生成ファイル、SHA コピー、ブランチタグを表示するコミット詳細モーダル付きコミットエクスプローラー](../media/commits-modal.png) | ![グローバルの File exclusion rules 展開状態、GitLab 生成ファイル除外トグル、同期済みリポジトリ一覧を表示する Sync ページ](../media/sync-file-exclusions.png) |
|             *コミットごとの集計対象・除外生成ファイルの内訳確認、SHA コピー、ブランチタグ表示、数式インジェクション対策済み CSV エクスポートが可能です。*             |     *グローバルの glob パターン設定、GitLab 生成ファイル除外の切り替え、ローカル再計算、リポジトリ同期実行の監視を行えます。*     |

## 主な機能

### アナリティクス＆インサイト
- **主要 KPI・前期比較デルタ・積み上げトレンド** — Dashboard、グループ、プロジェクト、開発者の各画面で変更行数・追加・削除・コミット数を把握でき、KPI カードや貢献ランキングに前期比較の増減バッジ（`vs prev Nd`・`New`）を自動表示します。
- **言語・ファイル種別＆ホットスポット分析** — 除外対象外ファイルの言語・拡張子割合（`.py`、`.ts`、`.dart`、`Dockerfile`、`.sql` など）を確認し、**Code hotspots**（**Top files** / **Top folders**、行数・コミット数ソート、**Devs** 列の貢献者アバタースタック）を探索できます。
- **コミット規模＆コードチャーン分析** — XS〜XL のコミット規模分布、平均/中央値/P90 サイズ、純増行数、追加/削除バランスを表示し、オプションの **Outlier cap**（1 コミットあたり `500`〜`5,000` 行上限）で全レポートとエクスポートを統一的に除外できます。
- **自在な視点切り替え＆対話型チャート** — **By developer** と **By repository** をワンクリックで切り替え、凡例項目のクリックで系列を表示/非表示にできます。14 日以上の期間では **Code activity (Weekly)** を表示し、2 か月超の期間では **Daily → Monthly** へ自動集約します。
- **作業リズムの可視化** — 12 か月間の開発者 **Activity matrix**（**Commits / Lines** 切り替え・日付クリックでの絞り込み対応）に加え、閲覧者のブラウザタイムゾーンに自動調整された **Weekday**・ローカル **Hour** チャートで開発傾向を捉えます。
- **共有可能な URL フィルター＆ CSV エクスポート** — 11 種類の期間プリセット、永続的な複数選択フィルター、URL 同期クエリパラメーターとワンクリックの **Share** ボタンを備え、数式安全な **Summary CSV** および **Commit CSV** を出力できます。

### GitLab 同期＆プロジェクト整理
- **グループ階層の自動追従** — GitLab グループとネストされたサブグループを一括トラッキングし、リポジトリ移動時のパス更新も自動反映します。
- **堅牢なバックグラウンドワーカー** — マルチブランチ取り込み、レート制限バックオフ、オンデマンドのバックフィル、シークレット自動マスクを標準搭載。
- **階層的なファイル除外ルール** — グローバル → グループ → プロジェクトのカスケード（`inherit` / `extend` / `override`）でマイグレーション、ロックファイル、OpenAPI 仕様、生成コード、ビルドディレクトリを除外し、ローカルで即座に再計算できます。
- **コミット探索＆ CSV エクスポート** — コミットの詳細（ブランチ、変更行数、GitLab 直リンク）を検索・確認し、数式安全な CSV を出力できます。
- **リアルタイム同期フィード** — トップバーの **Sync & Activity** から同期状態の確認と最新コミットへの移動がすぐに行えます。

### メンバー＆アイデンティティ管理
- **統合された開発者プロフィール** — 複数の Git メールアドレスを 1 つのプロフィールに集約し、過去のコミットも自動で再マッピングします。
- **カスタムアバター＆ユニバーサル配色** — GitLab アバターの取り込みやカスタム画像アップロード（イニシャル自動フォールバック付き）、色覚多様性対応の 16 色パレットに対応。
- **未紐付け作成者の素早いトリアージ** — 未登録の Git コミッターを一覧化し、数秒で開発者へインライン割り当てできます。

### セキュリティ＆デプロイ
- **ロール制御と暗号化** — `admin` / `viewer` 権限、Argon2id パスワードハッシュ、HS256 JWT 認証、Fernet 暗号化 GitLab トークンで安全に運用できます。
- **ユーザー・パスワード＆テーマ管理** — UI・CLI の両方から **Last login** 追跡付きでアカウントを管理でき、セルフサービスのパスワード変更、管理者リセット時の次回ログイン強制変更、ライト / ダーク / システムテーマに対応します。
- **管理者向けシステムログ＆ CSV エクスポート** — **System -> System logs** から認証・ユーザー管理・同期ワーカー・エラーイベントを検索・絞り込み・JSON 詳細表示・CSV エクスポートできます。
- **ストレスのない DB 選択** — SQLite（WAL モード）ですぐに始められ、同一コードベース＆単一マイグレーション履歴のまま PostgreSQL へスケールできます。

## アーキテクチャ

```mermaid
flowchart LR
    Browser["Browser"] --> Frontend["Frontend<br/>React + Vite / Nginx"]
    Frontend -- "/api/v1" --> API["Backend API<br/>FastAPI + Uvicorn"]
    API --> DB[("SQLite / PostgreSQL")]
    Worker["Sync Worker<br/>asyncio polling loop"] --> DB
    Worker -- "REST API v4" --> GitLab["GitLab"]
```

| レイヤー             | 技術スタック                                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **フロントエンド**   | React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, Radix UI / shadcn/ui, Recharts, TanStack Query v5, React Router v7 (`pnpm`) |
| **バックエンド API** | Python 3.14 (`>=3.13`), FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2 (async), Alembic, Scalar OpenAPI (`uv`)                    |
| **同期ワーカー**     | 独立した `asyncio` ワーカー (`app.worker_main`), `httpx`, GitLab REST API v4                                                   |
| **データベース**     | SQLite (`aiosqlite`、デフォルト) または PostgreSQL 17 (`asyncpg`)                                                              |
| **セキュリティ**     | Argon2id (`pwdlib`), HS256 JWT (`pyjwt`), Fernet トークン暗号化 (`cryptography`)                                               |
| **デプロイ**         | Docker Compose (`nginx:1.27-alpine` リバースプロキシ + Python 3.14 slim ランタイム)                                            |

## クイックスタート

**Docker Compose** を使って全サービスをまとめて起動できます。

### 前提条件

- Docker および Docker Compose

### 1. 環境変数を設定する

ルートディレクトリのテンプレートをコピーし、必要なシークレットキーを生成します。

```sh
cp .env.example .env
```

`JWT_SECRET_KEY` と `CREDENTIAL_ENCRYPTION_KEY` を生成し、`.env` に `SEED_ADMIN_PASSWORD` を設定します（Python 標準ライブラリのみで実行可能。または `docker compose run --rm --no-deps api python -c ...` でコンテナ内実行も可能）。

```sh
python -c "import secrets; print(secrets.token_urlsafe(48))"
python -c "import base64, secrets; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"
```

> [!IMPORTANT]
> `CREDENTIAL_ENCRYPTION_KEY` は必ずバックアップし、変更しないでください。保存済みの GitLab パーソナルアクセストークンの暗号化に使用されるため、紛失・変更すると復号できなくなります。`APP_ENV=production` では、`JWT_SECRET_KEY` が空・プレースホルダー・32 文字未満の場合にバックエンドは起動を拒否し、`CREDENTIAL_ENCRYPTION_KEY` が空の場合は認証情報の暗号化/復号を拒否します。

### 2. スタックをビルドして起動する

```sh
docker compose up -d --build
```

### 3. 初期管理者アカウントを作成する

`.env` の `SEED_ADMIN_*` を使用して管理者アカウントをシードします。

```sh
docker compose run --rm api python -m app.db.seed --admin-only
```

> [!TIP]
> `--admin-only` を省略すると、GitLab 連携前に UI を試せるデモ開発者・デモプロジェクト・32 日間の平日サンプルコミットも同時に投入されます。

### 4. アプリケーションを開く

- **ダッシュボード**: <http://localhost:8080>
- **Scalar API リファレンス**: <http://localhost:8080/api/scalar>
- **Swagger UI**: <http://localhost:8080/api/docs>

| サービス   | 役割                                                        | ホストポート             |
| ---------- | ----------------------------------------------------------- | ------------------------ |
| `frontend` | Nginx が React バンドルを配信し、`/api` を `api` へプロキシ | `FRONTEND_PORT` (`8080`) |
| `api`      | `alembic upgrade head` 実行後、FastAPI を起動               | —                        |
| `worker`   | `api` のヘルスチェック通過後に GitLab 同期ワーカーを起動    | —                                |
| `postgres` | オプションの PostgreSQL 17 サービス（`--profile postgres`） | —                                |

### オプション: Docker で PostgreSQL を使用する

デフォルトでは `api` と `worker` は `backend_data` ボリューム上の SQLite を共有します。PostgreSQL を使用する場合:

1. `.env` の PostgreSQL 用 `DATABASE_URL` のコメントを外します。

   ```dotenv
   DATABASE_URL=postgresql+asyncpg://app_user:app_password@postgres:5432/developer_activity
   ```

2. `postgres` プロファイルを有効にして起動します。

   ```sh
   docker compose --profile postgres up -d --build
   ```

## ローカル開発

### 前提条件

- **Python 3.14**（`backend/.python-version` 参照、`pyproject.toml` は `>=3.13` をサポート）および [uv](https://docs.astral.sh/uv/)
- **Node.js 22+**（または 20+）および [pnpm](https://pnpm.io/)

### 方法 A: オールインワンスクリプト（Windows PowerShell）

1. 初回のみバックエンド環境のセットアップとデモデータ投入を行います。

   ```powershell
   Copy-Item backend\.env.example backend\.env
   cd backend
   uv sync
   uv run alembic upgrade head
   uv run python -m app.db.seed
   cd ..
   ```

2. バックエンド API、GitLab 同期ワーカー、Vite 開発サーバーをまとめて起動します。

   ```powershell
   .\start_all.ps1
   ```

   主なフラグ: `-Install`（`uv sync` と `pnpm install` を実行）、`-Migrate`（`alembic upgrade head` を実行）、`-NoReload`、`-Open`、`-BackendHost`、`-BackendPort`、`-FrontendHost`、`-FrontendPort`。`Ctrl+C` で 3 つのプロセスツリーを安全に停止できます。

### 方法 B: 各サービスを手動で起動する

**バックエンド API & 同期ワーカー**（`backend/` で 2 つのターミナルを使用）:

```sh
cd backend
cp .env.example .env
uv sync
uv run alembic upgrade head
uv run python -m app.db.seed

# ターミナル 1 — API サーバー (http://127.0.0.1:8000)
uv run uvicorn app.main:app --reload --reload-dir app --port 8000

# ターミナル 2 — GitLab 同期ワーカー
uv run python -m app.worker_main
```

**フロントエンド**（`frontend/` で 3 つ目のターミナルを使用）:

```sh
cd frontend
pnpm install
pnpm dev
```

<http://localhost:5173> を開きます。Vite 開発サーバーは `/api/*` リクエストを `http://127.0.0.1:8000` にプロキシします。

> [!NOTE]
> `backend/.env.example` のデフォルト開発用シード認証情報は、ユーザー名 `acmeadmin`（`admin@acme.com`）、パスワード `changeme123` です。`backend/` 内で `uv run python -m app.cli --help` を実行すると、アカウントの追加やパスワードリセットを行えます。

## 設定

- **Docker Compose**: ルートの [`.env.example`](../../.env.example)（`.env` にコピー）
- **ローカルバックエンド**: [`backend/.env.example`](../../backend/.env.example)（`backend/.env` にコピー、全 29 件のバックエンド設定とデフォルト値を記載）
- **フロントエンド**: [`frontend/.env.example`](../../frontend/.env.example)（`VITE_API_BASE_URL`、デフォルトは `/api/v1`）

| 変数                         | デフォルト                          | 説明                                                                                   |
| ---------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------- |
| `APP_ENV`                    | `development`                       | `development`、`test`、または `production`（Docker のデフォルトは `production`）       |
| `DATABASE_URL`               | `sqlite+aiosqlite:///./data/app.db` | 非同期 SQLAlchemy 接続 URL（`sqlite+aiosqlite://` または `postgresql+asyncpg://`）     |
| `JWT_SECRET_KEY`             | *(開発用プレースホルダー)*          | HS256 JWT の署名シークレット — **本番環境で必須**（32 文字以上、プレースホルダー不可） |
| `CREDENTIAL_ENCRYPTION_KEY`  | `""`                                | GitLab トークン暗号化用 Fernet キー — **本番環境で必須**                               |
| `REPORTING_TIMEZONE`         | `Asia/Kuala_Lumpur`                 | 同期時の `report_date` 計算および `?tz=` 未指定時のフォールバック IANA タイムゾーン    |
| `EXCLUDE_MERGE_COMMITS`      | `true`                              | `parent_count > 1` のマージコミットをレポートから除外                                  |
| `UNKNOWN_AUTHOR_POLICY`      | `exclude`                           | 未マッピング開発者コミットの扱い（`exclude` または `include_unknown`）                 |
| `MAX_REPORT_DAYS`            | `366`                               | レポートクエリで許可される最大日数                                                     |
| `SYNC_INTERVAL_SECONDS`      | `900`                               | アクティブプロジェクトごとの定期同期間隔（秒）                                         |
| `SYNC_INITIAL_BACKFILL_DAYS` | `90`                                | プロジェクト初回同期時の遡及日数                                                       |
| `GITLAB_SYNC_ALL_REFS`       | `true`                              | デフォルトブランチだけでなく全ブランチのコミットを同期                                 |
| `GITLAB_COLLECT_BRANCH_REFS` | `true`                              | 各コミットが属するブランチ名を取得・保存                                                        |
| `ENABLE_API_DOCS`            | `true`                              | Swagger UI（`/api/docs`）、Scalar（`/api/scalar`）、OpenAPI スキーマ（`/api/openapi.json`）を有効化 |
| `VITE_API_BASE_URL`          | `/api/v1`                           | フロントエンド API ベースパス（Docker ビルド引数 / Vite 環境変数）                              |

## テストとコード品質

### バックエンド（`backend/`）

```sh
cd backend
uv run pytest
uv run ruff check .
uv run ruff format --check .
uv run mypy app
```

SQLite に加えて PostgreSQL でもバックエンドテストを実行する場合は、`uv run pytest` 実行前に専用のテスト用データベース URL（`postgresql+asyncpg://...`）を `TEST_POSTGRES_URL` に設定してください。

### フロントエンド（`frontend/`）

```sh
cd frontend
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## プロジェクト構成

```text
developer-activity-dashboard/
├── backend/                  # FastAPI API、ドメインサービス、Alembic マイグレーション、同期ワーカー
│   ├── alembic/              # データベースマイグレーション履歴
│   ├── app/
│   │   ├── api/v1/           # バージョン付き REST エンドポイント (/api/v1)
│   │   ├── core/             # 設定、JWT 認証、Fernet 暗号化、マスク付きログ
│   │   ├── db/               # 非同期エンジン/セッション、ORM 登録、シードスクリプト
│   │   ├── domains/          # analytics, auth, commits, developers, integrations, logs, projects, sync
│   │   ├── cli.py            # ユーザー管理用管理者 CLI
│   │   ├── main.py           # FastAPI エントリポイント
│   │   └── worker_main.py    # 独立した GitLab 同期ワーカーループ
│   ├── docs/                 # バックエンド設計・スキーマ・エンドポイント資料および HTML ハンドブック
│   └── tests/                # Pytest 非同期統合・マイグレーションテスト
├── frontend/                 # React + TypeScript + Vite SPA
│   ├── src/
│   │   ├── components/       # チャート、フィルター、レイアウト、プロジェクト、レポート、Radix/shadcn UI
│   │   ├── context/          # 認証、グローバルフィルター、テーマコンテキスト
│   │   ├── hooks/            # TanStack Query および UI 設定永続化フック
│   │   ├── pages/            # Dashboard, Projects, Project Groups, Developers, Commits, Integrations, Sync, Users, System Logs
│   │   ├── types/            # 共有 TypeScript API 型定義
│   │   └── lib/              # API クライアント、日付プリセット、グループ/貢献者ヘルパー、フォーマットユーティリティ
│   ├── docs/                 # フロントエンドアーキテクチャドキュメント
│   └── tests/                # Vitest + Testing Library テストスイート
├── docs/
│   ├── media/                # デスクトッププレビュー PNG、ショーケース GIF、サンプルアバター、生成スクリプト
│   └── readme/               # 多言語 README（README_CN.md、README_TW.md、README_JA.md、README_KO.md、README_MY.md）
├── docker-compose.yml        # フルスタックコンテナ構成
├── start_all.ps1             # Windows オールインワンローカル開発ランチャー
└── .env.example              # Docker Compose 環境変数テンプレート
```

## ドキュメント

- **サブプロジェクトガイド**: [`backend/README.md`](../../backend/README.md) · [`frontend/README.md`](../../frontend/README.md)
- **バックエンド詳細**: [`how-backend-works.md`](../../backend/docs/how-backend-works.md) · [`how-sync-worker-works.md`](../../backend/docs/how-sync-worker-works.md) · [`database.md`](../../backend/docs/database.md) · [`endpoints.md`](../../backend/docs/endpoints.md)
- **ビジュアル HTML ハンドブック**: [`backend/docs/show-me-html/`](../../backend/docs/show-me-html/)（バックエンド構成・同期ワーカー・DB スキーマ・API エンドポイント） · [`frontend/docs/show-me-html/how-frontend-works.html`](../../frontend/docs/show-me-html/how-frontend-works.html)（フロントエンド構成）
- **フロントエンド詳細**: [`how-frontend-works.md`](../../frontend/docs/how-frontend-works.md)
- **インタラクティブ API ドキュメント**: プロキシ経由の `/api/scalar`（Scalar）・`/api/docs`（Swagger UI）、または API サーバー直接の `/scalar`・`/docs`
