'use strict';
const Database = require('better-sqlite3');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  sess TEXT NOT NULL,
  expire INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS autos (
  id INTEGER PRIMARY KEY,
  codigo TEXT UNIQUE,
  marca TEXT NOT NULL,
  modelo TEXT NOT NULL,
  anio INTEGER,
  color TEXT,
  tipo TEXT,
  combustible TEXT,
  transmision TEXT,
  kilometraje INTEGER,
  placa TEXT,
  chasis TEXT,
  cilindrada TEXT,
  descripcion TEXT,
  estado TEXT NOT NULL DEFAULT 'taller',
  destacado INTEGER NOT NULL DEFAULT 0,

  compra_fecha TEXT NOT NULL,
  compra_precio REAL NOT NULL,
  compra_moneda TEXT NOT NULL DEFAULT 'USD',
  compra_tc REAL NOT NULL,
  vendedor_nombre TEXT,
  vendedor_ci TEXT,
  vendedor_telefono TEXT,
  compra_canal TEXT,

  precio_publicado REAL,

  venta_fecha TEXT,
  venta_precio REAL,
  venta_moneda TEXT,
  venta_tc REAL,
  comprador_nombre TEXT,
  comprador_ci TEXT,
  comprador_telefono TEXT,
  venta_canal TEXT,

  doc_ruat INTEGER NOT NULL DEFAULT 0,
  doc_gravamenes INTEGER NOT NULL DEFAULT 0,
  doc_robo INTEGER NOT NULL DEFAULT 0,
  doc_infracciones INTEGER NOT NULL DEFAULT 0,
  doc_impuestos INTEGER NOT NULL DEFAULT 0,
  doc_transferencia INTEGER NOT NULL DEFAULT 0,

  notas TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fotos (
  id INTEGER PRIMARY KEY,
  auto_id INTEGER NOT NULL REFERENCES autos(id) ON DELETE CASCADE,
  archivo TEXT NOT NULL,
  orden INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS gastos (
  id INTEGER PRIMARY KEY,
  auto_id INTEGER NOT NULL REFERENCES autos(id) ON DELETE CASCADE,
  fecha TEXT NOT NULL,
  categoria TEXT NOT NULL,
  concepto TEXT,
  monto REAL NOT NULL,
  moneda TEXT NOT NULL DEFAULT 'BOB',
  tc REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS movimientos (
  id INTEGER PRIMARY KEY,
  fecha TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('ingreso','egreso')),
  categoria TEXT NOT NULL,
  concepto TEXT,
  monto REAL NOT NULL,
  moneda TEXT NOT NULL DEFAULT 'BOB',
  tc REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS solicitudes (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  telefono TEXT NOT NULL,
  marca TEXT,
  modelo TEXT,
  anio INTEGER,
  kilometraje INTEGER,
  estado_auto TEXT,
  precio_esperado REAL,
  mensaje TEXT,
  canal TEXT,
  estado TEXT NOT NULL DEFAULT 'nueva',
  oferta REAL,
  notas TEXT,
  auto_id INTEGER REFERENCES autos(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS solicitud_fotos (
  id INTEGER PRIMARY KEY,
  solicitud_id INTEGER NOT NULL REFERENCES solicitudes(id) ON DELETE CASCADE,
  archivo TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS precios_ref (
  id INTEGER PRIMARY KEY,
  fecha TEXT NOT NULL,
  marca TEXT NOT NULL,
  modelo TEXT NOT NULL,
  anio INTEGER,
  kilometraje INTEGER,
  precio REAL NOT NULL,
  moneda TEXT NOT NULL DEFAULT 'USD',
  tc REAL NOT NULL,
  fuente TEXT,
  vendido_rapido INTEGER NOT NULL DEFAULT 0,
  notas TEXT
);

CREATE TABLE IF NOT EXISTS compradores (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  telefono TEXT NOT NULL,
  marca TEXT,
  modelo TEXT,
  tipo TEXT,
  combustible TEXT,
  anio_min INTEGER,
  precio_max REAL,
  notas TEXT,
  canal TEXT,
  estado TEXT NOT NULL DEFAULT 'activo',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS auto_documentos (
  id INTEGER PRIMARY KEY,
  auto_id INTEGER NOT NULL REFERENCES autos(id) ON DELETE CASCADE,
  archivo TEXT NOT NULL,
  descripcion TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_autos_estado ON autos(estado);
CREATE INDEX IF NOT EXISTS idx_compradores_estado ON compradores(estado);
CREATE INDEX IF NOT EXISTS idx_fotos_auto ON fotos(auto_id, orden);
CREATE INDEX IF NOT EXISTS idx_gastos_auto ON gastos(auto_id);
CREATE INDEX IF NOT EXISTS idx_solicitudes_estado ON solicitudes(estado);
`;

const DEFAULT_SETTINGS = {
  marca_nombre: 'AutoContado',
  marca_eslogan: 'Tu auto al contado, hoy',
  whatsapp: '',
  telefono: '',
  direccion: 'El Alto, La Paz – Bolivia',
  horario: 'Lunes a sábado, 9:00 a 18:00',
  tipo_cambio: '11.9',
  facebook_url: '',
  tiktok_url: '',
  dias_alerta: '45',
  titular_nombre: '',
  titular_ci: '',
  ciudad: 'El Alto',
};

// Columnas agregadas después de la primera versión (bases de datos ya existentes).
function migrar(db) {
  const columnas = (tabla) => db.prepare(`PRAGMA table_info(${tabla})`).all().map((c) => c.name);
  const autos = columnas('autos');
  if (!autos.includes('visitas')) db.exec('ALTER TABLE autos ADD COLUMN visitas INTEGER NOT NULL DEFAULT 0');
}

function openDb(file) {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  migrar(db);
  const insert = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) insert.run(k, v);
  return db;
}

function getSettings(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const s = {};
  for (const r of rows) s[r.key] = r.value;
  s.tipo_cambio_num = Number(s.tipo_cambio) || 11.9;
  s.dias_alerta_num = parseInt(s.dias_alerta, 10) || 45;
  return s;
}

function saveSettings(db, values) {
  const upd = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  const tx = db.transaction(() => {
    for (const k of Object.keys(DEFAULT_SETTINGS)) {
      if (values[k] !== undefined) upd.run(k, String(values[k]).trim().slice(0, 300));
    }
  });
  tx();
}

module.exports = { openDb, getSettings, saveSettings, DEFAULT_SETTINGS };
