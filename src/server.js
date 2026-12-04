'use strict';
// Lee el archivo .env si existe (Node 20.12+).
try { process.loadEnvFile(); } catch (e) { /* sin .env */ }
const path = require('path');
const { createApp } = require('./app');
const { openDb } = require('./db');
const { crearUsuarioInicial } = require('./usuarios');

const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const produccion = process.env.NODE_ENV === 'production';

if (produccion && !process.env.SESSION_SECRET) {
  console.error('Falta SESSION_SECRET. Define una clave larga y aleatoria en las variables de entorno.');
  process.exit(1);
}

require('fs').mkdirSync(dataDir, { recursive: true });
const db = openDb(path.join(dataDir, 'autoventa.db'));
crearUsuarioInicial(db, process.env.ADMIN_USER, process.env.ADMIN_PASSWORD);

const app = createApp({
  db,
  dataDir,
  sessionSecret: process.env.SESSION_SECRET,
  secureCookies: produccion,
  trustProxy: produccion || process.env.TRUST_PROXY === '1',
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`AutoVenta funcionando en http://localhost:${port}`);
  console.log(`Panel interno: http://localhost:${port}/admin`);
});
