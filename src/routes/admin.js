'use strict';
const path = require('path');
const express = require('express');
const bcrypt = require('bcryptjs');

const { saveSettings } = require('../db');
const negocio = require('../negocio');
const { aUsd } = require('../dinero');
const C = require('../catalogos');
const { recibirFotos, guardarFotos, borrarFoto, MAX_FOTOS } = require('../imagenes');
const { verificarCsrf, requiereLogin, limitador } = require('../seguridad');
const { generarImagen, rutaFotoPrincipal, FORMATOS } = require('../redes');
const QRCode = require('qrcode');
const { enlaceWhatsapp } = require('../whatsapp');

const texto = (v, max = 200) => { const t = String(v ?? '').trim().slice(0, max); return t || null; };
const entero = (v) => { const n = parseInt(String(v ?? '').replace(/[^\d-]/g, ''), 10); return Number.isFinite(n) ? n : null; };
const decimal = (v) => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const opcion = (v, lista) => (Object.prototype.hasOwnProperty.call(lista, v) ? v : null);
const moneda = (v) => (v === 'BOB' ? 'BOB' : 'USD');
const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : null);

function aviso(req, tipo, mensaje) { req.session.flash = { tipo, mensaje }; }

module.exports = function rutasAdmin(db, dirs) {
  const router = express.Router();
  const limiteLogin = limitador({ max: 8, ventanaMs: 15 * 60 * 1000 });

  router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  // ---------- Acceso ----------
  router.get('/login', (req, res) => {
    if (req.session.userId) return res.redirect('/admin');
    const hayUsuarios = db.prepare('SELECT COUNT(*) n FROM users').get().n > 0;
    res.render('admin/login', { titulo: 'Ingresar', error: null, hayUsuarios });
  });

  router.post('/login', (req, res) => {
    const hayUsuarios = db.prepare('SELECT COUNT(*) n FROM users').get().n > 0;
    if (limiteLogin.excedido(req.ip)) {
      return res.status(429).render('admin/login', { titulo: 'Ingresar', error: 'Demasiados intentos. Espera 15 minutos.', hayUsuarios });
    }
    const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(req.body.usuario || '').trim().toLowerCase());
    if (!u || !bcrypt.compareSync(String(req.body.clave || ''), u.password_hash)) {
      limiteLogin.registrar(req.ip);
      return res.status(401).render('admin/login', { titulo: 'Ingresar', error: 'Usuario o contraseña incorrectos.', hayUsuarios });
    }
    limiteLogin.limpiar(req.ip);
    const volverA = req.session.volverA;
    req.session.regenerate((err) => {
      if (err) return res.redirect('/admin/login');
      req.session.userId = u.id;
      req.session.username = u.username;
      res.redirect(volverA && volverA.startsWith('/admin') ? volverA : '/admin');
    });
  });

  router.post('/salir', (req, res) => {
    req.session.destroy(() => res.redirect('/'));
  });

  router.use(requiereLogin);

  // Aviso de solicitudes nuevas en todas las páginas del panel
  const avisos = () => {
    const r = db.prepare("SELECT COUNT(*) n, MAX(id) ultima FROM solicitudes WHERE estado = 'nueva'").get();
    const ult = r.ultima ? db.prepare('SELECT id, nombre, marca, modelo FROM solicitudes WHERE id = ?').get(r.ultima) : null;
    return { nuevas: r.n, ultima: ult };
  };
  router.use((req, res, next) => { res.locals.avisos = avisos(); next(); });
  router.get('/api/avisos', (req, res) => res.json(avisos()));

  // ---------- Resumen ----------
  router.get('/', (req, res) => {
    res.render('admin/resumen', { titulo: 'Resumen', r: negocio.resumen(db, req.settings) });
  });

  // ---------- Autos ----------
  router.get('/autos', (req, res) => {
    const estado = opcion(req.query.estado, C.ESTADOS_AUTO);
    const q = texto(req.query.q, 60);
    const where = []; const params = [];
    if (estado) { where.push('estado = ?'); params.push(estado); } else if (req.query.estado !== 'todos') { where.push("estado != 'vendido'"); }
    if (q) { where.push('(marca LIKE ? OR modelo LIKE ? OR codigo LIKE ? OR placa LIKE ?)'); params.push(...Array(4).fill(`%${q}%`)); }
    const autos = db.prepare(`SELECT * FROM autos ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC`).all(...params)
      .map((a) => ({ ...negocio.enriquecerAuto(db, a), foto: negocio.fotoPrincipal(db, a.id) }));
    res.render('admin/autos', { titulo: 'Autos', autos, estado: estado || req.query.estado || '', q });
  });

  function leerAuto(b, tc) {
    const a = {
      marca: texto(b.marca, 40), modelo: texto(b.modelo, 60), anio: entero(b.anio), color: texto(b.color, 30),
      tipo: opcion(b.tipo, C.TIPOS), combustible: opcion(b.combustible, C.COMBUSTIBLES), transmision: opcion(b.transmision, C.TRANSMISIONES),
      kilometraje: entero(b.kilometraje), placa: texto(b.placa, 15), chasis: texto(b.chasis, 30), cilindrada: texto(b.cilindrada, 15),
      descripcion: texto(b.descripcion, 3000), estado: opcion(b.estado, C.ESTADOS_AUTO) || 'taller', destacado: b.destacado ? 1 : 0,
      compra_fecha: fecha(b.compra_fecha), compra_precio: decimal(b.compra_precio), compra_moneda: moneda(b.compra_moneda),
      compra_tc: decimal(b.compra_tc) || tc,
      vendedor_nombre: texto(b.vendedor_nombre, 80), vendedor_ci: texto(b.vendedor_ci, 20), vendedor_telefono: texto(b.vendedor_telefono, 20),
      compra_canal: opcion(b.compra_canal, C.CANALES),
      precio_publicado: decimal(b.precio_publicado), notas: texto(b.notas, 3000),
    };
    for (const k of Object.keys(C.DOCUMENTOS)) a[k] = b[k] ? 1 : 0;
    const errores = [];
    if (!a.marca) errores.push('Falta la marca.');
    if (!a.modelo) errores.push('Falta el modelo.');
    if (!a.compra_fecha) errores.push('Falta la fecha de compra.');
    if (a.compra_precio == null || a.compra_precio < 0) errores.push('Falta el precio de compra.');
    if (a.estado === 'vendido') { a.estado = 'venta'; errores.push('Para marcar como vendido usa el botón "Registrar venta".'); }
    if ((a.estado === 'venta' || a.estado === 'reservado') && !a.precio_publicado) errores.push('Para publicar el auto pon el precio de venta.');
    return { a, errores };
  }

  router.get('/autos/nuevo', (req, res) => {
    const desde = req.query.solicitud ? db.prepare('SELECT * FROM solicitudes WHERE id = ?').get(entero(req.query.solicitud)) : null;
    const auto = {
      estado: 'taller', compra_fecha: negocio.hoy(), compra_moneda: 'USD', compra_tc: req.settings.tipo_cambio_num,
      ...(desde ? {
        marca: desde.marca, modelo: desde.modelo, anio: desde.anio, kilometraje: desde.kilometraje,
        vendedor_nombre: desde.nombre, vendedor_telefono: desde.telefono, compra_canal: desde.canal, compra_precio: desde.oferta,
      } : {}),
    };
    res.render('admin/auto-form', { titulo: 'Registrar compra', auto, errores: [], solicitudId: desde ? desde.id : null });
  });

  router.post('/autos/nuevo', (req, res) => {
    const { a, errores } = leerAuto(req.body, req.settings.tipo_cambio_num);
    const solicitudId = entero(req.body.solicitud_id);
    if (errores.length) return res.status(400).render('admin/auto-form', { titulo: 'Registrar compra', auto: a, errores, solicitudId });
    const tx = db.transaction(() => {
      const cols = Object.keys(a);
      const r = db.prepare(`INSERT INTO autos (${cols.join(',')}) VALUES (${cols.map((c) => '@' + c).join(',')})`).run(a);
      const id = Number(r.lastInsertRowid);
      db.prepare('UPDATE autos SET codigo = ? WHERE id = ?').run('A-' + String(id).padStart(4, '0'), id);
      if (solicitudId) db.prepare("UPDATE solicitudes SET estado = 'comprado', auto_id = ? WHERE id = ?").run(id, solicitudId);
      return id;
    });
    const id = tx();
    aviso(req, 'ok', 'Auto registrado. Ahora agrega fotos y gastos.');
    res.redirect(`/admin/autos/${id}`);
  });

  function cargarAuto(req, res, next) {
    const a = db.prepare('SELECT * FROM autos WHERE id = ?').get(entero(req.params.id));
    if (!a) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese auto no existe.' });
    req.auto = a;
    next();
  }

  router.get('/autos/:id', cargarAuto, (req, res) => {
    const auto = negocio.enriquecerAuto(db, req.auto);
    const gastos = db.prepare('SELECT * FROM gastos WHERE auto_id = ? ORDER BY fecha DESC, id DESC').all(auto.id)
      .map((g) => ({ ...g, usd: aUsd(g.monto, g.moneda, g.tc) }));
    const fotos = db.prepare('SELECT * FROM fotos WHERE auto_id = ? ORDER BY orden, id').all(auto.id);
    const base = `${req.protocol}://${req.get('host')}`;
    const refs = db.prepare('SELECT * FROM precios_ref WHERE marca = ? COLLATE NOCASE AND modelo = ? COLLATE NOCASE ORDER BY fecha DESC LIMIT 10')
      .all(auto.marca, auto.modelo).map((p) => ({ ...p, usd: aUsd(p.precio, p.moneda, p.tc) }));
    res.render('admin/auto', {
      titulo: `${auto.codigo} ${auto.marca} ${auto.modelo}`,
      auto, gastos, fotos, refs, maxFotos: MAX_FOTOS, hoy: negocio.hoy(),
      urlPublica: `${base}/auto/${auto.codigo}`,
      compradores: auto.estado === 'vendido' ? [] : negocio.compradoresPara(db, auto),
      archivos: db.prepare('SELECT * FROM auto_documentos WHERE auto_id = ? ORDER BY id').all(auto.id),
    });
  });

  // Hoja con QR para el parabrisas (feria, local)
  router.get('/autos/:id/hoja', cargarAuto, async (req, res, next) => {
    try {
      const base = `${req.protocol}://${req.get('host')}`;
      const url = `${base}/auto/${req.auto.codigo}`;
      const wa = enlaceWhatsapp(req.settings.whatsapp, `Hola, vi el ${req.auto.marca} ${req.auto.modelo} ${req.auto.anio || ''} (código ${req.auto.codigo}). ¿Sigue disponible?`);
      const opciones = { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0f2742', light: '#ffffff' } };
      res.render('admin/hoja', {
        titulo: `Hoja ${req.auto.codigo}`, auto: { ...req.auto, verificado: negocio.papelesVerificados(req.auto) }, url,
        qrFicha: await QRCode.toString(url, opciones),
        qrWa: wa ? await QRCode.toString(wa, opciones) : null,
      });
    } catch (e) { next(e); }
  });

  // Contratos y recibos para imprimir
  const DOCUMENTOS_IMPRIMIR = {
    'contrato-venta': 'Documento privado de compraventa (venta)',
    'recibo-venta': 'Recibo de pago (venta)',
    'contrato-compra': 'Documento privado de compraventa (compra)',
    'recibo-compra': 'Recibo de pago (compra)',
  };
  router.get('/autos/:id/imprimir/:tipo', cargarAuto, (req, res, next) => {
    const tipo = req.params.tipo;
    if (!DOCUMENTOS_IMPRIMIR[tipo]) return next();
    const esVenta = tipo.endsWith('venta');
    const a = req.auto;
    if (esVenta && a.estado !== 'vendido') {
      aviso(req, 'error', 'Primero registra la venta para imprimir el contrato o el recibo de venta.');
      return res.redirect(`/admin/autos/${a.id}#venta`);
    }
    const negocioParte = { nombre: req.settings.titular_nombre || req.settings.marca_nombre, ci: req.settings.titular_ci };
    const otra = esVenta
      ? { nombre: a.comprador_nombre, ci: a.comprador_ci, telefono: a.comprador_telefono }
      : { nombre: a.vendedor_nombre, ci: a.vendedor_ci, telefono: a.vendedor_telefono };
    res.render('admin/imprimir', {
      titulo: DOCUMENTOS_IMPRIMIR[tipo], tipo, esVenta, esContrato: tipo.startsWith('contrato'), auto: a,
      vendedor: esVenta ? negocioParte : otra,
      comprador: esVenta ? otra : negocioParte,
      fecha: esVenta ? a.venta_fecha : a.compra_fecha,
      precio: esVenta ? a.venta_precio : a.compra_precio,
      moneda: esVenta ? a.venta_moneda : a.compra_moneda,
      faltaTitular: !req.settings.titular_nombre || !req.settings.titular_ci,
    });
  });

  // Fotos de documentos del auto (RUAT, CI, gravámenes…). Privadas: solo se ven en el panel.
  router.post('/autos/:id/archivos', cargarAuto, recibirFotos('archivos', 10), verificarCsrf, async (req, res, next) => {
    try {
      const nombres = await guardarFotos(req.files, dirs.documentos);
      const ins = db.prepare('INSERT INTO auto_documentos (auto_id, archivo, descripcion) VALUES (?, ?, ?)');
      for (const n of nombres) ins.run(req.auto.id, n, texto(req.body.descripcion, 100));
      aviso(req, nombres.length ? 'ok' : 'error', nombres.length ? `${nombres.length} documento(s) guardado(s).` : 'No se guardó ningún archivo. Sube fotos (JPG o PNG).');
      res.redirect(`/admin/autos/${req.auto.id}#archivos`);
    } catch (e) { next(e); }
  });

  router.get('/autos/:id/archivos/:archivo', cargarAuto, (req, res, next) => {
    const nombre = path.basename(req.params.archivo);
    const f = db.prepare("SELECT archivo FROM auto_documentos WHERE auto_id = ? AND (archivo = ? OR 'mini-' || archivo = ?)").get(req.auto.id, nombre, nombre);
    if (!f) return next();
    res.sendFile(path.join(dirs.documentos, nombre));
  });

  router.post('/autos/:id/archivos/:did/eliminar', cargarAuto, (req, res) => {
    const f = db.prepare('SELECT * FROM auto_documentos WHERE id = ? AND auto_id = ?').get(entero(req.params.did), req.auto.id);
    if (f) { db.prepare('DELETE FROM auto_documentos WHERE id = ?').run(f.id); borrarFoto(dirs.documentos, f.archivo); }
    res.redirect(`/admin/autos/${req.auto.id}#archivos`);
  });

  router.get('/autos/:id/imagen/:formato', cargarAuto, async (req, res, next) => {
    try {
      const formato = req.params.formato;
      if (!FORMATOS[formato]) return next();
      const img = await generarImagen(req.auto, req.settings, formato, rutaFotoPrincipal(db, dirs.autos, req.auto.id));
      res.type('jpeg');
      if (req.query.descargar) {
        const nombre = `${req.auto.codigo}-${req.auto.marca}-${req.auto.modelo}-${formato}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
        res.attachment(nombre + '.jpg');
      }
      res.send(img);
    } catch (e) { next(e); }
  });

  router.get('/autos/:id/editar', cargarAuto, (req, res) => {
    res.render('admin/auto-form', { titulo: 'Editar auto', auto: req.auto, errores: [], solicitudId: null });
  });

  router.post('/autos/:id/editar', cargarAuto, (req, res) => {
    const { a, errores } = leerAuto(req.body, req.settings.tipo_cambio_num);
    if (req.auto.estado === 'vendido') {
      a.estado = 'vendido';
      const i = errores.indexOf('Para marcar como vendido usa el botón "Registrar venta".');
      if (i >= 0) errores.splice(i, 1);
    }
    if (errores.length) return res.status(400).render('admin/auto-form', { titulo: 'Editar auto', auto: { ...a, id: req.auto.id, codigo: req.auto.codigo }, errores, solicitudId: null });
    const cols = Object.keys(a);
    db.prepare(`UPDATE autos SET ${cols.map((c) => `${c} = @${c}`).join(', ')}, updated_at = datetime('now') WHERE id = @id`).run({ ...a, id: req.auto.id });
    aviso(req, 'ok', 'Cambios guardados.');
    res.redirect(`/admin/autos/${req.auto.id}`);
  });

  router.post('/autos/:id/estado', cargarAuto, (req, res) => {
    const estado = opcion(req.body.estado, C.ESTADOS_AUTO);
    if (!estado || estado === 'vendido' || req.auto.estado === 'vendido') {
      aviso(req, 'error', 'Cambio de estado no válido.');
    } else if ((estado === 'venta' || estado === 'reservado') && !req.auto.precio_publicado) {
      aviso(req, 'error', 'Primero pon el precio de venta (Editar).');
    } else {
      db.prepare("UPDATE autos SET estado = ?, updated_at = datetime('now') WHERE id = ?").run(estado, req.auto.id);
      aviso(req, 'ok', `Estado cambiado a "${C.ESTADOS_AUTO[estado]}".`);
    }
    res.redirect(`/admin/autos/${req.auto.id}`);
  });

  router.post('/autos/:id/documentos', cargarAuto, (req, res) => {
    const sets = Object.keys(C.DOCUMENTOS).map((k) => `${k} = ${req.body[k] ? 1 : 0}`).join(', ');
    db.prepare(`UPDATE autos SET ${sets}, updated_at = datetime('now') WHERE id = ?`).run(req.auto.id);
    aviso(req, 'ok', 'Revisión de papeles guardada.');
    res.redirect(`/admin/autos/${req.auto.id}#papeles`);
  });

  router.post('/autos/:id/vender', cargarAuto, (req, res) => {
    const b = req.body;
    const v = {
      venta_fecha: fecha(b.venta_fecha), venta_precio: decimal(b.venta_precio), venta_moneda: moneda(b.venta_moneda),
      venta_tc: decimal(b.venta_tc) || req.settings.tipo_cambio_num,
      comprador_nombre: texto(b.comprador_nombre, 80), comprador_ci: texto(b.comprador_ci, 20),
      comprador_telefono: texto(b.comprador_telefono, 20), venta_canal: opcion(b.venta_canal, C.CANALES),
    };
    if (!v.venta_fecha || v.venta_precio == null || v.venta_precio <= 0) {
      aviso(req, 'error', 'Para registrar la venta pon la fecha y el precio.');
      return res.redirect(`/admin/autos/${req.auto.id}#venta`);
    }
    const cols = Object.keys(v);
    db.prepare(`UPDATE autos SET ${cols.map((c) => `${c} = @${c}`).join(', ')}, estado = 'vendido', updated_at = datetime('now') WHERE id = @id`).run({ ...v, id: req.auto.id });
    const a = negocio.enriquecerAuto(db, db.prepare('SELECT * FROM autos WHERE id = ?').get(req.auto.id));
    aviso(req, 'ok', `Venta registrada. Ganancia: $us ${Math.round(a.gananciaUsd).toLocaleString('es-BO')} en ${a.dias} días.`);
    res.redirect(`/admin/autos/${req.auto.id}`);
  });

  router.post('/autos/:id/anular-venta', cargarAuto, (req, res) => {
    db.prepare(`UPDATE autos SET estado = 'venta', venta_fecha = NULL, venta_precio = NULL, venta_moneda = NULL, venta_tc = NULL,
      comprador_nombre = NULL, comprador_ci = NULL, comprador_telefono = NULL, venta_canal = NULL, updated_at = datetime('now') WHERE id = ?`).run(req.auto.id);
    aviso(req, 'ok', 'Venta anulada. El auto volvió a "A la venta".');
    res.redirect(`/admin/autos/${req.auto.id}`);
  });

  router.post('/autos/:id/eliminar', cargarAuto, (req, res) => {
    if (req.body.confirmar !== req.auto.codigo) {
      aviso(req, 'error', `Para eliminar escribe el código ${req.auto.codigo}.`);
      return res.redirect(`/admin/autos/${req.auto.id}`);
    }
    const fotos = db.prepare('SELECT archivo FROM fotos WHERE auto_id = ?').all(req.auto.id);
    db.prepare('DELETE FROM autos WHERE id = ?').run(req.auto.id);
    for (const f of fotos) borrarFoto(dirs.autos, f.archivo);
    aviso(req, 'ok', `Auto ${req.auto.codigo} eliminado.`);
    res.redirect('/admin/autos');
  });

  // Gastos
  router.post('/autos/:id/gastos', cargarAuto, (req, res) => {
    const g = {
      auto_id: req.auto.id, fecha: fecha(req.body.fecha) || negocio.hoy(), categoria: opcion(req.body.categoria, C.CATEGORIAS_GASTO) || 'otro',
      concepto: texto(req.body.concepto, 200), monto: decimal(req.body.monto), moneda: moneda(req.body.moneda),
      tc: decimal(req.body.tc) || req.settings.tipo_cambio_num,
    };
    if (g.monto == null || g.monto <= 0) aviso(req, 'error', 'Pon el monto del gasto.');
    else {
      db.prepare('INSERT INTO gastos (auto_id, fecha, categoria, concepto, monto, moneda, tc) VALUES (@auto_id, @fecha, @categoria, @concepto, @monto, @moneda, @tc)').run(g);
      aviso(req, 'ok', 'Gasto agregado.');
    }
    res.redirect(`/admin/autos/${req.auto.id}#gastos`);
  });

  router.post('/autos/:id/gastos/:gid/eliminar', cargarAuto, (req, res) => {
    db.prepare('DELETE FROM gastos WHERE id = ? AND auto_id = ?').run(entero(req.params.gid), req.auto.id);
    aviso(req, 'ok', 'Gasto eliminado.');
    res.redirect(`/admin/autos/${req.auto.id}#gastos`);
  });

  // Fotos
  router.post('/autos/:id/fotos', cargarAuto, recibirFotos('fotos'), verificarCsrf, async (req, res, next) => {
    try {
      const actuales = db.prepare('SELECT COUNT(*) n, COALESCE(MAX(orden), 0) m FROM fotos WHERE auto_id = ?').get(req.auto.id);
      const disponibles = Math.max(0, MAX_FOTOS - actuales.n);
      const nombres = await guardarFotos((req.files || []).slice(0, disponibles), dirs.autos);
      const ins = db.prepare('INSERT INTO fotos (auto_id, archivo, orden) VALUES (?, ?, ?)');
      nombres.forEach((n, i) => ins.run(req.auto.id, n, actuales.m + i + 1));
      const omitidas = (req.files || []).length - nombres.length;
      aviso(req, nombres.length ? 'ok' : 'error',
        nombres.length ? `${nombres.length} foto(s) agregada(s).${omitidas ? ` ${omitidas} no se pudieron agregar (máximo ${MAX_FOTOS}).` : ''}` : 'No se agregó ninguna foto.');
      res.redirect(`/admin/autos/${req.auto.id}#fotos`);
    } catch (e) { next(e); }
  });

  router.post('/autos/:id/fotos/:fid/principal', cargarAuto, (req, res) => {
    const fid = entero(req.params.fid);
    const tx = db.transaction(() => {
      const fotos = db.prepare('SELECT id FROM fotos WHERE auto_id = ? ORDER BY orden, id').all(req.auto.id);
      const orden = [fid, ...fotos.map((f) => f.id).filter((id) => id !== fid)];
      const upd = db.prepare('UPDATE fotos SET orden = ? WHERE id = ? AND auto_id = ?');
      orden.forEach((id, i) => upd.run(i, id, req.auto.id));
    });
    tx();
    res.redirect(`/admin/autos/${req.auto.id}#fotos`);
  });

  router.post('/autos/:id/fotos/:fid/eliminar', cargarAuto, (req, res) => {
    const f = db.prepare('SELECT * FROM fotos WHERE id = ? AND auto_id = ?').get(entero(req.params.fid), req.auto.id);
    if (f) {
      db.prepare('DELETE FROM fotos WHERE id = ?').run(f.id);
      borrarFoto(dirs.autos, f.archivo);
    }
    res.redirect(`/admin/autos/${req.auto.id}#fotos`);
  });

  // ---------- Compradores en espera ----------
  function leerComprador(b) {
    return {
      nombre: texto(b.nombre, 80), telefono: texto(b.telefono, 20), marca: texto(b.marca, 40), modelo: texto(b.modelo, 40),
      tipo: opcion(b.tipo, C.TIPOS), combustible: opcion(b.combustible, C.COMBUSTIBLES), anio_min: entero(b.anio_min),
      precio_max: decimal(b.precio_max), notas: texto(b.notas, 500), canal: opcion(b.canal, C.CANALES),
    };
  }

  router.get('/compradores', (req, res) => {
    const estado = opcion(req.query.estado, C.ESTADOS_COMPRADOR) || 'activo';
    const compradores = db.prepare('SELECT * FROM compradores WHERE estado = ? ORDER BY id DESC').all(estado)
      .map((c) => ({ ...c, autos: negocio.autosPara(db, c) }));
    res.render('admin/compradores', { titulo: 'Compradores en espera', compradores, estado });
  });

  router.get('/compradores/nuevo', (req, res) => {
    res.render('admin/comprador-form', { titulo: 'Anotar comprador', c: {}, error: null });
  });

  router.post('/compradores/nuevo', (req, res) => {
    const c = leerComprador(req.body);
    if (!c.nombre || !c.telefono) return res.status(400).render('admin/comprador-form', { titulo: 'Anotar comprador', c, error: 'Pon el nombre y el celular.' });
    const r = db.prepare(`INSERT INTO compradores (nombre, telefono, marca, modelo, tipo, combustible, anio_min, precio_max, notas, canal)
      VALUES (@nombre, @telefono, @marca, @modelo, @tipo, @combustible, @anio_min, @precio_max, @notas, @canal)`).run(c);
    aviso(req, 'ok', 'Comprador anotado. Te mostraremos los autos que le sirvan.');
    res.redirect(`/admin/compradores/${r.lastInsertRowid}`);
  });

  router.get('/compradores/:id', (req, res) => {
    const c = db.prepare('SELECT * FROM compradores WHERE id = ?').get(entero(req.params.id));
    if (!c) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese comprador no existe.' });
    const base = `${req.protocol}://${req.get('host')}`;
    res.render('admin/comprador', { titulo: c.nombre, c, autos: negocio.autosPara(db, c), base });
  });

  router.post('/compradores/:id', (req, res) => {
    const id = entero(req.params.id);
    const c = leerComprador(req.body);
    if (!c.nombre || !c.telefono) { aviso(req, 'error', 'Pon el nombre y el celular.'); return res.redirect(`/admin/compradores/${id}`); }
    db.prepare(`UPDATE compradores SET nombre=@nombre, telefono=@telefono, marca=@marca, modelo=@modelo, tipo=@tipo, combustible=@combustible,
      anio_min=@anio_min, precio_max=@precio_max, notas=@notas, canal=@canal, estado=@estado WHERE id=@id`)
      .run({ ...c, estado: opcion(req.body.estado, C.ESTADOS_COMPRADOR) || 'activo', id });
    aviso(req, 'ok', 'Guardado.');
    res.redirect(`/admin/compradores/${id}`);
  });

  // ---------- Solicitudes (gente que quiere vender su auto) ----------
  router.get('/solicitudes', (req, res) => {
    const estado = opcion(req.query.estado, C.ESTADOS_SOLICITUD);
    const rows = estado
      ? db.prepare('SELECT * FROM solicitudes WHERE estado = ? ORDER BY id DESC').all(estado)
      : db.prepare("SELECT * FROM solicitudes WHERE estado NOT IN ('comprado','descartado') ORDER BY id DESC").all();
    res.render('admin/solicitudes', { titulo: 'Solicitudes de venta', solicitudes: rows, estado });
  });

  router.get('/solicitudes/nueva', (req, res) => {
    res.render('admin/solicitud-form', { titulo: 'Nueva solicitud', sol: {}, error: null });
  });

  router.post('/solicitudes/nueva', (req, res) => {
    const b = req.body;
    const sol = {
      nombre: texto(b.nombre, 80), telefono: texto(b.telefono, 20), marca: texto(b.marca, 40), modelo: texto(b.modelo, 40),
      anio: entero(b.anio), kilometraje: entero(b.kilometraje), estado_auto: opcion(b.estado_auto, C.ESTADOS_AUTO_CLIENTE),
      precio_esperado: decimal(b.precio_esperado), mensaje: texto(b.mensaje, 1000), canal: opcion(b.canal, C.CANALES),
    };
    if (!sol.nombre || !sol.telefono) {
      return res.status(400).render('admin/solicitud-form', { titulo: 'Nueva solicitud', sol, error: 'Pon al menos el nombre y el teléfono.' });
    }
    const r = db.prepare(`INSERT INTO solicitudes (nombre, telefono, marca, modelo, anio, kilometraje, estado_auto, precio_esperado, mensaje, canal)
      VALUES (@nombre, @telefono, @marca, @modelo, @anio, @kilometraje, @estado_auto, @precio_esperado, @mensaje, @canal)`).run(sol);
    res.redirect(`/admin/solicitudes/${r.lastInsertRowid}`);
  });

  router.get('/solicitudes/:id', (req, res) => {
    const sol = db.prepare('SELECT * FROM solicitudes WHERE id = ?').get(entero(req.params.id));
    if (!sol) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Esa solicitud no existe.' });
    const fotos = db.prepare('SELECT * FROM solicitud_fotos WHERE solicitud_id = ?').all(sol.id);
    const refs = sol.marca ? db.prepare('SELECT * FROM precios_ref WHERE marca = ? COLLATE NOCASE AND (? IS NULL OR modelo = ? COLLATE NOCASE) ORDER BY fecha DESC LIMIT 10')
      .all(sol.marca, sol.modelo, sol.modelo).map((p) => ({ ...p, usd: aUsd(p.precio, p.moneda, p.tc) })) : [];
    res.render('admin/solicitud', { titulo: `Solicitud de ${sol.nombre}`, sol, fotos, refs });
  });

  router.post('/solicitudes/:id', (req, res) => {
    const id = entero(req.params.id);
    db.prepare('UPDATE solicitudes SET estado = ?, oferta = ?, notas = ? WHERE id = ?').run(
      opcion(req.body.estado, C.ESTADOS_SOLICITUD) || 'nueva', decimal(req.body.oferta), texto(req.body.notas, 2000), id,
    );
    aviso(req, 'ok', 'Solicitud actualizada.');
    res.redirect(`/admin/solicitudes/${id}`);
  });

  router.get('/solicitudes/:id/foto/:archivo', (req, res, next) => {
    const f = db.prepare('SELECT archivo FROM solicitud_fotos WHERE solicitud_id = ? AND (archivo = ? OR ? = \'mini-\' || archivo)')
      .get(entero(req.params.id), req.params.archivo, req.params.archivo);
    if (!f) return next();
    res.sendFile(path.join(dirs.solicitudes, path.basename(req.params.archivo)));
  });

  // ---------- Caja ----------
  router.get('/caja', (req, res) => {
    const desde = fecha(req.query.desde); const hasta = fecha(req.query.hasta);
    res.render('admin/caja', {
      titulo: 'Caja', resumen: negocio.caja(db), items: negocio.libroCaja(db, { desde, hasta }), desde, hasta, hoy: negocio.hoy(),
    });
  });

  router.post('/caja', (req, res) => {
    const m = {
      fecha: fecha(req.body.fecha) || negocio.hoy(), tipo: req.body.tipo === 'ingreso' ? 'ingreso' : 'egreso',
      categoria: opcion(req.body.categoria, C.CATEGORIAS_MOVIMIENTO) || 'otro', concepto: texto(req.body.concepto, 200),
      monto: decimal(req.body.monto), moneda: moneda(req.body.moneda), tc: decimal(req.body.tc) || req.settings.tipo_cambio_num,
    };
    if (m.monto == null || m.monto <= 0) aviso(req, 'error', 'Pon el monto.');
    else {
      db.prepare('INSERT INTO movimientos (fecha, tipo, categoria, concepto, monto, moneda, tc) VALUES (@fecha, @tipo, @categoria, @concepto, @monto, @moneda, @tc)').run(m);
      aviso(req, 'ok', 'Movimiento registrado.');
    }
    res.redirect('/admin/caja');
  });

  router.post('/caja/:id/eliminar', (req, res) => {
    db.prepare('DELETE FROM movimientos WHERE id = ?').run(entero(req.params.id));
    aviso(req, 'ok', 'Movimiento eliminado.');
    res.redirect('/admin/caja');
  });

  // ---------- Precios de referencia del mercado ----------
  router.get('/precios', (req, res) => {
    const q = texto(req.query.q, 60);
    const rows = (q
      ? db.prepare('SELECT * FROM precios_ref WHERE marca LIKE ? OR modelo LIKE ? ORDER BY fecha DESC, id DESC').all(`%${q}%`, `%${q}%`)
      : db.prepare('SELECT * FROM precios_ref ORDER BY fecha DESC, id DESC LIMIT 300').all())
      .map((p) => ({ ...p, usd: aUsd(p.precio, p.moneda, p.tc) }));
    const grupos = {};
    for (const p of rows) {
      const k = `${p.marca} ${p.modelo}`.toUpperCase();
      (grupos[k] = grupos[k] || []).push(p);
    }
    const resumenModelos = Object.entries(grupos).map(([modelo, ps]) => ({
      modelo, n: ps.length,
      promedio: ps.reduce((s, p) => s + p.usd, 0) / ps.length,
      min: Math.min(...ps.map((p) => p.usd)), max: Math.max(...ps.map((p) => p.usd)),
      rapidos: ps.filter((p) => p.vendido_rapido).length,
    })).sort((a, b) => b.n - a.n);
    res.render('admin/precios', { titulo: 'Precios del mercado', precios: rows, resumenModelos, q, hoy: negocio.hoy() });
  });

  router.post('/precios', (req, res) => {
    const p = {
      fecha: fecha(req.body.fecha) || negocio.hoy(), marca: texto(req.body.marca, 40), modelo: texto(req.body.modelo, 60),
      anio: entero(req.body.anio), kilometraje: entero(req.body.kilometraje), precio: decimal(req.body.precio),
      moneda: moneda(req.body.moneda), tc: req.settings.tipo_cambio_num, fuente: opcion(req.body.fuente, C.FUENTES_PRECIO),
      vendido_rapido: req.body.vendido_rapido ? 1 : 0, notas: texto(req.body.notas, 300),
    };
    if (!p.marca || !p.modelo || p.precio == null) aviso(req, 'error', 'Pon marca, modelo y precio.');
    else {
      db.prepare(`INSERT INTO precios_ref (fecha, marca, modelo, anio, kilometraje, precio, moneda, tc, fuente, vendido_rapido, notas)
        VALUES (@fecha, @marca, @modelo, @anio, @kilometraje, @precio, @moneda, @tc, @fuente, @vendido_rapido, @notas)`).run(p);
      aviso(req, 'ok', 'Precio anotado.');
    }
    res.redirect('/admin/precios');
  });

  router.post('/precios/:id/eliminar', (req, res) => {
    db.prepare('DELETE FROM precios_ref WHERE id = ?').run(entero(req.params.id));
    res.redirect('/admin/precios');
  });

  // ---------- Configuración ----------
  router.get('/configuracion', (req, res) => {
    const usuarios = db.prepare('SELECT id, username, created_at FROM users ORDER BY id').all();
    res.render('admin/configuracion', { titulo: 'Configuración', usuarios });
  });

  router.post('/configuracion', (req, res) => {
    const tc = decimal(req.body.tipo_cambio);
    if (!tc || tc <= 0) { aviso(req, 'error', 'El tipo de cambio no es válido.'); return res.redirect('/admin/configuracion'); }
    const url = (u) => (/^https?:\/\/[^\s"'<>]+$/i.test(String(u || '').trim()) ? String(u).trim() : '');
    saveSettings(db, {
      ...req.body, tipo_cambio: String(tc), facebook_url: url(req.body.facebook_url), tiktok_url: url(req.body.tiktok_url),
      dias_alerta: String(entero(req.body.dias_alerta) || 45), marca_nombre: texto(req.body.marca_nombre, 60) || 'AutoContado',
    });
    aviso(req, 'ok', 'Configuración guardada.');
    res.redirect('/admin/configuracion');
  });

  router.post('/usuarios', (req, res) => {
    const usuario = String(req.body.usuario || '').trim().toLowerCase();
    const clave = String(req.body.clave || '');
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario) || clave.length < 8) {
      aviso(req, 'error', 'Usuario de 3 a 30 letras/números y contraseña de al menos 8 caracteres.');
    } else if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(usuario)) {
      aviso(req, 'error', 'Ese usuario ya existe.');
    } else {
      db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(usuario, bcrypt.hashSync(clave, 10));
      aviso(req, 'ok', `Usuario "${usuario}" creado.`);
    }
    res.redirect('/admin/configuracion#usuarios');
  });

  router.post('/clave', (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
    const nueva = String(req.body.nueva || '');
    if (!u || !bcrypt.compareSync(String(req.body.actual || ''), u.password_hash)) aviso(req, 'error', 'La contraseña actual no es correcta.');
    else if (nueva.length < 8) aviso(req, 'error', 'La nueva contraseña debe tener al menos 8 caracteres.');
    else {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(nueva, 10), u.id);
      aviso(req, 'ok', 'Contraseña cambiada.');
    }
    res.redirect('/admin/configuracion#usuarios');
  });

  return router;
};
