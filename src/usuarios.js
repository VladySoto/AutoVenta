'use strict';
const bcrypt = require('bcryptjs');

// Crea el primer usuario a partir de ADMIN_USER / ADMIN_PASSWORD si todavía no hay ninguno.
function crearUsuarioInicial(db, usuario, clave) {
  const hay = db.prepare('SELECT COUNT(*) n FROM users').get().n > 0;
  if (hay) return false;
  if (!usuario || !clave) {
    console.warn('No hay usuarios. Crea uno con: npm run crear-usuario -- <usuario> <contraseña>');
    return false;
  }
  return crearUsuario(db, usuario, clave);
}

function crearUsuario(db, usuario, clave) {
  const u = String(usuario).trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(u)) throw new Error('Usuario inválido (3 a 30 letras, números, punto, guion).');
  if (String(clave).length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
  db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?) ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash')
    .run(u, bcrypt.hashSync(String(clave), 10));
  return true;
}

module.exports = { crearUsuarioInicial, crearUsuario };
