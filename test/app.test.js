'use strict';
const { test, before } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const sharp = require('sharp');

const { createApp } = require('../src/app');
const { openDb } = require('../src/db');
const { crearUsuario } = require('../src/usuarios');
const negocio = require('../src/negocio');

let app; let db; let dir;

function csrfDe(html) {
  const m = html.match(/name="_csrf" value="([^"]+)"/);
  assert.ok(m, 'el formulario debe tener token');
  return m[1];
}

async function loginAgent() {
  const agent = request.agent(app);
  const page = await agent.get('/admin/login');
  const r = await agent.post('/admin/login').type('form').send({ _csrf: csrfDe(page.text), usuario: 'dueno', clave: 'clave-segura-1' });
  assert.strictEqual(r.status, 302);
  assert.strictEqual(r.headers.location, '/admin');
  return agent;
}

async function tokenAdmin(agent) {
  return csrfDe((await agent.get('/admin/caja')).text);
}

before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autoventa-test-'));
  db = openDb(path.join(dir, 'test.db'));
  crearUsuario(db, 'dueno', 'clave-segura-1');
  app = createApp({ db, dataDir: dir, sessionSecret: 'test' });
});

test('cálculos: costo, ganancia y conversión de bolivianos', () => {
  const r = db.prepare(`INSERT INTO autos (marca, modelo, estado, compra_fecha, compra_precio, compra_moneda, compra_tc, precio_publicado, venta_fecha, venta_precio, venta_moneda, venta_tc)
    VALUES ('Calc', 'Uno', 'vendido', '2026-01-01', 10000, 'USD', 10, 12000, '2026-01-21', 119000, 'BOB', 10)`).run();
  db.prepare("INSERT INTO gastos (auto_id, fecha, categoria, monto, moneda, tc) VALUES (?, '2026-01-02', 'mecanica', 1000, 'BOB', 10)").run(r.lastInsertRowid);
  db.prepare("INSERT INTO gastos (auto_id, fecha, categoria, monto, moneda, tc) VALUES (?, '2026-01-03', 'llantas', 200, 'USD', 10)").run(r.lastInsertRowid);
  const a = negocio.enriquecerAuto(db, db.prepare('SELECT * FROM autos WHERE id = ?').get(r.lastInsertRowid));
  assert.strictEqual(a.gastosUsd, 300);
  assert.strictEqual(a.costoUsd, 10300);
  assert.strictEqual(a.ventaUsd, 11900);
  assert.strictEqual(a.gananciaUsd, 1600);
  assert.strictEqual(a.dias, 20);
  assert.strictEqual(negocio.precioMaximoCompra(12000, 800, 1000), 10200);
  db.prepare('DELETE FROM autos WHERE id = ?').run(r.lastInsertRowid);
});

test('el panel pide inicio de sesión', async () => {
  const r = await request(app).get('/admin/autos');
  assert.strictEqual(r.status, 302);
  assert.strictEqual(r.headers.location, '/admin/login');
});

test('contraseña incorrecta no entra', async () => {
  const agent = request.agent(app);
  const page = await agent.get('/admin/login');
  const r = await agent.post('/admin/login').type('form').send({ _csrf: csrfDe(page.text), usuario: 'dueno', clave: 'mala' });
  assert.strictEqual(r.status, 401);
});

test('formularios sin token son rechazados', async () => {
  const agent = await loginAgent();
  const r = await agent.post('/admin/caja').type('form').send({ tipo: 'ingreso', monto: '100' });
  assert.strictEqual(r.status, 403);
});

test('flujo completo: comprar, gastar, publicar, vender y ver la caja', async () => {
  const agent = await loginAgent();
  const t = await tokenAdmin(agent);

  await agent.post('/admin/caja').type('form').send({ _csrf: t, fecha: '2026-02-01', tipo: 'ingreso', categoria: 'aporte', monto: '20000', moneda: 'USD' }).expect(302);

  // No se puede publicar sin precio de venta
  let r = await agent.post('/admin/autos/nuevo').type('form').send({ _csrf: t, marca: 'Toyota', modelo: 'Noah', compra_fecha: '2026-02-02', compra_precio: '9000', compra_moneda: 'USD', estado: 'venta' });
  assert.strictEqual(r.status, 400);
  assert.match(r.text, /pon el precio de venta/);

  r = await agent.post('/admin/autos/nuevo').type('form').send({
    _csrf: t, marca: 'Toyota', modelo: 'Noah', anio: '2008', compra_fecha: '2026-02-02', compra_precio: '9000', compra_moneda: 'USD', compra_tc: '11.9',
    estado: 'taller', compra_canal: 'tiktok', precio_publicado: '11500',
  });
  assert.strictEqual(r.status, 302);
  const id = Number(r.headers.location.split('/').pop());
  const auto = db.prepare('SELECT * FROM autos WHERE id = ?').get(id);
  assert.strictEqual(auto.codigo, 'A-' + String(id).padStart(4, '0'));

  // En taller no aparece en el catálogo
  assert.strictEqual((await request(app).get(`/auto/${auto.codigo}`)).status, 404);

  await agent.post(`/admin/autos/${id}/gastos`).type('form').send({ _csrf: t, fecha: '2026-02-03', categoria: 'mecanica', monto: '1190', moneda: 'BOB', tc: '11.9' }).expect(302);
  await agent.post(`/admin/autos/${id}/estado`).type('form').send({ _csrf: t, estado: 'venta' }).expect(302);

  // Ahora sí aparece, sin sello porque faltan papeles
  let pub = await request(app).get(`/auto/${auto.codigo}`);
  assert.strictEqual(pub.status, 200);
  assert.doesNotMatch(pub.text, /✔ Papeles verificados/);
  assert.match((await request(app).get('/')).text, new RegExp(auto.codigo));

  await agent.post(`/admin/autos/${id}/documentos`).type('form')
    .send({ _csrf: t, doc_ruat: '1', doc_gravamenes: '1', doc_robo: '1', doc_infracciones: '1', doc_impuestos: '1' }).expect(302);
  pub = await request(app).get(`/auto/${auto.codigo}`);
  assert.match(pub.text, /✔ Papeles verificados/);

  r = await agent.post(`/admin/autos/${id}/vender`).type('form')
    .send({ _csrf: t, venta_fecha: '2026-02-20', venta_precio: '11300', venta_moneda: 'USD', venta_tc: '11.9', venta_canal: 'marketplace' });
  assert.strictEqual(r.status, 302);
  const vendido = negocio.enriquecerAuto(db, db.prepare('SELECT * FROM autos WHERE id = ?').get(id));
  assert.strictEqual(vendido.estado, 'vendido');
  assert.strictEqual(Math.round(vendido.gananciaUsd), 2200);
  assert.strictEqual(vendido.dias, 18);

  // Vendido ya no se muestra al público
  assert.strictEqual((await request(app).get(`/auto/${auto.codigo}`)).status, 404);

  // Caja: 20000 aporte − 9000 compra − 100 gasto + 11300 venta = 22200
  assert.strictEqual(Math.round(negocio.caja(db).saldo), 22200);
  const pagina = await agent.get('/admin');
  assert.strictEqual(pagina.status, 200);
  assert.match(pagina.text, /Saldo en caja/);
});

test('formulario público "vende tu auto" guarda la solicitud y las fotos quedan privadas', async () => {
  const agent = request.agent(app);
  const page = await agent.get('/vender');
  const img = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#888' } }).jpeg().toBuffer();
  const r = await agent.post('/vender')
    .field('_csrf', csrfDe(page.text)).field('nombre', 'Ana Test').field('telefono', '71234567')
    .field('marca', 'Suzuki').field('modelo', 'Swift').field('canal', 'tiktok').field('estado_auto', 'bueno')
    .attach('fotos', img, { filename: 'a.jpg', contentType: 'image/jpeg' });
  assert.strictEqual(r.status, 302);
  assert.strictEqual(r.headers.location, '/vender/gracias');
  const sol = db.prepare("SELECT * FROM solicitudes WHERE nombre = 'Ana Test'").get();
  assert.ok(sol);
  assert.strictEqual(sol.canal, 'tiktok');
  const foto = db.prepare('SELECT * FROM solicitud_fotos WHERE solicitud_id = ?').get(sol.id);
  assert.ok(foto);
  assert.ok(fs.existsSync(path.join(dir, 'uploads', 'solicitudes', foto.archivo)));

  // No accesible sin sesión ni desde la carpeta pública
  assert.notStrictEqual((await request(app).get(`/admin/solicitudes/${sol.id}/foto/${foto.archivo}`)).status, 200);
  assert.strictEqual((await request(app).get(`/fotos/${foto.archivo}`)).status, 404);
  const admin = await loginAgent();
  const f = await admin.get(`/admin/solicitudes/${sol.id}/foto/${foto.archivo}`);
  assert.strictEqual(f.status, 200);
  assert.match(f.headers['content-type'], /image\/jpeg/);
  // No se puede pedir un archivo ajeno
  assert.strictEqual((await admin.get(`/admin/solicitudes/${sol.id}/foto/..%2F..%2Ftest.db`)).status, 404);
});

test('formulario público sin datos obligatorios muestra error', async () => {
  const agent = request.agent(app);
  const page = await agent.get('/vender');
  const r = await agent.post('/vender').type('form').send({ _csrf: csrfDe(page.text), nombre: 'X', telefono: '12' });
  assert.strictEqual(r.status, 400);
  assert.match(r.text, /celular válido/);
});

test('subir fotos a un auto crea imagen grande y miniatura', async () => {
  const agent = await loginAgent();
  const t = await tokenAdmin(agent);
  const r = await agent.post('/admin/autos/nuevo').type('form').send({ _csrf: t, marca: 'Nissan', modelo: 'Tiida', compra_fecha: '2026-03-01', compra_precio: '6000', estado: 'taller' });
  const id = Number(r.headers.location.split('/').pop());
  const img = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#c00' } }).jpeg().toBuffer();
  await agent.post(`/admin/autos/${id}/fotos`).field('_csrf', t).attach('fotos', img, { filename: 'x.jpg', contentType: 'image/jpeg' }).expect(302);
  const foto = db.prepare('SELECT * FROM fotos WHERE auto_id = ?').get(id);
  const meta = await sharp(path.join(dir, 'uploads', 'autos', foto.archivo)).metadata();
  assert.strictEqual(meta.width, 1600);
  assert.ok(fs.existsSync(path.join(dir, 'uploads', 'autos', 'mini-' + foto.archivo)));
  // Sin token no se aceptan fotos
  assert.strictEqual((await agent.post(`/admin/autos/${id}/fotos`).attach('fotos', img, 'y.jpg')).status, 403);
});

test('la configuración no acepta links peligrosos', async () => {
  const agent = await loginAgent();
  const t = await tokenAdmin(agent);
  await agent.post('/admin/configuracion').type('form').send({ _csrf: t, marca_nombre: 'Mi Marca', tipo_cambio: '12', facebook_url: 'javascript:alert(1)', tiktok_url: 'https://tiktok.com/@mimarca' }).expect(302);
  const s = Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((x) => [x.key, x.value]));
  assert.strictEqual(s.facebook_url, '');
  assert.strictEqual(s.tiktok_url, 'https://tiktok.com/@mimarca');
  assert.strictEqual(s.marca_nombre, 'Mi Marca');
  assert.match((await request(app).get('/')).text, /Mi Marca/);
});

test('imágenes para redes: cuadrada y vertical, solo con sesión', async () => {
  const agent = await loginAgent();
  const t = await tokenAdmin(agent);
  const r = await agent.post('/admin/autos/nuevo').type('form').send({ _csrf: t, marca: 'Toyota', modelo: 'Land Cruiser Prado', anio: '2015', compra_fecha: '2026-03-01', compra_precio: '30000', estado: 'venta', precio_publicado: '35500', doc_ruat: '1', doc_gravamenes: '1', doc_robo: '1', doc_infracciones: '1', doc_impuestos: '1' });
  const id = Number(r.headers.location.split('/').pop());
  for (const [formato, w, h] of [['cuadrada', 1080, 1080], ['vertical', 1080, 1920]]) {
    const img = await agent.get(`/admin/autos/${id}/imagen/${formato}`).buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    assert.strictEqual(img.status, 200);
    const meta = await sharp(img.body).metadata();
    assert.strictEqual(meta.width, w);
    assert.strictEqual(meta.height, h);
  }
  const desc = await agent.get(`/admin/autos/${id}/imagen/cuadrada?descargar=1`);
  assert.match(desc.headers['content-disposition'], /attachment/);
  assert.strictEqual((await agent.get(`/admin/autos/${id}/imagen/otra`)).status, 404);
  assert.strictEqual((await request(app).get(`/admin/autos/${id}/imagen/cuadrada`)).status, 302);
});

test('aviso de solicitudes nuevas en el panel', async () => {
  const agent = await loginAgent();
  db.prepare("UPDATE solicitudes SET estado = 'contactado'").run();
  let d = (await agent.get('/admin/api/avisos')).body;
  assert.strictEqual(d.nuevas, 0);
  assert.doesNotMatch((await agent.get('/admin/autos')).text, /solicitud nueva/);

  db.prepare("INSERT INTO solicitudes (nombre, telefono, marca, modelo) VALUES ('Pedro Aviso', '71111111', 'Toyota', 'Corolla')").run();
  d = (await agent.get('/admin/api/avisos')).body;
  assert.strictEqual(d.nuevas, 1);
  assert.strictEqual(d.ultima.nombre, 'Pedro Aviso');
  const html = (await agent.get('/admin/autos')).text;
  assert.match(html, /1<\/b> solicitud nueva/);
  assert.match(html, /Pedro Aviso/);
  assert.strictEqual((await request(app).get('/admin/api/avisos')).status, 302);
});

test('números en letras para contratos', () => {
  const { numeroALetras, montoEnLetras } = require('../src/dinero');
  assert.strictEqual(numeroALetras(12500), 'doce mil quinientos');
  assert.strictEqual(numeroALetras(21000), 'veintiún mil');
  assert.strictEqual(numeroALetras(31100), 'treinta y un mil cien');
  assert.strictEqual(numeroALetras(1250000), 'un millón doscientos cincuenta mil');
  assert.strictEqual(montoEnLetras(16500, 'USD'), '16.500 (dieciséis mil quinientos 00/100) dólares estadounidenses');
  assert.match(montoEnLetras(5000, 'BOB'), /cinco mil 00\/100\) bolivianos/);
});

test('compradores en espera: se anotan desde la web y se cruzan con los autos publicados', async () => {
  const visitante = request.agent(app);
  const page = await visitante.get('/buscar');
  const r = await visitante.post('/buscar').type('form').send({ _csrf: csrfDe(page.text), nombre: 'Elena Espera', telefono: '72223333', marca: 'mazda', tipo: 'sedan', precio_max: '9000' });
  assert.strictEqual(r.headers.location, '/buscar/gracias');
  const c = db.prepare("SELECT * FROM compradores WHERE nombre = 'Elena Espera'").get();
  assert.strictEqual(c.canal, 'web');

  const agent = await loginAgent();
  const t = await tokenAdmin(agent);
  const crear = async (datos) => {
    const x = await agent.post('/admin/autos/nuevo').type('form').send({ _csrf: t, compra_fecha: '2026-04-01', compra_precio: '6000', estado: 'venta', ...datos });
    return Number(x.headers.location.split('/').pop());
  };
  const caro = await crear({ marca: 'Mazda', modelo: '3', tipo: 'sedan', precio_publicado: '9500' });
  const sirve = await crear({ marca: 'Mazda', modelo: '3', tipo: 'sedan', precio_publicado: '8800' });
  const otroTipo = await crear({ marca: 'Mazda', modelo: 'CX-5', tipo: 'vagoneta', precio_publicado: '8000' });
  const ids = (autos) => autos.map((a) => a.id);
  assert.deepStrictEqual(ids(negocio.autosPara(db, c)), [sirve]);
  assert.match((await agent.get(`/admin/autos/${sirve}`)).text, /Elena Espera/);
  assert.doesNotMatch((await agent.get(`/admin/autos/${caro}`)).text, /Elena Espera/);
  assert.doesNotMatch((await agent.get(`/admin/autos/${otroTipo}`)).text, /Elena Espera/);
  const ficha = await agent.get(`/admin/compradores/${c.id}`);
  assert.match(ficha.text, /wa\.me\/59172223333/);
  // Si ya compró, deja de aparecer
  await agent.post(`/admin/compradores/${c.id}`).type('form').send({ _csrf: t, nombre: 'Elena Espera', telefono: '72223333', marca: 'mazda', tipo: 'sedan', precio_max: '9000', estado: 'atendido' }).expect(302);
  assert.doesNotMatch((await agent.get(`/admin/autos/${sirve}`)).text, /Elena Espera/);
});

test('visitas: cuentan los clientes, no el dueño ni las vistas previas de WhatsApp', async () => {
  const agent = await loginAgent();
  const t = await tokenAdmin(agent);
  const x = await agent.post('/admin/autos/nuevo').type('form').send({ _csrf: t, marca: 'Kia', modelo: 'Rio', compra_fecha: '2026-04-01', compra_precio: '5000', estado: 'venta', precio_publicado: '6500' });
  const id = Number(x.headers.location.split('/').pop());
  const { codigo } = db.prepare('SELECT codigo FROM autos WHERE id = ?').get(id);
  const navegador = 'Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile';
  await request(app).get(`/auto/${codigo}`).set('User-Agent', navegador).expect(200);
  await request(app).get(`/auto/${codigo}`).set('User-Agent', navegador).expect(200);
  await request(app).get(`/auto/${codigo}`).set('User-Agent', 'WhatsApp/2.23.20.0').expect(200);
  await agent.get(`/auto/${codigo}`).set('User-Agent', navegador).expect(200);
  assert.strictEqual(db.prepare('SELECT visitas FROM autos WHERE id = ?').get(id).visitas, 2);
});

test('hoja QR, contratos/recibos y documentos privados', async () => {
  const agent = await loginAgent();
  const t = await tokenAdmin(agent);
  const x = await agent.post('/admin/autos/nuevo').type('form').send({
    _csrf: t, marca: 'Toyota', modelo: 'Hilux', anio: '2014', placa: '1234ABC', compra_fecha: '2026-04-01', compra_precio: '21000',
    vendedor_nombre: 'Pedro Vendedor', vendedor_ci: '111222', estado: 'venta', precio_publicado: '24500',
  });
  const id = Number(x.headers.location.split('/').pop());

  let hoja = await agent.get(`/admin/autos/${id}/hoja`);
  assert.strictEqual((hoja.text.match(/<svg/g) || []).length, 1, 'sin WhatsApp configurado, solo el QR de la ficha');
  db.prepare("UPDATE settings SET value = '71234567' WHERE key = 'whatsapp'").run();
  hoja = await agent.get(`/admin/autos/${id}/hoja`);
  assert.match(hoja.text, /WhatsApp 71234567/);
  assert.strictEqual(hoja.status, 200);
  assert.strictEqual((hoja.text.match(/<svg/g) || []).length >= 2, true, 'dos códigos QR');
  assert.match(hoja.text, /\$us 24\.500/);

  const contrato = await agent.get(`/admin/autos/${id}/imprimir/contrato-compra`);
  assert.match(contrato.text, /Pedro Vendedor/);
  assert.match(contrato.text, /veintiún mil 00\/100\) dólares estadounidenses/);
  assert.match(contrato.text, /1234ABC/);
  // Venta sin registrar: no se puede imprimir el contrato de venta
  assert.strictEqual((await agent.get(`/admin/autos/${id}/imprimir/contrato-venta`)).status, 302);
  await agent.post(`/admin/autos/${id}/vender`).type('form').send({ _csrf: t, venta_fecha: '2026-04-20', venta_precio: '24000', venta_moneda: 'USD', comprador_nombre: 'Rita Compradora', comprador_ci: '999888' }).expect(302);
  const recibo = await agent.get(`/admin/autos/${id}/imprimir/recibo-venta`);
  assert.strictEqual(recibo.status, 200);
  assert.match(recibo.text, /Rita Compradora/);
  assert.match(recibo.text, /veinticuatro mil/);
  assert.strictEqual((await agent.get(`/admin/autos/${id}/imprimir/otro`)).status, 404);
  assert.strictEqual((await request(app).get(`/admin/autos/${id}/hoja`)).status, 302);

  const img = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#fff' } }).jpeg().toBuffer();
  await agent.post(`/admin/autos/${id}/archivos`).field('_csrf', t).field('descripcion', 'RUAT').attach('archivos', img, { filename: 'ruat.jpg', contentType: 'image/jpeg' }).expect(302);
  const doc = db.prepare('SELECT * FROM auto_documentos WHERE auto_id = ?').get(id);
  assert.strictEqual(doc.descripcion, 'RUAT');
  assert.strictEqual((await agent.get(`/admin/autos/${id}/archivos/${doc.archivo}`)).status, 200);
  assert.strictEqual((await request(app).get(`/admin/autos/${id}/archivos/${doc.archivo}`)).status, 302);
  assert.strictEqual((await request(app).get(`/fotos/${doc.archivo}`)).status, 404);
  // No se puede pedir el documento a través de otro auto
  assert.strictEqual((await agent.get(`/admin/autos/1/archivos/${doc.archivo}`)).status, 404);
});

test('ruta de salud para el hosting', async () => {
  const r = await request(app).get('/salud');
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.body, { ok: true });
});
