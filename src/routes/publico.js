'use strict';
const express = require('express');
const { listarAutosPublicos, marcasPublicas, papelesVerificados } = require('../negocio');
const { recibirFotos, guardarFotos } = require('../imagenes');
const { verificarCsrf, limitador } = require('../seguridad');
const { ESTADOS_PUBLICOS, CANALES, ESTADOS_AUTO_CLIENTE, TIPOS, COMBUSTIBLES } = require('../catalogos');

const texto = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const entero = (v) => { const n = parseInt(String(v ?? '').replace(/\D/g, ''), 10); return Number.isFinite(n) ? n : null; };

module.exports = function rutasPublicas(db, dirs) {
  const router = express.Router();
  const limiteFormulario = limitador({ max: 5, ventanaMs: 60 * 60 * 1000 });

  router.get('/', (req, res) => {
    const filtros = {
      q: texto(req.query.q, 60),
      marca: texto(req.query.marca, 60),
      tipo: texto(req.query.tipo, 30),
      combustible: texto(req.query.combustible, 30),
      precio_max: texto(req.query.precio_max, 12),
      orden: texto(req.query.orden, 20),
    };
    res.render('public/catalogo', {
      titulo: null,
      autos: listarAutosPublicos(db, filtros),
      marcas: marcasPublicas(db),
      filtros,
    });
  });

  router.get('/auto/:codigo', (req, res, next) => {
    const auto = db.prepare('SELECT * FROM autos WHERE codigo = ?').get(texto(req.params.codigo, 20).toUpperCase());
    if (!auto || !ESTADOS_PUBLICOS.includes(auto.estado)) return next();
    // Contar la visita (no cuenta al dueño ni a los robots que arman vistas previas de links)
    const ua = req.get('user-agent') || '';
    if (!req.session.userId && ua && !/bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|slack|curl|wget/i.test(ua)) {
      db.prepare('UPDATE autos SET visitas = visitas + 1 WHERE id = ?').run(auto.id);
    }
    const fotos = db.prepare('SELECT archivo FROM fotos WHERE auto_id = ? ORDER BY orden, id').all(auto.id);
    const base = `${req.protocol}://${req.get('host')}`;
    res.render('public/auto', {
      titulo: `${auto.marca} ${auto.modelo} ${auto.anio || ''}`.trim(),
      auto: { ...auto, verificado: papelesVerificados(auto) },
      fotos,
      urlAuto: `${base}/auto/${auto.codigo}`,
      ogImagen: fotos[0] ? `${base}/fotos/${fotos[0].archivo}` : null,
    });
  });

  router.get('/vender', (req, res) => {
    res.render('public/vender', { titulo: 'Vende tu auto al contado', datos: {}, error: null });
  });

  router.post('/vender', recibirFotos('fotos', 6), verificarCsrf, async (req, res, next) => {
    try {
      const b = req.body;
      // Campo trampa: los robots lo llenan, las personas no lo ven.
      if (b.sitio_web) return res.redirect('/vender/gracias');
      const datos = {
        nombre: texto(b.nombre, 80),
        telefono: texto(b.telefono, 20),
        marca: texto(b.marca, 40),
        modelo: texto(b.modelo, 40),
        anio: entero(b.anio),
        kilometraje: entero(b.kilometraje),
        estado_auto: ESTADOS_AUTO_CLIENTE[b.estado_auto] ? b.estado_auto : null,
        precio_esperado: entero(b.precio_esperado),
        mensaje: texto(b.mensaje, 1000),
        canal: CANALES[b.canal] ? b.canal : null,
      };
      const telefonoValido = datos.telefono.replace(/\D/g, '').length >= 7;
      if (!datos.nombre || !telefonoValido || !datos.marca) {
        return res.status(400).render('public/vender', {
          titulo: 'Vende tu auto al contado', datos,
          error: 'Completa tu nombre, un número de celular válido y la marca del auto.',
        });
      }
      if (limiteFormulario.excedido(req.ip)) {
        return res.status(429).render('error', { titulo: 'Demasiados envíos', mensaje: 'Ya recibimos tus datos. Si necesitas algo más, escríbenos por WhatsApp.' });
      }
      limiteFormulario.registrar(req.ip);
      const r = db.prepare(`INSERT INTO solicitudes (nombre, telefono, marca, modelo, anio, kilometraje, estado_auto, precio_esperado, mensaje, canal)
        VALUES (@nombre, @telefono, @marca, @modelo, @anio, @kilometraje, @estado_auto, @precio_esperado, @mensaje, @canal)`).run(datos);
      const nombres = await guardarFotos(req.files, dirs.solicitudes);
      const ins = db.prepare('INSERT INTO solicitud_fotos (solicitud_id, archivo) VALUES (?, ?)');
      for (const n of nombres) ins.run(r.lastInsertRowid, n);
      res.redirect('/vender/gracias');
    } catch (e) { next(e); }
  });

  router.get('/vender/gracias', (req, res) => {
    res.render('public/gracias', { titulo: '¡Recibimos tus datos!' });
  });

  // "Te avisamos cuando llegue el auto que buscas"
  router.get('/buscar', (req, res) => {
    res.render('public/buscar', { titulo: 'Te avisamos cuando llegue tu auto', datos: { marca: texto(req.query.marca, 40) }, error: null });
  });

  router.post('/buscar', (req, res) => {
    const b = req.body;
    if (b.sitio_web) return res.redirect('/buscar/gracias');
    const datos = {
      nombre: texto(b.nombre, 80), telefono: texto(b.telefono, 20), marca: texto(b.marca, 40) || null, modelo: texto(b.modelo, 40) || null,
      tipo: TIPOS[b.tipo] ? b.tipo : null, combustible: COMBUSTIBLES[b.combustible] ? b.combustible : null,
      anio_min: entero(b.anio_min), precio_max: entero(b.precio_max), notas: texto(b.notas, 500) || null,
      canal: CANALES[b.canal] ? b.canal : 'web',
    };
    if (!datos.nombre || datos.telefono.replace(/\D/g, '').length < 7) {
      return res.status(400).render('public/buscar', { titulo: 'Te avisamos cuando llegue tu auto', datos, error: 'Pon tu nombre y un número de celular válido.' });
    }
    if (limiteFormulario.excedido(req.ip)) {
      return res.status(429).render('error', { titulo: 'Demasiados envíos', mensaje: 'Ya recibimos tus datos. Si necesitas algo más, escríbenos por WhatsApp.' });
    }
    limiteFormulario.registrar(req.ip);
    db.prepare(`INSERT INTO compradores (nombre, telefono, marca, modelo, tipo, combustible, anio_min, precio_max, notas, canal)
      VALUES (@nombre, @telefono, @marca, @modelo, @tipo, @combustible, @anio_min, @precio_max, @notas, @canal)`).run(datos);
    res.redirect('/buscar/gracias');
  });

  router.get('/buscar/gracias', (req, res) => {
    res.render('public/gracias', { titulo: '¡Listo!', mensajeGracias: 'Te escribiremos por WhatsApp apenas tengamos un auto como el que buscas.' });
  });

  // Para que el hosting sepa que el sistema está funcionando
  router.get('/salud', (req, res) => {
    db.prepare('SELECT 1').get();
    res.json({ ok: true });
  });

  router.get('/robots.txt', (req, res) => res.type('text').send('User-agent: *\nDisallow: /admin\n'));

  return router;
};
