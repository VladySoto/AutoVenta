'use strict';
// Crea una copia consistente de la base de datos en DATA_DIR/respaldo.db
// (se puede hacer con el sistema funcionando). La usa la copia de seguridad diaria del servidor.
const path = require('path');
const Database = require('better-sqlite3');

const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const db = new Database(path.join(dataDir, 'autoventa.db'), { readonly: true, fileMustExist: true });
db.backup(path.join(dataDir, 'respaldo.db'))
  .then(() => { console.log('Respaldo de la base de datos listo.'); db.close(); })
  .catch((e) => { console.error('No se pudo respaldar:', e.message); process.exit(1); });
