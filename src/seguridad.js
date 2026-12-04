'use strict';
const crypto = require('crypto');
const session = require('express-session');

// Guarda las sesiones en la misma base SQLite (sobreviven a reinicios del servidor).
class SqliteStore extends session.Store {
  constructor(db) {
    super();
    this.db = db;
    this.qGet = db.prepare('SELECT sess FROM sessions WHERE sid = ? AND expire > ?');
    this.qSet = db.prepare('INSERT INTO sessions (sid, sess, expire) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expire = excluded.expire');
    this.qDel = db.prepare('DELETE FROM sessions WHERE sid = ?');
    this.qClean = db.prepare('DELETE FROM sessions WHERE expire <= ?');
    this.timer = setInterval(() => this.qClean.run(Date.now()), 3600000);
    this.timer.unref();
  }
  get(sid, cb) {
    try { const r = this.qGet.get(sid, Date.now()); cb(null, r ? JSON.parse(r.sess) : null); } catch (e) { cb(e); }
  }
  set(sid, sess, cb) {
    try {
      const exp = sess.cookie && sess.cookie.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 86400000;
      this.qSet.run(sid, JSON.stringify(sess), exp); cb && cb(null);
    } catch (e) { cb && cb(e); }
  }
  destroy(sid, cb) {
    try { this.qDel.run(sid); cb && cb(null); } catch (e) { cb && cb(e); }
  }
  touch(sid, sess, cb) { this.set(sid, sess, cb); }
}

function tokenCsrf(req) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  return req.session.csrf;
}

function verificarCsrf(req, res, next) {
  const enviado = (req.body && req.body._csrf) || req.get('x-csrf-token');
  const esperado = req.session && req.session.csrf;
  if (!enviado || !esperado || enviado.length !== esperado.length
      || !crypto.timingSafeEqual(Buffer.from(enviado), Buffer.from(esperado))) {
    return res.status(403).render('error', { titulo: 'Formulario vencido', mensaje: 'El formulario expiró o no es válido. Vuelve atrás, recarga la página e inténtalo de nuevo.' });
  }
  next();
}

function requiereLogin(req, res, next) {
  if (req.session && req.session.userId) return next();
  req.session.volverA = req.originalUrl;
  return res.redirect('/admin/login');
}

// Límite simple de intentos por IP (login y formulario público).
function limitador({ max, ventanaMs }) {
  const intentos = new Map();
  return {
    excedido(ip) {
      const ahora = Date.now();
      const lista = (intentos.get(ip) || []).filter((t) => ahora - t < ventanaMs);
      intentos.set(ip, lista);
      return lista.length >= max;
    },
    registrar(ip) {
      const lista = intentos.get(ip) || [];
      lista.push(Date.now());
      intentos.set(ip, lista);
    },
    limpiar(ip) { intentos.delete(ip); },
  };
}

module.exports = { SqliteStore, tokenCsrf, verificarCsrf, requiereLogin, limitador };
