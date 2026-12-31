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

[Pratonton](#pratonton) · [Ciri Utama](#ciri-utama) · [Seni Bina](#seni-bina) · [Mula Pantas](#mula-pantas-docker-compose) · [Pembangunan Tempatan](#pembangunan-tempatan) · [Konfigurasi](#konfigurasi) · [Dokumentasi](#dokumentasi)

[English](../../README.md) | [简体中文](README_CN.md) | [繁體中文](README_TW.md) | [日本語](README_JA.md) | [한국어](README_KO.md) | **Bahasa Melayu**

<br />

<img src="../media/dashboard-showcase.gif" alt="Pratonton animasi Developer Activity Dashboard yang memaparkan mod cerah dan gelap, delta KPI tempoh-ke-tempoh, pecahan repositori, trend aktiviti harian dan mingguan, pecahan bahasa, wawasan saiz komit dan perubahan kod, kumpulan GitLab, titik panas kod dengan tindanan avatar penyumbang, profil pembangun dengan matriks aktiviti 12 bulan, pengecualian fail komit, dan peraturan pengecualian global" width="100%" />

</div>

---

Developer Activity Dashboard menyedut sejarah komit dan statistik perubahan baris kod daripada repositori GitLab ke dalam pangkalan data SQLite atau PostgreSQL tempatan, memetakan e-mel pengarang Git kepada profil pembangun, serta menyediakan paparan laporan interaktif dan eksport CSV.

## Pratonton

|                                                               Papan Pemuka Eksekutif (Cerah · Mengikut Pembangun)                                                               |                                                                    Mod Gelap & Pecahan Repositori (Mengikut Repositori)                                                                    |
| :-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Paparan papan pemuka dengan kad KPI, carta bar bertindih Lines changed, dan senarai Developer contribution dengan avatar foto serta inisial](../media/dashboard-overview.png) | ![Papan pemuka dalam mod gelap memaparkan pecahan Repository breakdown 3 lajur aliran menegak dengan tindanan avatar pembangun aktif dan carta Lines changed](../media/dashboard-dark.png) |
|                                *Pantau jumlah perubahan kod, penambahan/pemadaman baris, dan kedudukan sumbangan pembangun secara bersebelahan.*                                |                 *Tukar kepada **By repository** (disimpan bagi setiap halaman) untuk pecahan repositori 3 lajur yang boleh dicari dan carta bertindih mengikut pembangun.*                 |

|                                                        Trend Harian, Mingguan, Hari Minggu & Jam                                                         |                                                            Kumpulan GitLab & Perbandingan Projek                                                             |
| :--------------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------: |
|               ![Carta bertindih aktiviti kod Harian, Mingguan, Hari Minggu, dan Jam mengikut zon waktu tempatan](../media/activity-trends.png)               | ![Halaman Projek memaparkan kad kumpulan produk aktif dengan tindanan avatar dan pepohon Project comparison yang dikembangkan](../media/projects-groups.png) |
| *Garis masa berisikan sifar menambah **Code activity (Weekly)** bagi julat 14+ hari dan bertukar secara automatik **Daily → Monthly** melebihi 2 bulan.* |                      *Terokai kumpulan GitLab bersarang, bilangan repositori aktif, tindanan avatar, dan pepohon kumpulan boleh lipat.*                      |

|                                                          Pecahan Bahasa, Saiz Komit & Perubahan Kod                                                          |                                                                Titik Panas Kod & Tindanan Avatar Penyumbang                                                                |
| :----------------------------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Wawasan papan pemuka memaparkan pecahan bahasa dan jenis fail bersama taburan saiz komit XS–XL serta imbangan perubahan kod](../media/insights-and-churn.png) | ![Jadual Code hotspots projek individu memaparkan Top files, jenis bahasa, tindanan avatar penyumbang, dan baris ditambah atau dipadam](../media/project-hotspots.png) |
|    *Teliti bahagian jenis fail tidak dikecualikan bersama taburan saiz komit XS–XL, saiz purata/median/P90, baris bersih, dan penapis **Outlier cap**.*    |          *Tukar antara **Top files** dan **Top folders**, susun mengikut baris atau komit, tapis laluan sebaris, dan terus buka profil mana-mana penyumbang.*          |

|                                                     Analitik Kumpulan Produk & Lata Pengecualian                                                      |                                                          Analitik Projek Individu                                                           |
| :---------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------: |
| ![Halaman kumpulan produk individu memaparkan KPI Cloud Platform, lencana peraturan pengecualian kumpulan, dan carta bertindih](../media/project-group-detail.png) | ![Halaman projek individu memaparkan KPI Core API, carta aktiviti Harian dan Mingguan, dan sumbangan pembangun](../media/project-detail.png) |
|     *Gulung ke atas repositori bersarang dengan paparan **By developer / By repository**, trend mingguan, dan penggantian pengecualian peringkat kumpulan.*     |         *Teliti mana-mana repositori untuk trend harian/bulanan, mingguan, hari minggu, dan jam serta senarai penyumbang teratas.*          |

|                                                          Ringkasan Pembangun                                                          |                                                                     Profil Pembangun Individu                                                                      |
| :-----------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Halaman ringkasan pembangun dengan kad avatar foto dan inisial serta carta bertindih Developer contributions](../media/developers-overview.png) | ![Profil pembangun individu dengan Activity matrix 12 bulan, carta aktiviti Harian, dan Project distribution yang boleh dicari dan berhalaman](../media/developer-detail.png) |
|                   *Bandingkan hasil kerja kejuruteraan menggunakan avatar foto tersuai dan paparan inisial automatik.*                   |           *Teliti **Activity matrix** 12 bulan (togol **Commits / Lines**, klik mana-mana hari untuk menapis), **Project distribution**, dan trend.*           |

|                                                  Peneroka Komit & Pecahan Fail Dikecualikan                                                   |                                                        Kesihatan Penyegerakan & Peraturan Pengecualian Fail                                                        |
| :-------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| ![Peneroka komit bersama modal butiran komit yang memaparkan fail terjana yang dikira dan dikecualikan, salinan SHA, dan tag cabang](../media/commits-modal.png) | ![Halaman Sync dengan bahagian File exclusion rules global dikembangkan, togol fail terjana GitLab, dan jadual repositori disegerakkan](../media/sync-file-exclusions.png) |
|        *Periksa fail terjana yang dikira berbanding dikecualikan bagi setiap komit, salin SHA, lihat tag cabang, dan eksport CSV selamat formula.*         |     *Konfigurasikan corak glob global, togol pengecualian fail terjana GitLab, kira semula secara setempat, dan pantau larian penyegerakan repositori.*      |

## Ciri Utama

### Analitik & Wawasan
- **KPI eksekutif, delta tempoh & trend bertindih** — Pantau jumlah baris berubah, ditambah, dipadam, dan komit merentasi paparan Dashboard, Kumpulan, Projek, dan Pembangun dengan lencana perubahan tempoh-ke-tempoh automatik (`vs prev Nd` dan `New`) pada kad KPI serta pecahan berperingkat.
- **Analitik bahasa, jenis fail & titik panas kod** — Teliti pecahan jenis fail tidak dikecualikan (`.py`, `.ts`, `.dart`, `Dockerfile`, `.sql`, dsb.) dan terokai **Code hotspots** (**Top files** dan **Top folders** disusun mengikut baris atau komit dengan tindanan avatar penyumbang pada lajur **Devs**).
- **Wawasan saiz komit & kadar perubahan kod** — Lihat taburan saiz komit XS–XL, saiz purata/median/P90, baris bersih, serta imbangan penambahan berbanding pemadaman, bersama pilihan **Outlier cap** (`500`–`5,000` baris/komit) yang diselaraskan merentasi semua laporan dan eksport.
- **Paparan fleksibel & carta interaktif** — Tukar antara paparan **By developer** dan **By repository**, klik item legenda untuk togol paparan siri secara langsung, paparkan **Code activity (Weekly)** pada julat 14+ hari, serta gabungkan **Daily → Monthly** secara automatik melebihi 2 bulan.
- **Keterlihatan corak kerja** — Kenal pasti corak pengekodan dengan **Activity matrix** pembangun 12 bulan (togol **Commits / Lines** dan klik hari untuk menapis), serta carta **Weekday** dan **Hour** tempatan yang dilaraskan mengikut zon waktu pelayar setiap pengguna.
- **Penapis URL boleh kongsi & eksport CSV** — Tapis setiap halaman menggunakan 11 pratetap kalendar, penapis berbilang pilihan Pembangun/Projek, dan parameter URL disegerakkan dengan butang **Share** satu klik, serta eksport **Summary CSV** dan **Commit CSV** selamat formula.

### Penyegerakan & Organisasi GitLab
- **Hierarki kumpulan automatik** — Jejak kumpulan dan subkumpulan bersarang GitLab secara pukal, dengan kemas kini laluan automatik apabila repositori berpindah.
- **Pekerja latar belakang berdaya tahan** — Pengambilan berbilang cabang, cubaan semula berundur bagi had kadar, isi semula atas permintaan, dan penyembunyian rahsia log tersedia terus.
- **Lata pengecualian fail pintar** — Kecualikan fail migrasi, fail kunci, spesifikasi OpenAPI, kod terjana, dan folder binaan melalui peraturan Global → Kumpulan → Projek (`inherit`, `extend`, `override`) dengan pengiraan semula setempat serta-merta.
- **Peneroka komit & eksport CSV** — Cari, susun, dan periksa metadata komit (cabang, statistik baris, pautan terus GitLab) serta eksport CSV selamat formula.
- **Suapan Sync & Activity masa nyata** — Pantau kesihatan penyegerakan repositori dan terus buka komit terkini dari bar atas.

### Pasukan & Identiti
- **Profil pembangun bersepadu** — Gabungkan beberapa e-mel Git ke dalam satu profil dengan pemetaan semula komit sejarah secara automatik.
- **Avatar tersuai & palet mesra akses** — Import avatar GitLab, muat naik foto tersuai (dengan sandaran inisial), dan pilih daripada 16 warna carta mesra rabun warna.
- **Pengelasan pengarang belum dipetakan** — Paparkan pengkomit Git yang tidak dikenali dan tetapkan kepada pembangun secara sebaris dalam beberapa saat.

### Keselamatan & Penggunaan
- **Kawalan akses berasaskan peranan & penyulitan** — Peranan `admin` dan `viewer`, pencincangan kata laluan Argon2id, pengesahan HS256 JWT, dan token GitLab disulitkan Fernet.
- **Pengurusan pengguna, kata laluan & tema** — Urus akaun melalui UI atau CLI dengan penjejakan **Last login**, penukaran kata laluan layan diri, tukar kata laluan wajib selepas tetapan semula pentadbir, serta tema cerah / gelap / sistem.
- **Log sistem pentadbir & eksport CSV** — Cari, tapis, periksa butiran JSON berstruktur, dan eksport peristiwa pengesahan, pentadbiran pengguna, pekerja penyegerakan, serta ralat daripada **System -> System logs**.
- **Pilihan pangkalan data tanpa halangan** — Mula serta-merta dengan SQLite (mod WAL) atau skalakan ke PostgreSQL dengan satu kod asas dan satu sejarah migrasi.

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

## Mula Pantas (Docker Compose)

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
- **Rujukan API Scalar**: <http://localhost:8080/api/scalar>
- **Swagger UI**: <http://localhost:8080/api/docs>

| Perkhidmatan | Tujuan                                                                        | Port Hos                 |
| ------------ | ----------------------------------------------------------------------------- | ------------------------ |
| `frontend`   | Nginx menyajikan himpunan React dan memproksikan `/api` ke `api`              | `FRONTEND_PORT` (`8080`) |
| `api`        | Menjalankan `alembic upgrade head`, kemudian melayan FastAPI                  | —                        |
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
| `ENABLE_API_DOCS`            | `true`                              | Dayakan Swagger UI (`/api/docs`), Scalar (`/api/scalar`), dan skema OpenAPI (`/api/openapi.json`)        |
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
│   │   ├── domains/          # analytics, auth, commits, developers, integrations, logs, projects, sync
│   │   ├── cli.py            # CLI pentadbir untuk pengurusan pengguna
│   │   ├── main.py           # Titik masuk aplikasi FastAPI
│   │   └── worker_main.py    # Gelung pekerja penyegerakan GitLab kendiri
│   ├── docs/                 # Dokumentasi seni bina, skema, titik hujung & buku panduan HTML
│   └── tests/                # Suite ujian integrasi & migrasi tak segerak Pytest
├── frontend/                 # SPA React + TypeScript + Vite
│   ├── src/
│   │   ├── components/       # Carta, penapis, susun atur, projek, laporan, primitif Radix/shadcn UI
│   │   ├── context/          # Konteks pengesahan, penapis global, dan tema
│   │   ├── hooks/            # Hook TanStack Query dan pilihan UI kekal
│   │   ├── pages/            # Dashboard, Projects, Project Groups, Developers, Commits, Integrations, Sync, Users, System Logs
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
- **Dokumentasi API interaktif**: `/api/scalar` (Scalar) dan `/api/docs` (Swagger UI) melalui proksi, atau `/scalar` dan `/docs` secara terus pada pelayan API
