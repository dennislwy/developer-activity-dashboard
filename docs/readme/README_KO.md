<div align="center">

# Developer Activity Dashboard

**비동기 FastAPI 백엔드, 독립 동기화 워커, React + TypeScript UI로 구성된 GitLab 커밋 분석 대시보드.**

[![Python 3.13+](https://img.shields.io/badge/python-3.13%2B-3776AB?logo=python&logoColor=white)](../../backend/pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](../../frontend/package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](../../frontend/tsconfig.json)
[![uv](https://img.shields.io/badge/managed%20with-uv-DE5FE9)](https://docs.astral.sh/uv/)
[![Ruff](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/astral-sh/ruff/main/assets/badge/v2.json)](https://github.com/astral-sh/ruff)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](../../LICENSE)

[English](../../README.md) | [简体中文](README_CN.md) | [繁體中文](README_TW.md) | [日本語](README_JA.md) | **한국어** | [Bahasa Melayu](README_MY.md)

[미리보기](#미리보기) · [주요 기능](#주요-기능) · [아키텍처](#아키텍처) · [빠른 시작](#빠른-시작) · [로컬 개발](#로컬-개발) · [환경 설정](#환경-설정) · [문서](#문서)

<br />

<img src="../media/dashboard-showcase.gif" alt="라이트 및 다크 모드, 전기 대비 KPI 증감, 리포지토리별 분석, 일별 및 주별 활동 추세, 언어별 분포 및 커밋 크기·코드 변동 인사이트, GitLab 그룹, 기여자 아바타 스택이 포함된 코드 핫스팟, 12개월 활동 매트릭스가 포함된 개발자 프로필, 커밋 파일 제외 항목, 전역 제외 규칙을 보여주는 Developer Activity Dashboard 애니메이션 미리보기" width="100%" />

</div>

---

Developer Activity Dashboard는 GitLab 리포지토리에서 커밋 이력과 코드 변경 줄 수 통계를 수집해 로컬 SQLite 또는 PostgreSQL 데이터베이스에 저장하고, Git 작성자 이메일을 개발자 프로필에 매핑하여 인터랙티브 리포트 화면과 CSV 내보내기를 제공합니다.

## 미리보기

|                                                             대시보드 개요 (라이트 · 개발자별)                                                              |                                                    다크 모드 및 리포지토리 분포 (리포지토리별)                                                    |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------: |
| ![KPI 카드, Lines changed 누적 막대 차트, 사진 및 이니셜 아바타가 포함된 Developer contribution을 보여주는 대시보드 개요](../media/dashboard-overview.png) | ![다크 모드에서 세로 흐름 3열 Repository breakdown, 활성 개발자 아바타 스택, Lines changed 차트를 보여주는 대시보드](../media/dashboard-dark.png) |
|                                          *코드 변경량, 추가/삭제 줄 수, 개발자별 기여 순위를 나란히 확인합니다.*                                           |           ***By repository**로 전환(페이지별 자동 저장)하면 검색 가능한 3열 리포지토리 분포와 개발자별 누적 차트를 확인할 수 있습니다.*           |

|                                                  일별 · 주별 · 요일별 · 시간대별 추세                                                  |                                                   GitLab 그룹 및 프로젝트 비교                                                   |
| :--------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------------: |
|               ![로컬 시간대 기준 일별, 주별, 요일별, 시간대별 코드 활동 누적 차트](../media/activity-trends.png)                         | ![아바타 스택이 포함된 활성 제품 그룹 카드와 펼쳐진 프로젝트 비교 트리를 보여주는 Projects 페이지](../media/projects-groups.png) |
| *빈 날짜까지 채워진 타임라인은 14일 이상 조회 시 **Code activity (Weekly)** 차트를 추가하며, 2개월을 초과하면 자동으로 **Daily → Monthly** 보기로 전환됩니다.* |                      *중첩된 GitLab 그룹, 활성 리포지토리 수, 아바타 스택, 접이식 그룹 트리를 탐색합니다.*                       |

|                                                     언어별 분포, 커밋 크기 및 코드 변동(Churn)                                                      |                                                           코드 핫스팟 및 기여자 아바타 스택                                                           |
| :-------------------------------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![언어 및 파일 유형 분포와 XS–XL 커밋 크기 분포, 코드 변동 균형을 함께 보여주는 대시보드 인사이트](../media/insights-and-churn.png) | ![Top files, 언어 유형, 기여자 아바타 스택, 추가/삭제 줄 수를 보여주는 개별 프로젝트 Code hotspots 테이블](../media/project-hotspots.png) |
|   *제외되지 않은 파일 유형 비중과 함께 XS–XL 커밋 크기 분포, 평균/중앙값/P90 크기, 순증 줄 수, 선택형 **Outlier cap** 필터를 확인합니다.*    |       ***Top files**와 **Top folders**를 전환하고 줄 수·커밋 수 정렬, 경로 검색, 아바타 클릭으로 기여자 프로필 이동을 바로 수행합니다.*        |

|                                                     제품 그룹 분석 및 제외 규칙 계층                                                     |                                                         개별 프로젝트 분석                                                          |
| :--------------------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------: |
| ![Cloud Platform KPI, 그룹 제외 규칙 배지, 누적 차트를 보여주는 개별 제품 그룹 페이지](../media/project-group-detail.png)               | ![Core API KPI, 일별 및 주별 활동 차트, Developer contribution을 보여주는 개별 프로젝트 페이지](../media/project-detail.png)        |
|    *중첩 리포지토리를 **By developer / By repository** 뷰, 주별 추세, 그룹 수준 제외 규칙 재정의와 함께 집계해 확인합니다.*              |               *원하는 리포지토리로 드릴다운해 일별/월별, 주별, 요일별, 시간대별 추세와 기여자 순위를 확인합니다.*                 |

|                                                            개발자 개요                                                             |                                                         개별 개발자 프로필                                                          |
| :--------------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------: |
| ![사진 및 이니셜 아바타 요약 카드와 누적 Developer contributions 차트를 보여주는 개발자 개요 페이지](../media/developers-overview.png) | ![12개월 Activity matrix, 일별 활동 차트, 검색 및 페이지네이션이 적용된 Project distribution을 보여주는 개별 개발자 프로필](../media/developer-detail.png) |
|                       *커스텀 사진 아바타와 자동 이니셜 폴백으로 팀원별 개발 산출량을 비교합니다.*                                 | *12개월 **Activity matrix**(**Commits / Lines** 전환, 날짜 클릭으로 필터링), **Project distribution**, 활동 추세를 한눈에 살펴봅니다.* |

|                                                  커밋 탐색기 및 제외 파일 분석                                                   |                                                    동기화 상태 및 파일 제외 규칙                                                     |
| :------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------: |
| ![집계된 파일과 제외된 자동 생성 파일, SHA 복사, 브랜치 태그를 보여주는 커밋 상세 모달](../media/commits-modal.png)              | ![전역 File exclusion rules 확장 패널, GitLab 자동 생성 파일 제외 토글, 동기화 리포지토리 테이블을 보여주는 Sync 페이지](../media/sync-file-exclusions.png) |
|      *커밋별로 집계된 파일과 제외된 자동 생성 파일을 비교하고, SHA 복사, 브랜치 태그 확인, 수식 안전한 CSV 내보내기를 수행합니다.* |   *전역 glob 패턴을 설정하고, GitLab 자동 생성 파일 제외를 전환하며, 로컬 재계산 및 리포지토리 동기화 실행을 모니터링합니다.*       |

## 주요 기능

### 분석 및 인사이트
- **핵심 KPI, 전기 대비 증감 및 누적 트렌드** — Dashboard, 그룹, 프로젝트, 개발자 화면에서 변경 줄 수, 추가, 삭제, 커밋 수를 추적하며 KPI 카드와 기여 순위에 전기 대비 증감 배지(`vs prev Nd`, `New`)를 자동 표시합니다.
- **언어·파일 유형 및 코드 핫스팟 분석** — 제외되지 않은 파일의 언어·확장자 비중(`.py`, `.ts`, `.dart`, `Dockerfile`, `.sql` 등)을 확인하고 **Code hotspots**(**Top files** / **Top folders**, 줄 수·커밋 수 정렬, **Devs** 열의 기여자 아바타 스택)를 탐색합니다.
- **커밋 크기 및 코드 변동(Churn) 인사이트** — XS–XL 커밋 크기 분포, 평균/중앙값/P90 크기, 순증 줄 수, 추가·삭제 균형을 확인하고, 선택형 **Outlier cap**(커밋당 `500`–`5,000`줄 상한)을 모든 리포트와 내보내기에 일관 적용합니다.
- **유연한 관점 전환 및 인터랙티브 차트** — **By developer**와 **By repository** 뷰를 자유롭게 전환하고, 범례 항목을 클릭해 개별 시리즈를 표시/숨김 처리할 수 있습니다. 14일 이상 기간에서는 **Code activity (Weekly)**가 표시되며, 2개월 초과 기간은 **Daily → Monthly**로 자동 집계합니다.
- **작업 리듬 가시화** — **Commits / Lines** 전환 및 날짜 클릭 필터링을 지원하는 12개월 개발자 **Activity matrix**와 각 사용자의 브라우저 시간대에 맞춰 조정되는 **Weekday** 및 로컬 **Hour** 차트로 코딩 패턴을 파악합니다.
- **공유 가능한 URL 필터 및 CSV 내보내기** — 11개 달력 프리셋, 다중 선택 개발자·프로젝트 필터, URL 동기화 쿼리 파라미터 및 원클릭 **Share** 링크 복사를 지원하며, 수식 안전한 **Summary CSV**와 **Commit CSV**를 내보냅니다.

### GitLab 동기화 및 조직화
- **자동 그룹 계층 추적** — GitLab 그룹과 중첩 하위 그룹을 일괄 추적하고, 리포지토리가 이동해도 경로와 소속을 자동 갱신합니다.
- **견고한 백그라운드 워커** — 다중 브랜치 수집, 속도 제한 백오프, 온디맨드 백필, 민감 정보 자동 마스킹을 기본 제공합니다.
- **계층형 파일 제외 규칙** — 전역 → 그룹 → 프로젝트 계층 규칙(`inherit`, `extend`, `override`)으로 마이그레이션, 잠금 파일, OpenAPI 명세, 자동 생성 코드, 빌드 폴더를 제외하고 로컬에서 즉시 재계산합니다.
- **커밋 탐색기 및 CSV 내보내기** — 커밋 메타데이터(브랜치, 변경 통계, GitLab 바로가기)를 검색·확인하고 수식 안전한 CSV로 내보냅니다.
- **실시간 Sync & Activity 피드** — 상단 바에서 리포지토리 동기화 상태를 모니터링하고 최신 커밋으로 바로 이동합니다.

### 개발자 및 신원 관리
- **통합 개발자 프로필** — 여러 Git 이메일을 하나의 프로필로 병합하고 과거 커밋 이력까지 자동으로 재매핑합니다.
- **커스텀 아바타 및 접근성 팔레트** — GitLab 아바타 가져오기, 커스텀 사진 업로드(이니셜 자동 폴백), 색각 이상 친화적 16색 차트 팔레트를 지원합니다.
- **미매핑 작성자 빠른 정리** — 알 수 없는 Git 커미터를 한곳에 모아 몇 초 만에 인라인으로 개발자에게 배정합니다.

### 보안 및 배포
- **역할 기반 접근 제어 및 암호화** — `admin`·`viewer` 권한, Argon2id 비밀번호 해싱, HS256 JWT 인증, Fernet 암호화 GitLab 토큰을 제공합니다.
- **사용자·비밀번호 및 테마 관리** — UI 또는 CLI에서 **Last login** 추적과 함께 계정을 관리하며, 셀프 서비스 비밀번호 변경, 관리자 초기화 시 다음 로그인 강제 변경, 라이트 / 다크 / 시스템 테마를 지원합니다.
- **관리자 시스템 로그 및 CSV 내보내기** — **System -> System logs**에서 인증, 사용자 관리, 동기화 워커, 오류 이벤트를 검색·필터링하고 구조화된 JSON 상세 보기 및 CSV 내보내기를 수행합니다.
- **부담 없는 데이터베이스 선택** — SQLite(WAL 모드)로 즉시 시작하고, 하나의 코드베이스와 마이그레이션 이력으로 PostgreSQL까지 확장할 수 있습니다.

## 아키텍처

```mermaid
flowchart LR
    Browser["Browser"] --> Frontend["Frontend<br/>React + Vite / Nginx"]
    Frontend -- "/api/v1" --> API["Backend API<br/>FastAPI + Uvicorn"]
    API --> DB[("SQLite / PostgreSQL")]
    Worker["Sync Worker<br/>asyncio polling loop"] --> DB
    Worker -- "REST API v4" --> GitLab["GitLab"]
```

| 계층             | 기술 스택                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **프론트엔드**   | React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, Radix UI / shadcn/ui, Recharts, TanStack Query v5, React Router v7 (`pnpm`) |
| **백엔드 API**   | Python 3.14 (`>=3.13`), FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2 (async), Alembic, Scalar OpenAPI (`uv`)                    |
| **동기화 워커**  | 독립 `asyncio` 워커 (`app.worker_main`), `httpx`, GitLab REST API v4                                                           |
| **데이터베이스** | SQLite (`aiosqlite`, 기본값) 또는 PostgreSQL 17 (`asyncpg`)                                                                    |
| **보안**         | Argon2id (`pwdlib`), HS256 JWT (`pyjwt`), Fernet 토큰 암호화 (`cryptography`)                                                  |
| **배포**         | Docker Compose (`nginx:1.27-alpine` 리버스 프록시 + Python 3.14 slim 런타임)                                                   |

## 빠른 시작

**Docker Compose**로 전체 스택을 빠르게 실행할 수 있습니다.

### 사전 요구 사항

- Docker 및 Docker Compose

### 1. 환경 변수 설정

루트 템플릿을 복사하고 필요한 비밀 키를 생성합니다.

```sh
cp .env.example .env
```

`JWT_SECRET_KEY`와 `CREDENTIAL_ENCRYPTION_KEY`를 생성하고 `.env`에 `SEED_ADMIN_PASSWORD`를 설정합니다(Python 표준 라이브러리만 사용하거나 `docker compose run --rm --no-deps api python -c ...`로 컨테이너 내부에서 실행 가능).

```sh
python -c "import secrets; print(secrets.token_urlsafe(48))"
python -c "import base64, secrets; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"
```

> [!IMPORTANT]
> `CREDENTIAL_ENCRYPTION_KEY`는 반드시 백업하고 변경하지 마세요. 저장된 GitLab 개인 액세스 토큰을 암호화하는 키이므로 분실하거나 교체하면 기존 토큰을 복호화할 수 없게 됩니다. `APP_ENV=production`에서는 `JWT_SECRET_KEY`가 비어 있거나 플레이스홀더이거나 32자 미만이면 백엔드 시작이 거부되며, `CREDENTIAL_ENCRYPTION_KEY`가 비어 있으면 자격 증명 암호화/복호화가 거부됩니다.

### 2. 스택 빌드 및 실행

```sh
docker compose up -d --build
```

### 3. 초기 관리자 계정 시드

`.env`의 `SEED_ADMIN_*` 설정으로 관리자 계정을 생성합니다.

```sh
docker compose run --rm api python -m app.db.seed --admin-only
```

> [!TIP]
> `--admin-only`를 생략하면 GitLab 연결 전에 UI를 살펴볼 수 있도록 데모 개발자, 데모 프로젝트, 32일 기간의 평일 샘플 커밋도 함께 생성됩니다.

### 4. 애플리케이션 열기

- **대시보드**: <http://localhost:8080>
- **Scalar API 레퍼런스**: <http://localhost:8080/api/scalar>
- **Swagger UI**: <http://localhost:8080/api/docs>

| 서비스     | 역할                                                       | 호스트 포트              |
| ---------- | ---------------------------------------------------------- | ------------------------ |
| `frontend` | Nginx가 React 번들을 서빙하고 `/api` 요청을 `api`로 프록시 | `FRONTEND_PORT` (`8080`) |
| `api`      | `alembic upgrade head` 실행 후 FastAPI 서버 실행           | —                        |
| `worker`   | `api` 헬스 체크 통과 후 GitLab 동기화 워커 실행            | —                                |
| `postgres` | 선택적 PostgreSQL 17 서비스 (`--profile postgres`)         | —                                |

### 선택 사항: Docker에서 PostgreSQL 사용

기본적으로 `api`와 `worker`는 `backend_data` 볼륨의 SQLite 데이터베이스를 공유합니다. PostgreSQL을 사용하려면:

1. `.env`에서 PostgreSQL `DATABASE_URL`의 주석을 해제합니다.

   ```dotenv
   DATABASE_URL=postgresql+asyncpg://app_user:app_password@postgres:5432/developer_activity
   ```

2. `postgres` 프로필과 함께 스택을 실행합니다.

   ```sh
   docker compose --profile postgres up -d --build
   ```

## 로컬 개발

### 사전 요구 사항

- **Python 3.14** (`backend/.python-version` 참조, `pyproject.toml`은 `>=3.13` 지원) 및 [uv](https://docs.astral.sh/uv/)
- **Node.js 22+** (또는 20+) 및 [pnpm](https://pnpm.io/)

### 방법 A: 올인원 스크립트 (Windows PowerShell)

1. 최초 1회 백엔드 환경을 준비하고 샘플 데이터를 시드합니다.

   ```powershell
   Copy-Item backend\.env.example backend\.env
   cd backend
   uv sync
   uv run alembic upgrade head
   uv run python -m app.db.seed
   cd ..
   ```

2. 백엔드 API, GitLab 동기화 워커, Vite 개발 서버를 한 번에 실행합니다.

   ```powershell
   .\start_all.ps1
   ```

   주요 플래그: `-Install`(`uv sync` 및 `pnpm install` 실행), `-Migrate`(`alembic upgrade head` 실행), `-NoReload`, `-Open`, `-BackendHost`, `-BackendPort`, `-FrontendHost`, `-FrontendPort`. `Ctrl+C`를 누르면 세 프로세스 트리가 모두 깔끔하게 종료됩니다.

### 방법 B: 각 서비스 수동 실행

**백엔드 API 및 동기화 워커** (`backend/`에서 터미널 2개 사용):

```sh
cd backend
cp .env.example .env
uv sync
uv run alembic upgrade head
uv run python -m app.db.seed

# 터미널 1 — API 서버 (http://127.0.0.1:8000)
uv run uvicorn app.main:app --reload --reload-dir app --port 8000

# 터미널 2 — GitLab 동기화 워커
uv run python -m app.worker_main
```

**프론트엔드** (`frontend/`에서 세 번째 터미널 사용):

```sh
cd frontend
pnpm install
pnpm dev
```

<http://localhost:5173>을 엽니다. Vite 개발 서버는 `/api/*` 요청을 `http://127.0.0.1:8000`으로 프록시합니다.

> [!NOTE]
> `backend/.env.example`의 기본 개발용 시드 계정은 사용자 이름 `acmeadmin`(`admin@acme.com`), 비밀번호 `changeme123`입니다. `backend/`에서 `uv run python -m app.cli --help`를 실행해 계정을 추가하거나 비밀번호를 재설정할 수 있습니다.

## 환경 설정

- **Docker Compose**: 루트 [`.env.example`](../../.env.example) (`.env`로 복사)
- **로컬 백엔드**: [`backend/.env.example`](../../backend/.env.example) (`backend/.env`로 복사, 29개 백엔드 설정과 기본값 전체 포함)
- **프론트엔드**: [`frontend/.env.example`](../../frontend/.env.example) (`VITE_API_BASE_URL`, 기본값 `/api/v1`)

| 변수                         | 기본값                              | 설명                                                                       |
| ---------------------------- | ----------------------------------- | -------------------------------------------------------------------------- |
| `APP_ENV`                    | `development`                       | `development`, `test` 또는 `production` (Docker 기본값은 `production`)     |
| `DATABASE_URL`               | `sqlite+aiosqlite:///./data/app.db` | 비동기 SQLAlchemy URL (`sqlite+aiosqlite://` 또는 `postgresql+asyncpg://`) |
| `JWT_SECRET_KEY`             | *(개발용 플레이스홀더)*             | HS256 JWT 서명 키 — **운영 환경 필수** (32자 이상, 플레이스홀더 불가)      |
| `CREDENTIAL_ENCRYPTION_KEY`  | `""`                                | GitLab 토큰용 Fernet 암호화 키 — **운영 환경 필수**                        |
| `REPORTING_TIMEZONE`         | `Asia/Kuala_Lumpur`                 | 동기화 시 `report_date` 계산 및 `?tz=` 미지정 시 사용되는 기본 IANA 시간대 |
| `EXCLUDE_MERGE_COMMITS`      | `true`                              | `parent_count > 1`인 병합 커밋을 리포트에서 제외                           |
| `UNKNOWN_AUTHOR_POLICY`      | `exclude`                           | 매핑되지 않은 개발자 커밋 처리 정책 (`exclude` 또는 `include_unknown`)     |
| `MAX_REPORT_DAYS`            | `366`                               | 리포트 조회 시 허용되는 최대 일수                                          |
| `SYNC_INTERVAL_SECONDS`      | `900`                               | 활성 프로젝트별 정기 동기화 간격(초)                                       |
| `SYNC_INITIAL_BACKFILL_DAYS` | `90`                                | 프로젝트 최초 동기화 시 초기 소급 조회 일수                                |
| `GITLAB_SYNC_ALL_REFS`       | `true`                              | 기본 브랜치뿐 아니라 모든 브랜치의 커밋 동기화                             |
| `GITLAB_COLLECT_BRANCH_REFS` | `true`                              | 각 커밋이 속한 브랜치 이름 수집 및 저장                                          |
| `ENABLE_API_DOCS`            | `true`                              | Swagger UI(`/api/docs`), Scalar(`/api/scalar`), OpenAPI 스키마(`/api/openapi.json`) 활성화 |
| `VITE_API_BASE_URL`          | `/api/v1`                           | 프론트엔드 API 기본 경로 (Docker 빌드 인자 / Vite 환경 변수)                     |

## 테스트 및 코드 품질

### 백엔드 (`backend/`)

```sh
cd backend
uv run pytest
uv run ruff check .
uv run ruff format --check .
uv run mypy app
```

SQLite와 함께 PostgreSQL에서도 백엔드 테스트를 실행하려면 `uv run pytest` 전에 전용 테스트 데이터베이스 URL(`postgresql+asyncpg://...`)을 `TEST_POSTGRES_URL`에 설정하세요.

### 프론트엔드 (`frontend/`)

```sh
cd frontend
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## 프로젝트 구조

```text
developer-activity-dashboard/
├── backend/                  # FastAPI API, 도메인 서비스, Alembic 마이그레이션, 동기화 워커
│   ├── alembic/              # 데이터베이스 마이그레이션 이력
│   ├── app/
│   │   ├── api/v1/           # 버전별 REST 엔드포인트 (/api/v1)
│   │   ├── core/             # 설정, JWT 인증, Fernet 암호화, 마스킹 로깅
│   │   ├── db/               # 비동기 엔진/세션, ORM 레지스트리, 시드 스크립트
│   │   ├── domains/          # analytics, auth, commits, developers, integrations, logs, projects, sync
│   │   ├── cli.py            # 사용자 관리용 관리자 CLI
│   │   ├── main.py           # FastAPI 앱 진입점
│   │   └── worker_main.py    # 독립 GitLab 동기화 워커 루프
│   ├── docs/                 # 백엔드 아키텍처, 스키마, 엔드포인트 문서 및 HTML 핸드북
│   └── tests/                # Pytest 비동기 통합 및 마이그레이션 테스트
├── frontend/                 # React + TypeScript + Vite SPA
│   ├── src/
│   │   ├── components/       # 차트, 필터, 레이아웃, 프로젝트, 리포트, Radix/shadcn UI
│   │   ├── context/          # 인증, 전역 필터, 테마 컨텍스트
│   │   ├── hooks/            # TanStack Query 및 UI 설정 저장 훅
│   │   ├── pages/            # Dashboard, Projects, Project Groups, Developers, Commits, Integrations, Sync, Users, System Logs
│   │   ├── types/            # 공유 TypeScript API 요청/응답 타입
│   │   └── lib/              # API 클라이언트, 날짜 프리셋, 그룹/기여자 헬퍼, 포맷팅 유틸리티
│   ├── docs/                 # 프론트엔드 아키텍처 문서
│   └── tests/                # Vitest + Testing Library 테스트 스위트
├── docs/
│   ├── media/                # 데스크톱 미리보기 PNG, 쇼케이스 GIF, 샘플 아바타 및 생성 스크립트
│   └── readme/               # 다국어 README (README_CN.md, README_TW.md, README_JA.md, README_KO.md, README_MY.md)
├── docker-compose.yml        # 풀스택 컨테이너 오케스트레이션
├── start_all.ps1             # Windows 올인원 로컬 개발 런처
└── .env.example              # Docker Compose 환경 변수 템플릿
```

## 문서

- **하위 프로젝트 가이드**: [`backend/README.md`](../../backend/README.md) · [`frontend/README.md`](../../frontend/README.md)
- **백엔드 내부 문서**: [`how-backend-works.md`](../../backend/docs/how-backend-works.md) · [`how-sync-worker-works.md`](../../backend/docs/how-sync-worker-works.md) · [`database.md`](../../backend/docs/database.md) · [`endpoints.md`](../../backend/docs/endpoints.md)
- **시각적 HTML 핸드북**: [`backend/docs/show-me-html/`](../../backend/docs/show-me-html/) (백엔드 아키텍처, 동기화 워커, DB 스키마, API 엔드포인트) · [`frontend/docs/show-me-html/how-frontend-works.html`](../../frontend/docs/show-me-html/how-frontend-works.html) (프론트엔드 아키텍처)
- **프론트엔드 내부 문서**: [`how-frontend-works.md`](../../frontend/docs/how-frontend-works.md)
- **인터랙티브 API 문서**: 프록시 경로 `/api/scalar`(Scalar) 및 `/api/docs`(Swagger UI), 또는 API 서버의 `/scalar` 및 `/docs`
