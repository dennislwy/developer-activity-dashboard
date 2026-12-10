<div align="center">

# Developer Activity Dashboard

**Papan pemuka analitik komit GitLab dengan bahagian belakang FastAPI tak segerak, pekerja penyegerakan kendiri, dan antara muka React + TypeScript.**

[![Python 3.13+](https://img.shields.io/badge/python-3.13%2B-3776AB?logo=python&logoColor=white)](../../backend/pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](../../frontend/package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](../../frontend/tsconfig.json)
[![uv](https://img.shields.io/badge/managed%20with-uv-DE5FE9)](https://docs.astral.sh/uv/)
[![Ruff](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/astral-sh/ruff/main/assets/badge/v2.json)](https://github.com/astral-sh/ruff)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](../../LICENSE)

[English](../../README.md) | [简体中文](README_CN.md) | [繁體中文](README_TW.md) | [日本語](README_JA.md) | [한국어](README_KO.md) | **Bahasa Melayu**

[Pratonton](#pratonton) · [Ciri Utama](#ciri-utama) · [Seni Bina](#seni-bina) · [Mula Pantas](#mula-pantas) · [Pembangunan Tempatan](#pembangunan-tempatan) · [Konfigurasi](#konfigurasi) · [Dokumentasi](#dokumentasi)

<br />

<img src="../media/dashboard-showcase.gif" alt="Pratonton animasi Developer Activity Dashboard yang memaparkan mod cerah dan gelap, pecahan repositori, trend aktiviti, kumpulan GitLab, profil pembangun, dan modal butiran komit" width="100%" />

</div>

---

Developer Activity Dashboard menyedut sejarah komit dan statistik perubahan baris kod daripada repositori GitLab ke dalam pangkalan data SQLite atau PostgreSQL tempatan, memetakan e-mel pengarang Git kepada profil pembangun, serta menyediakan paparan laporan interaktif dan eksport CSV.

## Pratonton

|                                                               Papan Pemuka Eksekutif (Cerah · Mengikut Pembangun)                                                               |                                                                    Mod Gelap & Pecahan Repositori (Mengikut Repositori)                                                                    |
| :-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Paparan papan pemuka dengan kad KPI, carta bar bertindih Lines changed, dan senarai Developer contribution dengan avatar foto serta inisial](../media/dashboard-overview.png) | ![Papan pemuka dalam mod gelap memaparkan pecahan Repository breakdown 3 lajur aliran menegak dengan tindanan avatar pembangun aktif dan carta Lines changed](../media/dashboard-dark.png) |
|                                *Pantau jumlah perubahan kod, penambahan/pemadaman baris, dan kedudukan sumbangan pembangun secara bersebelahan.*                                |                 *Tukar kepada **By repository** (disimpan bagi setiap halaman) untuk pecahan repositori 3 lajur yang boleh dicari dan carta bertindih mengikut pembangun.*                 |

|                                                       Trend Harian, Hari Minggu & Jam                                                        |                                                            Kumpulan GitLab & Perbandingan Projek                                                             |
| :------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------: |
|            ![Carta bertindih aktiviti kod Harian, Hari Minggu, dan Jam mengikut zon waktu tempatan](../media/activity-trends.png)            | ![Halaman Projek memaparkan kad kumpulan produk aktif dengan tindanan avatar dan pepohon Project comparison yang dikembangkan](../media/projects-groups.png) |
| *Garis masa berisikan sifar bertukar secara automatik daripada **Harian (Daily)** kepada **Bulanan (Monthly)** bagi julat melebihi 2 bulan.* |                      *Terokai kumpulan GitLab bersarang, bilangan repositori aktif, tindanan avatar, dan pepohon kumpulan boleh lipat.*                      |

|                                                    Analitik Projek Individu                                                     |                                                                Ringkasan Pembangun                                                                |
| :-----------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Halaman projek individu memaparkan KPI Core API, carta aktiviti harian, dan sumbangan pembangun](../media/project-detail.png) | ![Halaman ringkasan pembangun dengan kad avatar foto dan inisial serta carta bertindih Developer contributions](../media/developers-overview.png) |
|        *Teliti mana-mana repositori untuk trend harian/bulanan, hari minggu, dan jam serta senarai penyumbang teratas.*         |                       *Bandingkan hasil kerja kejuruteraan menggunakan avatar foto tersuai dan paparan inisial automatik.*                        |

|                                                                Profil Pembangun Individu                                                                 |                                                            Peneroka Komit & Modal Butiran                                                            |
| :------------------------------------------------------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Profil pembangun individu dengan carta aktiviti harian dan kad Project distribution yang boleh dicari serta berhalaman](../media/developer-detail.png) | ![Peneroka komit bersama modal butiran komit yang memaparkan kiraan baris, salin SHA, tag cabang, dan pautan boleh klik](../media/commits-modal.png) |
|                        *Semak hasil kerja setiap jurutera, **Project distribution** yang boleh dicari, dan corak waktu bekerja.*                         |                 *Cari, susun, dan periksa metadata komit lengkap, tag cabang, serta eksport CSV selamat daripada suntikan formula.*                  |

## Ciri Utama

- **Analitik aktiviti**: Kad ringkasan KPI (jumlah baris berubah, ditambah, dipadam, komit), carta bertindih **Lines changed** dengan legenda boleh lipat, togol tindanan **By developer / By repository** yang diingati pada halaman Dashboard dan Kumpulan Projek, garis masa **Daily** berisikan sifar yang bertukar automatik ke **Monthly** bagi julat melebihi 2 bulan, carta **Weekday** dan **Hour** zon waktu tempatan pada paparan Dashboard, Kumpulan Projek, Projek, dan Pembangun, serta pecahan sumbangan bertaraf dengan carian, penomboran halaman, dan tindanan avatar pembangun aktif.
- **Hierarki kumpulan & subkumpulan GitLab**: Kesan dan jejak kumpulan serta subkumpulan bersarang GitLab secara pukal (dengan pilihan mengecualikan repositori yang diarkib atau dijadualkan untuk dipadam), layari kad kumpulan produk dan halaman butiran kumpulan khusus (dengan kesetaraan carta Dashboard serta jadual repositori ahli yang boleh dicari dan disusun), serta kemas kini laluan projek dan kumpulan secara automatik apabila repositori dipindahkan merentasi ruang nama.
- **Penapis global kekal & zon waktu pelayar**: Pemilih julat tarikh kalendar bermula hari Isnin (11 pratetap termasuk `Last 7 days`, `Last 30 days`, `This week`, `This month`, `This year`, `Last year`), penapis berbilang pilihan Pembangun dan Projek mengikut ruang nama, serta pengesanan automatik zon waktu pelayar (`?tz=<IANA>`) dengan sandaran `REPORTING_TIMEZONE` pelayan.
- **Peneroka komit, pemberitahuan & eksport CSV**: Log komit sisi pelayan yang boleh dicari, disusun, dan berhalaman, pop-up **Sync & Activity** pada bar atas untuk komit terkini dan status kesihatan penyegerakan masa nyata, modal butiran komit interaktif (pautan projek dan pembangun boleh klik, pemetaan pengarang sebaris untuk pentadbir, salin SHA, tag cabang, kiraan induk, pautan terus GitLab), dan eksport CSV set data penuh selamat formula.
- **Pekerja penyegerakan GitLab kendiri**: Peninjauan berjadual dan tugas penyegerakan manual/isi semula melalui GitLab REST API v4, pengambilan berbilang cabang, sandaran statistik komit, penyelarasan metadata kumpulan/projek secara automatik, pengehadan kadar mengikut hos dengan cubaan semula berundur, dan penyembunyian rahsia automatik dalam log serta rekod ralat.
- **Pengurusan pembangun, avatar & pemetaan identiti**: Antara muka dan API pentadbir untuk mencipta, menyunting, menyahaktifkan, dan memadam pembangun, memilih daripada 16 warna carta mesra rabun warna (Okabe-Ito & Paul Tol), memuat naik atau membuang imej avatar tersuai (saiz ideal `192 × 192` px, maksimum `200 KB`, sandaran inisial automatik) atau mengimport avatar terus daripada GitLab, memetakan berbilang e-mel Git dengan pemetaan semula komit terdahulu, serta panel pengelasan pengarang Git belum dipetakan.
- **Pentadbiran & keselamatan**: Kawalan akses berasaskan peranan (`admin` dan `viewer`) menggunakan pencincangan kata laluan Argon2id dan pengesahan HS256 JWT, token akses GitLab tulis-sahaja yang disulitkan dengan Fernet, antara muka pengurusan pengguna dengan penjejakan **Last login** serta CLI, dan sokongan tema cerah / gelap / sistem.
- **Kemudahalihan dwi-pangkalan data**: Berjalan pada SQLite (`aiosqlite`, mod WAL) secara lalai atau PostgreSQL (`asyncpg`) menggunakan satu kod asas SQLAlchemy tak segerak dan satu sejarah migrasi Alembic.

## Seni Bina

```mermaid
flowchart LR
    Browser["Browser"] --> Frontend["Frontend<br/>React + Vite / Nginx"]
    Frontend -- "/api/v1" --> API["Backend API<br/>FastAPI + Uvicorn"]
    API --> DB[("SQLite / PostgreSQL")]
    Worker["Sync Worker<br/>asyncio polling loop"] --> DB
    Worker -- "REST API v4" --> GitLab["GitLab"]
```

| Lapisan                   | Teknologi                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Bahagian Hadapan**      | React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, Radix UI / shadcn/ui, Recharts, TanStack Query v5, React Router v7 (`pnpm`) |
| **API Bahagian Belakang** | Python 3.14 (`>=3.13`), FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2 (async), Alembic, Scalar OpenAPI (`uv`)                    |
| **Pekerja Penyegerakan**  | Pekerja `asyncio` kendiri (`app.worker_main`), `httpx`, GitLab REST API v4                                                     |
| **Pangkalan Data**        | SQLite (`aiosqlite`, lalai) atau PostgreSQL 17 (`asyncpg`)                                                                     |
| **Keselamatan**           | Argon2id (`pwdlib`), HS256 JWT (`pyjwt`), penyulitan token Fernet (`cryptography`)                                             |
| **Penerapan**             | Docker Compose (proksi terbalik `nginx:1.27-alpine` + masa jalan slim Python 3.14)                                             |

## Mula Pantas

Lancarkan keseluruhan tindanan perkhidmatan dengan **Docker Compose**:

### Prasyarat

- Docker dan Docker Compose

### 1. Konfigurasikan pemboleh ubah persekitaran

Salin templat akar dan jana kunci rahsia yang diperlukan:

```sh
cp .env.example .env
```

Jana kunci untuk `JWT_SECRET_KEY` dan `CREDENTIAL_ENCRYPTION_KEY`, kemudian tetapkan `SEED_ADMIN_PASSWORD` dalam `.env` (menggunakan pustaka piawai Python sahaja, atau jalankan dalam Docker dengan `docker compose run --rm --no-deps api python -c ...`):

```sh
python -c "import secrets; print(secrets.token_urlsafe(48))"
python -c "import base64, secrets; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"
```

> [!IMPORTANT]
> Simpan salinan sandaran `CREDENTIAL_ENCRYPTION_KEY` dan jangan ubah nilainya. Kunci ini menyulitkan token akses peribadi GitLab yang disimpan; menukar atau kehilangannya akan menyebabkan token sedia ada tidak dapat dinyahsulit. Dalam `APP_ENV=production`, bahagian belakang enggan bermula jika `JWT_SECRET_KEY` kosong, masih menggunakan pemegang tempat lalai, atau kurang daripada 32 aksara, dan enggan menyulit/menyahsulit kelayakan jika `CREDENTIAL_ENCRYPTION_KEY` kosong.

### 2. Bina dan mulakan tindanan

```sh
docker compose up -d --build
```

### 3. Jana akaun pentadbir permulaan

Cipta akaun pentadbir daripada tetapan `SEED_ADMIN_*` dalam `.env`:

```sh
docker compose run --rm api python -m app.db.seed --admin-only
```

> [!TIP]
> Gugurkan `--admin-only` untuk turut memuatkan pembangun demo, projek demo, dan tetingkap 32 hari komit sampel hari bekerja bagi mencuba antara muka sebelum menyambung ke GitLab.

### 4. Buka aplikasi

- **Papan Pemuka**: <http://localhost:8080>
- **Rujukan API Scalar** (hos sahaja): <http://localhost:8000/scalar>
- **Swagger UI** (hos sahaja): <http://localhost:8000/docs>

| Perkhidmatan | Tujuan                                                                        | Port Hos                         |
| ------------ | ----------------------------------------------------------------------------- | -------------------------------- |
| `frontend`   | Nginx menyajikan himpunan React dan memproksikan `/api` ke `api`              | `FRONTEND_PORT` (`8080`)         |
| `api`        | Menjalankan `alembic upgrade head`, kemudian melayan FastAPI                  | `127.0.0.1:${API_PORT}` (`8000`) |
| `worker`     | Menjalankan pekerja penyegerakan GitLab selepas `api` lulus semakan kesihatan | —                                |
| `postgres`   | Perkhidmatan PostgreSQL 17 pilihan (`--profile postgres`)                     | —                                |

### Pilihan: Gunakan PostgreSQL dalam Docker

Secara lalai, `api` dan `worker` berkongsi pangkalan data SQLite dalam volum `backend_data`. Untuk menggunakan PostgreSQL:

1. Dalam `.env`, buang tanda komen pada `DATABASE_URL` PostgreSQL:

   ```dotenv
   DATABASE_URL=postgresql+asyncpg://app_user:app_password@postgres:5432/developer_activity
   ```

2. Mulakan tindanan dengan profil `postgres`:

   ```sh
   docker compose --profile postgres up -d --build
   ```

## Pembangunan Tempatan

### Prasyarat

- **Python 3.14** (rujuk `backend/.python-version`; `pyproject.toml` menyokong `>=3.13`) dan [uv](https://docs.astral.sh/uv/)
- **Node.js 22+** (atau 20+) dan [pnpm](https://pnpm.io/)

### Pilihan A: Skrip serba lengkap (Windows PowerShell)

1. Sediakan persekitaran bahagian belakang dan data demo sekali sahaja:

   ```powershell
   Copy-Item backend\.env.example backend\.env
   cd backend
   uv sync
   uv run alembic upgrade head
   uv run python -m app.db.seed
   cd ..
   ```

2. Mulakan API bahagian belakang, pekerja penyegerakan GitLab, dan pelayan pembangunan Vite serentak:

   ```powershell
   .\start_all.ps1
   ```

   Bendera berguna: `-Install` (jalankan `uv sync` dan `pnpm install`), `-Migrate` (jalankan `alembic upgrade head`), `-NoReload`, `-Open`, `-BackendHost`, `-BackendPort`, `-FrontendHost`, `-FrontendPort`. Tekan `Ctrl+C` untuk menghentikan ketiga-tiga pepohon proses dengan bersih.

### Pilihan B: Jalankan setiap perkhidmatan secara manual

**API Bahagian Belakang & Pekerja Penyegerakan** (dua terminal, daripada `backend/`):

```sh
cd backend
cp .env.example .env
uv sync
uv run alembic upgrade head
uv run python -m app.db.seed

# Terminal 1 — Pelayan API (http://127.0.0.1:8000)
uv run uvicorn app.main:app --reload --reload-dir app --port 8000

# Terminal 2 — Pekerja penyegerakan GitLab
uv run python -m app.worker_main
```

**Bahagian Hadapan** (terminal ketiga, daripada `frontend/`):

```sh
cd frontend
pnpm install
pnpm dev
```

Buka <http://localhost:5173>. Pelayan pembangunan Vite memproksikan semua permintaan `/api/*` ke `http://127.0.0.1:8000`.

> [!NOTE]
> Kelayakan pembangunan lalai daripada `backend/.env.example` ialah nama pengguna `acmeadmin` (`admin@acme.com`) dan kata laluan `changeme123`. Urus akaun tambahan atau tetapkan semula kata laluan pada bila-bila masa dengan `uv run python -m app.cli --help` dalam `backend/`.

## Konfigurasi

- **Docker Compose**: [`.env.example`](../../.env.example) di akar (salin ke `.env`).
- **Bahagian belakang tempatan**: [`backend/.env.example`](../../backend/.env.example) (salin ke `backend/.env`), menyenaraikan kesemua 29 tetapan bahagian belakang dan nilai lalainya.
- **Bahagian hadapan**: [`frontend/.env.example`](../../frontend/.env.example) (`VITE_API_BASE_URL`, lalai `/api/v1`).

| Pemboleh Ubah                | Lalai                               | Penerangan                                                                                               |
| ---------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `APP_ENV`                    | `development`                       | `development`, `test`, atau `production` (lalai Docker ialah `production`)                               |
| `DATABASE_URL`               | `sqlite+aiosqlite:///./data/app.db` | URL SQLAlchemy tak segerak (`sqlite+aiosqlite://` atau `postgresql+asyncpg://`)                          |
| `JWT_SECRET_KEY`             | *(pemegang tempat dev)*             | Kunci rahsia tandatangan HS256 JWT — **wajib dalam pengeluaran** (`>= 32` aksara, bukan pemegang tempat) |
| `CREDENTIAL_ENCRYPTION_KEY`  | `""`                                | Kunci Fernet untuk token GitLab — **wajib dalam pengeluaran**                                            |
| `REPORTING_TIMEZONE`         | `Asia/Kuala_Lumpur`                 | Zon waktu IANA lalai untuk penyegerakan `report_date` dan sandaran apabila tiada `?tz=` diberikan        |
| `EXCLUDE_MERGE_COMMITS`      | `true`                              | Kecualikan komit dengan `parent_count > 1` daripada laporan                                              |
| `UNKNOWN_AUTHOR_POLICY`      | `exclude`                           | `exclude` atau `include_unknown` bagi komit tanpa pembangun yang dipetakan                               |
| `MAX_REPORT_DAYS`            | `366`                               | Panjang maksimum tetingkap laporan yang dibenarkan dalam hari                                            |
| `SYNC_INTERVAL_SECONDS`      | `900`                               | Selang masa antara larian penyegerakan berjadual bagi setiap projek aktif                                |
| `SYNC_INITIAL_BACKFILL_DAYS` | `90`                                | Tetingkap semakan awal pada penyegerakan pertama sesuatu projek                                          |
| `GITLAB_SYNC_ALL_REFS`       | `true`                              | Segerakkan komit merentasi semua cabang repositori, bukan cabang lalai sahaja                            |
| `GITLAB_COLLECT_BRANCH_REFS` | `true`                              | Ambil dan rekod nama cabang bagi setiap komit                                                            |
| `VITE_API_BASE_URL`          | `/api/v1`                           | Laluan asas API bahagian hadapan (hujah binaan Docker / pemboleh ubah Vite)                              |

## Pengujian & Kualiti Kod

### Bahagian Belakang (`backend/`)

```sh
cd backend
uv run pytest
uv run ruff check .
uv run ruff format --check .
uv run mypy app
```

Untuk menjalankan suite ujian bahagian belakang terhadap PostgreSQL selain SQLite, tetapkan `TEST_POSTGRES_URL` kepada pangkalan data ujian berasingan (`postgresql+asyncpg://...`) sebelum menjalankan `uv run pytest`.

### Bahagian Hadapan (`frontend/`)

```sh
cd frontend
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## Struktur Projek

```text
developer-activity-dashboard/
├── backend/                  # API FastAPI, perkhidmatan domain, migrasi Alembic, pekerja penyegerakan
│   ├── alembic/              # Sejarah migrasi pangkalan data
│   ├── app/
│   │   ├── api/v1/           # Titik hujung REST berversi (/api/v1)
│   │   ├── core/             # Konfigurasi, pengesahan JWT, penyulitan Fernet, log penyembunyian rahsia
│   │   ├── db/               # Enjin/sesi tak segerak, pendaftaran ORM, skrip data benih
│   │   ├── domains/          # analytics, auth, commits, developers, integrations, projects, sync
│   │   ├── cli.py            # CLI pentadbir untuk pengurusan pengguna
│   │   ├── main.py           # Titik masuk aplikasi FastAPI
│   │   └── worker_main.py    # Gelung pekerja penyegerakan GitLab kendiri
│   ├── docs/                 # Dokumentasi seni bina, skema, titik hujung & buku panduan HTML
│   └── tests/                # Suite ujian integrasi & migrasi tak segerak Pytest
├── frontend/                 # SPA React + TypeScript + Vite
│   ├── src/
│   │   ├── components/       # Carta, penapis, susun atur, dialog projek, laporan, primitif Radix/shadcn UI
│   │   ├── context/          # Konteks pengesahan, penapis global, dan tema
│   │   ├── hooks/            # Hook TanStack Query dan pilihan UI kekal
│   │   ├── pages/            # Dashboard, Projects, Project Groups, Developers, Commits, Integrations, Sync, Users
│   │   ├── types/            # Kontrak jenis permintaan & respons API TypeScript berkongsi
│   │   └── lib/              # Klien API, pratetap tarikh, pembantu kumpulan/penyumbang, utiliti pemformatan
│   ├── docs/                 # Dokumentasi seni bina bahagian hadapan
│   └── tests/                # Suite ujian Vitest + Testing Library
├── docs/
│   ├── media/                # PNG pratonton desktop, GIF pameran, avatar sampel, dan skrip penjana
│   └── readme/               # README berbilang bahasa (README_CN.md, README_TW.md, README_JA.md, README_KO.md, README_MY.md)
├── docker-compose.yml        # Orkestrasi kontena tindanan penuh
├── start_all.ps1             # Pelancar pembangunan tempatan serba lengkap Windows
└── .env.example              # Templat pemboleh ubah persekitaran Docker Compose
```

## Dokumentasi

- **Panduan subprojek**: [`backend/README.md`](../../backend/README.md) · [`frontend/README.md`](../../frontend/README.md)
- **Dalaman bahagian belakang**: [`how-backend-works.md`](../../backend/docs/how-backend-works.md) · [`how-sync-worker-works.md`](../../backend/docs/how-sync-worker-works.md) · [`database.md`](../../backend/docs/database.md) · [`endpoints.md`](../../backend/docs/endpoints.md)
- **Buku panduan HTML visual**: [`backend/docs/show-me-html/`](../../backend/docs/show-me-html/) (seni bina bahagian belakang, pekerja penyegerakan, skema pangkalan data, titik hujung API) · [`frontend/docs/show-me-html/how-frontend-works.html`](../../frontend/docs/show-me-html/how-frontend-works.html) (seni bina bahagian hadapan)
- **Dalaman bahagian hadapan**: [`how-frontend-works.md`](../../frontend/docs/how-frontend-works.md)
- **Dokumentasi API interaktif** (apabila API berjalan): `/scalar` (Scalar) dan `/docs` (Swagger UI)
