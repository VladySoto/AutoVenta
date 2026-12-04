'use strict';
// Uso: npm run crear-usuario -- <usuario> <contraseña>
// Si el usuario ya existe, le cambia la contraseña.
const path = require('path');
const { openDb } = require('../src/db');
const { crearUsuario } = require('../src/usuarios');

const [usuario, clave] = process.argv.slice(2);
if (!usuario || !clave) {
  console.log('Uso: npm run crear-usuario -- <usuario> <contraseña>');
  process.exit(1);
}
const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
require('fs').mkdirSync(dataDir, { recursive: true });
try {
  crearUsuario(openDb(path.join(dataDir, 'autoventa.db')), usuario, clave);
  console.log(`Usuario "${usuario.toLowerCase()}" listo.`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
