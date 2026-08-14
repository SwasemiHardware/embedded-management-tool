#!/usr/bin/env bash
# ======================================================================
#  Embedded Management Tool — Full Setup (Linux / macOS)
#  Developed by DIVY MISTRY & AYAZ PATEL
#  Requires: Python 3.10+, Node.js 18+, PostgreSQL 14+
# ======================================================================
set -euo pipefail
cd "$(dirname "$0")"

echo "============================================"
echo " Embedded Management Tool - Full Setup"
echo "============================================"
echo ""

# -------------------------------------------------------------
# Backend
# -------------------------------------------------------------
echo "------------- Backend -------------"
cd backend

if [ ! -d "venv" ]; then
    echo "[1/6] Creating virtual environment..."
    python3 -m venv venv
else
    echo "[1/6] Virtual environment already exists, skipping..."
fi
# shellcheck disable=SC1091
source venv/bin/activate
echo "[2/6] Upgrading pip..."
python -m pip install --upgrade pip >/dev/null 2>&1 || true

echo "[3/6] Installing Python dependencies..."
pip install -r requirements.txt
echo "[3b] Installing altium-monkey (with --ignore-requires-python if needed)..."
pip install altium-monkey --ignore-requires-python 2>/dev/null || true

echo "[4/6] Installing Playwright browsers (Chromium)..."
playwright install chromium 2>/dev/null || true

if [ ! -f ".env" ]; then
    echo "[5/6] Creating .env from template..."
    cp .env.example .env
    echo "  IMPORTANT: edit backend/.env and set DATABASE_URL and JWT_SECRET."
else
    echo "[5/6] .env already exists, skipping."
fi

echo "[6/6] Setting up database (create DB + apply schema.sql)..."
python setup_db.py
if [ $? -ne 0 ]; then
    echo "  WARNING: database setup incomplete."
    echo "  Make sure PostgreSQL is running and backend/.env has the correct DATABASE_URL."
    echo "  Re-run: cd backend && source venv/bin/activate && python setup_db.py"
fi

echo "[7/7] Backend setup complete."
cd ..

echo ""
echo "------------- Frontend -------------"
cd frontend
echo "[1/2] Installing npm dependencies..."
npm install

echo "[2/2] Checking occt-import-js.wasm..."
if [ -f "public/wasm/occt-import-js.wasm" ]; then
    echo "  3D viewer WASM file found."
else
    echo "  WARNING: public/wasm/occt-import-js.wasm missing."
    echo "  Re-run: cp node_modules/occt-import-js/dist/occt-import-js.wasm public/wasm/"
fi
cd ..

echo ""
echo "============================================"
echo "  Setup complete!"
echo "============================================"
echo ""
echo "Next steps:"
echo "  1. Edit backend/.env with your PostgreSQL credentials"
echo "     (setup_db.py already created the database and applied schema.sql)"
echo "  2. Start backend:  cd backend && source venv/bin/activate && uvicorn main:app --port 8000"
echo "  3. Start frontend: cd frontend && npm run dev"
echo ""
echo "  Frontend: http://localhost:5173"
echo "  Backend:  http://localhost:8000"
