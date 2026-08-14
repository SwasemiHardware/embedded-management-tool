# Embedded Management Tool — Run Locally (Fresh Machine)

This project has two parts:
- **Backend** — FastAPI + PostgreSQL (Python)
- **Frontend** — React + Vite (Node.js)

Clone the repo, follow these steps, and the full app runs on your machine.

---

## 1. Prerequisites

Install these first (you can run `node -v`, `python --version`, `psql --version` to check):

| Tool | Version | Where |
|------|---------|-------|
| Python | 3.10+ | https://www.python.org/downloads/ |
| Node.js | 18+ | https://nodejs.org/ |
| PostgreSQL | 14+ | https://www.postgresql.org/download/ |

---

## 2. Get the code

```bash
git clone https://github.com/SwasemiHardware/embedded-management-tool.git
cd embedded-management-tool
```

---

## 3. Quick setup (recommended)

### Windows
```bat
setup.bat
```

### Linux / macOS
```bash
chmod +x setup.sh
./setup.sh
```

This creates the Python virtual environment, installs dependencies + Playwright
Chromium, copies `.env.example` to `.env`, and installs frontend npm packages.

---

## 4. Set up the database

Start PostgreSQL, then run the SQL files in `backend/` (faster than the old
Python init) — both are idempotent and create everything:

```bash
cd backend

# (Optional) create the app role + database — edit db_setup.sql and change
# the emt_user password first
psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -f db_setup.sql

# Apply the complete schema: all 15 tables + seed data
psql -U emt_user -h localhost -d internal -v ON_ERROR_STOP=1 -f schema.sql
```

> On Windows use the full path, e.g.
> `"C:\Program Files\PostgreSQL\18\bin\psql.exe"`.
> If you skipped `db_setup.sql`, just run `schema.sql` with your own user:
> `psql -U postgres -h localhost -d internal -f schema.sql` (create the
> `internal` database first with `createdb internal`).

Alternatively, the Python route still works:
```bash
python init_db.py          # creates core tables + enums
python run_migration.py    # applies all migrations in backend/migrations/
```

---

## 5. Configure `.env`

Edit `backend/.env` (created by setup). Set at minimum:

```
DATABASE_URL=postgresql+asyncpg://USER:PASSWORD@localhost:5432/internal
JWT_SECRET=some-long-random-string
```

Replace `USER`/`PASSWORD` with your PostgreSQL credentials.

---

## 6. Database done?

If you used `schema.sql` in step 4, **the database is already complete** — skip
this step. Only use the Python route if you skipped the SQL files:

```bash
cd backend
# activate venv:
#   Windows: venv\Scripts\activate
#   Linux/macOS: source venv/bin/activate

python init_db.py          # creates core tables + enums
python run_migration.py    # applies all migrations in backend/migrations/
```

Optional seed data:
```bash
python init_vendors.py     # sample vendors (if you want them)
python init_boms.py        # sample BOMs (if you want them)
```

---

## 7. Start the app

### Backend (terminal 1)
```bash
cd backend
# Windows: venv\Scripts\activate   |   Linux/macOS: source venv/bin/activate
uvicorn main:app --reload --port 8000
```
→ API docs at http://localhost:8000/docs

### Frontend (terminal 2)
```bash
cd frontend
npm run dev
```
→ App at http://localhost:5173

---

## 8. First login

There is no default admin seeded. Either:
- register a user from the login page, or
- if your deployment needs an admin, insert one directly into the `users` table
  (password must be bcrypt-hashed; use the `/api/auth/register` endpoint).

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `DATABASE_URL not found` | Run from `backend/` so `.env` is found, and confirm you activated the venv. |
| `connection refused ... 5432` | PostgreSQL isn't running or credentials in `.env` are wrong. |
| 3D preview blank | Ensure `frontend/public/wasm/occt-import-js.wasm` exists (setup copies it; else `cp node_modules/occt-import-js/dist/occt-import-js.wasm public/wasm/`). |
| Playwright errors | `playwright install chromium` inside the venv. |
| Port 8000 busy | Use `--port 8001` and update the frontend `API_BASE` (`frontend/src/hooks/useApi.jsx`). |
| Altium preview heavy (low RAM) | Start uvicorn with `OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 NUMEXPR_NUM_THREADS=1`. |

---

## Important: what's NOT in the repo

Deliberately excluded from GitHub (public repo, no secrets/data):
- `backend/.env` — your credentials (only `.env.example` is committed)
- `backend/uploads/` — your design files / component files / product data stay local
- `node_modules/`, `dist/`, logs

So a fresh clone starts with an **empty database and empty uploads** — data doesn't
transfer via git. If you need the current data moved to a new machine, export the
Postgres database (`pg_dump`) and copy the `backend/uploads/` folder separately.
