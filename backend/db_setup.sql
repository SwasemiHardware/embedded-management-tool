-- ======================================================================
--  Embedded Management Tool — One-Command Database Setup
--  Developed by DIVY MISTRY & AYAZ PATEL
--
--  Run as a superuser (postgres) to create the database + user,
--  then apply the schema. Safe to run multiple times.
--
--  Usage (Windows, from backend/):
--    "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -f db_setup.sql
--
--  Then edit .env to match the user/password you set here,
--  and run:
--    "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U emt_user -h localhost -d internal -f schema.sql
-- ======================================================================

-- 1) Create the application role (if it doesn't exist)
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'emt_user') THEN
        CREATE ROLE emt_user LOGIN PASSWORD 'change_this_password';
    END IF;
END
$$;

-- 2) Create the database (owned by the app role)
SELECT 'CREATE DATABASE internal OWNER emt_user'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'internal')
\gexec

-- 3) Grant schema privileges so the app role can create tables
GRANT ALL PRIVILEGES ON DATABASE internal TO emt_user;
