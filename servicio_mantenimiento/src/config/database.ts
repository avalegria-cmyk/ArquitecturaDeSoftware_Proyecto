import { Database } from "bun:sqlite";

// Base privada del servicio de Mantenimiento: un archivo SQLite dentro de su volumen.
export const db = new Database(process.env.DB_PATH ?? "mantenimiento.db", { create: true });
db.run("PRAGMA journal_mode = WAL");
db.run("PRAGMA busy_timeout = 5000");

db.run(`CREATE TABLE IF NOT EXISTS maintenance_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  equipment_id INTEGER NOT NULL,
  equipment_code TEXT NOT NULL,
  equipment_name TEXT NOT NULL,
  loan_id INTEGER,
  reviewer_id INTEGER NOT NULL,
  reviewer_name TEXT NOT NULL,
  comments TEXT NOT NULL CHECK (length(comments) <= 2000),
  photo BLOB NOT NULL,
  reviewed_at TEXT NOT NULL
)`);
db.run("CREATE INDEX IF NOT EXISTS idx_equipment_reviewed ON maintenance_reviews (equipment_id, reviewed_at)");

// Reportes de daño: cualquier usuario reporta; el técnico o el jefe lo atiende.
db.run(`CREATE TABLE IF NOT EXISTS damage_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  equipment_id INTEGER NOT NULL,
  equipment_code TEXT NOT NULL,
  equipment_name TEXT NOT NULL,
  location TEXT NOT NULL,
  reporter_id INTEGER NOT NULL,
  reporter_name TEXT NOT NULL,
  reporter_role TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('leve', 'moderado', 'grave')),
  description TEXT NOT NULL CHECK (length(description) <= 1000),
  photo BLOB,
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'en_mantenimiento', 'descartado', 'resuelto')),
  movement_id INTEGER,
  review_id INTEGER,
  resolution_note TEXT,
  resolved_by_name TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL
)`);
db.run("CREATE INDEX IF NOT EXISTS idx_damage_equipment ON damage_reports (equipment_id, created_at)");
