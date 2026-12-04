'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');

const { openDb, getSettings } = require('./db');
const dinero = require('./dinero');
const catalogos = require('./catalogos');
const { SqliteStore, tokenCsrf, verificarCsrf } = require('./seguridad');

function enlaceWhatsapp(numero, texto) {
  let n = String(numero || '').replace(/\D/g, '');
  if (!n) return null;
  if (n.length === 8) n = '591' + n; // número boliviano sin código de país
  return `https://wa.me/${n}${texto ? '?text=' + encodeURIComponent(texto) : ''}`;
}

function createApp(opciones = {}) {
  const dataDir = opciones.dataDir || path.join(__dirname, '..', 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const db = opciones.db || openDb(path.join(dataDir, 'autoventa.db'));
  const dirs = {
    autos: path.join(dataDir, 'uploads', 'autos'),
    solicitudes: path.join(dataDir, 'uploads', 'solicitudes'),
  };

  const app = express();
  app.locals.db = db;
  app.locals.dirs = dirs;
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  if (opciones.trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.set('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  app.use('/static', express.static(path.join(__dirname, '..', 'public'), { maxAge: '1d' }));
  // Solo las fotos de autos son públicas. Las fotos de solicitudes se sirven desde el panel.
  app.use('/fotos', express.static(dirs.autos, { maxAge: '7d', fallthrough: false }));

  app.use(express.urlencoded({ extended: false, limit: '200kb' }));
  app.use(session({
    store: new SqliteStore(db),
    secret: opciones.sessionSecret || crypto.randomBytes(32).toString('hex'),
    name: 'av.sid',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: !!opciones.secureCookies, maxAge: 7 * 86400000 },
  }));

  app.use((req, res, next) => {
    const settings = getSettings(db);
    req.settings = settings;
    Object.assign(res.locals, {
      s: settings,
      cat: catalogos,
      $: dinero,
      ruta: req.path,
      usuario: req.session.username || null,
      csrf: () => tokenCsrf(req),
      wa: enlaceWhatsapp,
      flash: req.session.flash || null,
    });
    if (req.session.flash) delete req.session.flash;
    next();
  });

  // Los formularios normales se validan aquí; los que suben fotos lo hacen después de recibirlas.
  app.use((req, res, next) => {
    if (req.method === 'POST' && !req.is('multipart/form-data')) return verificarCsrf(req, res, next);
    next();
  });

  app.use('/', require('./routes/publico')(db, dirs));
  app.use('/admin', require('./routes/admin')(db, dirs));

  app.use((req, res) => res.status(404).render('error', { titulo: 'Página no encontrada', mensaje: 'La página que buscas no existe o el auto ya no está disponible.' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (!res.locals.s) return res.status(err.status || 500).type('text').send(err.status === 404 ? 'No encontrado' : 'Error');
    if (err.code === 'LIMIT_FILE_SIZE' || err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).render('error', { titulo: 'Fotos no válidas', mensaje: 'Revisa la cantidad y el tamaño de las fotos (máximo 15 MB cada una).' });
    }
    if (err.status === 404) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'El archivo no existe.' });
    console.error(err);
    res.status(500).render('error', { titulo: 'Error', mensaje: 'Ocurrió un error inesperado. Inténtalo de nuevo.' });
  });

  return app;
}

module.exports = { createApp, enlaceWhatsapp };
