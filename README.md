# Embedded Management Tool

An internal management system for electronic component libraries, inventory, BOMs,
and PCB design previews. Developed by **DIVY MISTRY & AYAZ PATEL**.

> The watermark is embedded in the source code only and is not shown on the site.

## Features

- Component library with types, attributes, and one-folder-per-component file storage
  (symbol / footprint / 3D model)
- Inventory with IN/OUT/ADJUST transactions and stock ledger
- BOM management, product libraries, and vendors
- Altium design file support: upload `.PcbDoc` / `.SchDoc`, render SVG previews
  (color-coded PCB layers), merge libraries, STEP 3D viewer
- Multi-file upload, per-file download, download-all-as-ZIP
- User authentication (JWT) with roles

## Project Structure

```
embedded-management-tool/
├── backend/          # FastAPI + PostgreSQL (Python)
│   ├── main.py       # app entry point (uvicorn main:app)
│   ├── routes/       # API routers (auth, components, inventory, altium, ...)
│   ├── database/     # SQLAlchemy async engine
│   ├── migrations/   # SQL migration files (run via run_migration.py)
│   └── uploads/      # LOCAL ONLY — design/component/product files (not in git)
├── frontend/         # React + Vite + Tailwind (Node.js)
│   ├── src/          # components, hooks, state, pages
│   └── public/wasm/  # 3D viewer WASM
└── APIs/             # distributor API integrations (keys come from env vars)
```

## Prerequisites

| Tool | Version | Link |
|------|---------|------|
| Python | 3.10+ | https://www.python.org/downloads/ |
| Node.js | 18+ | https://nodejs.org/ |
| PostgreSQL | 14+ | https://www.postgresql.org/download/ |

## Quick Start

```bash
git clone https://github.com/SwasemiHardware/embedded-management-tool.git
cd embedded-management-tool
```

### Automatic setup

**Windows**

```bat
setup.bat
```

**Linux / macOS**

```bash
chmod +x setup.sh
./setup.sh
```

The setup script creates the Python virtual environment, installs all backend
dependencies + Playwright Chromium, copies `.env.example` → `.env`, and installs
frontend npm packages.

### Manual setup

```bash
# Backend
cd backend
python -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
pip install altium-monkey --ignore-requires-python
playwright install chromium
cp .env.example .env              # then edit DATABASE_URL + JWT_SECRET

# Frontend
cd ../frontend
npm install
```

## Configure & Initialize the Database

There are two ways to set up the database.

### Option A — SQL files (recommended, no Python needed)

1. Start PostgreSQL, then from `backend/` create the database + app user:

   ```bash
   # Linux/macOS
   psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -f db_setup.sql

   # Windows
   "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -f db_setup.sql
   ```

   Edit `backend/db_setup.sql` first and change `emt_user`'s password (`change_this_password`).

2. Apply the complete schema (all 15 tables + seed data, idempotent):

   ```bash
   # Linux/macOS
   psql -U emt_user -h localhost -d internal -v ON_ERROR_STOP=1 -f schema.sql

   # Windows
   "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U emt_user -h localhost -d internal -v ON_ERROR_STOP=1 -f schema.sql
   ```

   (If you don't create the `emt_user`, just use `-U postgres`.)

3. Set `backend/.env` to match:

   ```
   DATABASE_URL=postgresql+asyncpg://emt_user:change_this_password@localhost:5432/internal
   JWT_SECRET=some-long-random-string
   ```

### Option B — Python scripts

```bash
cd backend
source venv/bin/activate        # Windows: venv\Scripts\activate
python init_db.py               # core tables + enums
python run_migration.py         # applies backend/migrations/*.sql
```

Optional seeds: `python init_vendors.py`, `python init_boms.py`

> `schema.sql` is the complete, current schema (superset of `init_db.py` + all migrations).
> It is idempotent — safe to run repeatedly.

## Run the App

Open **two terminals**:

**Terminal 1 — Backend** (http://localhost:8000, docs at `/docs`)

```bash
cd backend
source venv/bin/activate          # Windows: venv\Scripts\activate
uvicorn main:app --reload --port 8000
```

**Terminal 2 — Frontend** (http://localhost:5173)

```bash
cd frontend
npm run dev
```

Open http://localhost:5173 and log in / register from the login page.

## Production Build

```bash
cd frontend
npm run build                     # outputs to frontend/dist
npm run preview                   # serves the built app locally
```

## What's NOT in the Repository

Deliberately excluded from the public repo:

- `backend/.env` — your credentials (only `.env.example` is committed)
- `backend/uploads/` — design files / component files / product data stay local
- `node_modules/`, `dist/`, logs

A fresh clone starts with an **empty database and empty uploads**. To move data to
a new machine, export the database with `pg_dump` and copy `backend/uploads/`
separately.

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `DATABASE_URL not found` | Run from `backend/` with the venv activated so `.env` is loaded. |
| `connection refused ... 5432` | PostgreSQL not running, or credentials in `.env` are wrong. |
| 3D preview blank | Ensure `frontend/public/wasm/occt-import-js.wasm` exists (re-copy from `node_modules/occt-import-js/dist/`). |
| Playwright errors | Run `playwright install chromium` inside the venv. |
| Port 8000 busy | Use `--port 8001` and update `API_BASE` in `frontend/src/hooks/useApi.jsx`. |
| Altium preview heavy on low RAM | Start uvicorn with `OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 NUMEXPR_NUM_THREADS=1`. |

For a longer walkthrough, see [DEPLOY_LOCAL.md](DEPLOY_LOCAL.md).
