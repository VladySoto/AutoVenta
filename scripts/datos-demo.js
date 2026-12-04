'use strict';
// Carga datos de ejemplo para probar el sistema. NO usar con datos reales.
// Uso: npm run datos-demo
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const { openDb } = require('../src/db');
const { crearUsuario } = require('../src/usuarios');

const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = openDb(path.join(dataDir, 'autoventa.db'));

if (db.prepare('SELECT COUNT(*) n FROM autos').get().n > 0 && !process.argv.includes('--forzar')) {
  console.log('Ya hay autos registrados. No se cargan datos de ejemplo (usa --forzar si estás seguro).');
  process.exit(0);
}

const dirAutos = path.join(dataDir, 'uploads', 'autos');
fs.mkdirSync(dirAutos, { recursive: true });

function dias(n) { return new Date(Date.now() - n * 86400000).toISOString().slice(0, 10); }

// Imagen ilustrativa de un auto (no es una foto real).
async function imagen(color, texto, vista) {
  const cuerpo = vista === 0
    ? '<path d="M180 520 L260 380 Q290 330 360 330 L860 330 Q930 330 970 380 L1080 470 Q1180 480 1190 540 L1190 600 L170 600 Z" fill="COLOR"/><path d="M300 400 L350 350 L600 350 L600 450 L280 450 Z M630 350 L860 350 L950 450 L630 450 Z" fill="#cfe3f5" opacity=".85"/>'
    : '<path d="M220 600 L220 420 Q230 330 330 320 L870 320 Q970 330 980 420 L980 600 Z" fill="COLOR"/><path d="M300 360 L900 360 L940 460 L260 460 Z" fill="#cfe3f5" opacity=".85"/><rect x="250" y="500" width="140" height="40" rx="12" fill="#fff8d6"/><rect x="810" y="500" width="140" height="40" rx="12" fill="#fff8d6"/>';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
    <defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dfe9f3"/><stop offset="1" stop-color="#f6f8fb"/></linearGradient></defs>
    <rect width="1200" height="900" fill="url(#c)"/><rect y="640" width="1200" height="260" fill="#c9ced6"/>
    ${cuerpo.replace(/COLOR/g, color)}
    <circle cx="${vista === 0 ? 360 : 330}" cy="610" r="70" fill="#1f2328"/><circle cx="${vista === 0 ? 360 : 330}" cy="610" r="32" fill="#9aa3ad"/>
    <circle cx="${vista === 0 ? 990 : 870}" cy="610" r="70" fill="#1f2328"/><circle cx="${vista === 0 ? 990 : 870}" cy="610" r="32" fill="#9aa3ad"/>
    <text x="600" y="780" font-family="sans-serif" font-size="64" font-weight="700" text-anchor="middle" fill="#0f2742">${texto}</text>
    <text x="600" y="850" font-family="sans-serif" font-size="30" text-anchor="middle" fill="#5d6b7a">Imagen de ejemplo</text>
  </svg>`;
  const nombre = `demo-${Date.now()}-${Math.random().toString(16).slice(2, 8)}.jpg`;
  const buf = Buffer.from(svg);
  await sharp(buf).jpeg({ quality: 82 }).toFile(path.join(dirAutos, nombre));
  await sharp(buf).resize(600).jpeg({ quality: 75 }).toFile(path.join(dirAutos, 'mini-' + nombre));
  return nombre;
}

const TC = 11.9;
const autos = [
  { marca: 'Toyota', modelo: 'RAV4', anio: 2012, color: 'Plata', tipo: 'vagoneta', combustible: 'gasolina', transmision: 'automatica', kilometraje: 148000, cilindrada: '2400 cc', compra: 13800, precio: 16500, estado: 'venta', hace: 12, docs: 1, destacado: 1, hex: '#a9b2bc', canal: 'marketplace', desc: 'Único dueño en Bolivia. Mantenimiento al día, llantas nuevas. Lista para transferir.' },
  { marca: 'Toyota', modelo: 'Noah', anio: 2008, color: 'Blanco', tipo: 'vagoneta', combustible: 'gasolina_gnv', transmision: 'automatica', kilometraje: 176000, cilindrada: '2000 cc', compra: 9800, precio: 12300, estado: 'venta', hace: 20, docs: 1, hex: '#f1f1ef', canal: 'tiktok', desc: '8 pasajeros, con GNV instalado. Ideal para trabajo o familia.' },
  { marca: 'Suzuki', modelo: 'Swift', anio: 2015, color: 'Rojo', tipo: 'hatchback', combustible: 'gasolina', transmision: 'mecanica', kilometraje: 92000, cilindrada: '1200 cc', compra: 7200, precio: 8900, estado: 'reservado', hace: 30, docs: 1, hex: '#c0392b', canal: 'feria', desc: 'Económico en combustible. Muy cuidado.' },
  { marca: 'Nissan', modelo: 'X-Trail', anio: 2010, color: 'Negro', tipo: 'vagoneta', combustible: 'gasolina', transmision: 'automatica', kilometraje: 165000, cilindrada: '2500 cc', compra: 10500, precio: 12900, estado: 'venta', hace: 52, docs: 0, hex: '#2c3e50', canal: 'radio', desc: '4x4. Detalles menores de pintura.' },
  { marca: 'Toyota', modelo: 'Hiace', anio: 2006, color: 'Blanco', tipo: 'minibus', combustible: 'diesel', transmision: 'mecanica', kilometraje: 260000, cilindrada: '3000 cc', compra: 15500, precio: 18900, estado: 'tramite', hace: 8, docs: 0, hex: '#eceff1', canal: 'recomendacion', desc: 'Minibús 15 pasajeros. Motor revisado.' },
  { marca: 'Toyota', modelo: 'Prius', anio: 2011, color: 'Azul', tipo: 'hatchback', combustible: 'hibrido', transmision: 'automatica', kilometraje: 130000, cilindrada: '1800 cc', compra: 9000, precio: 11200, estado: 'taller', hace: 4, docs: 1, hex: '#2e6da4', canal: 'web', desc: 'Híbrido, gasta muy poco. Batería revisada.' },
  { marca: 'Mitsubishi', modelo: 'Lancer', anio: 2009, color: 'Gris', tipo: 'sedan', combustible: 'gasolina', transmision: 'mecanica', kilometraje: 140000, compra: 6000, precio: 7600, estado: 'vendido', hace: 70, vendidoHace: 40, venta: 7400, docs: 1, hex: '#7f8c8d', canal: 'marketplace', ventaCanal: 'marketplace' },
  { marca: 'Toyota', modelo: 'Corolla', anio: 2013, color: 'Blanco', tipo: 'sedan', combustible: 'gasolina', transmision: 'automatica', kilometraje: 120000, compra: 10200, precio: 12500, estado: 'vendido', hace: 35, vendidoHace: 3, venta: 12300, docs: 1, hex: '#f5f5f5', canal: 'tiktok', ventaCanal: 'tiktok' },
  { marca: 'Suzuki', modelo: 'Grand Vitara', anio: 2011, color: 'Verde', tipo: 'vagoneta', combustible: 'gasolina', transmision: 'mecanica', kilometraje: 150000, compra: 8500, precio: 10400, estado: 'vendido', hace: 28, vendidoHace: 10, venta: 10100, docs: 1, hex: '#3d7a4f', canal: 'feria', ventaCanal: 'feria' },
];

const GASTOS = [
  ['mecanica', 'Afinado y cambio de aceite', 650], ['chaperia_pintura', 'Pintura de parachoques', 900],
  ['lavado', 'Lavado completo y pulido', 150], ['tramites', 'Certificado de gravámenes y RUAT', 120],
  ['llantas', 'Dos llantas nuevas', 1400], ['repuestos', 'Pastillas de freno', 320],
];

(async () => {
  crearUsuario(db, 'admin', 'admin12345');
  db.prepare("INSERT INTO settings (key, value) VALUES ('whatsapp', '70000000') ON CONFLICT(key) DO UPDATE SET value = CASE WHEN value = '' THEN excluded.value ELSE value END").run();
  db.prepare("INSERT INTO movimientos (fecha, tipo, categoria, concepto, monto, moneda, tc) VALUES (?, 'ingreso', 'aporte', 'Capital inicial', 100000, 'USD', ?)").run(dias(90), TC);
  db.prepare("INSERT INTO movimientos (fecha, tipo, categoria, concepto, monto, moneda, tc) VALUES (?, 'egreso', 'publicidad', 'Anuncios Facebook', 450, 'BOB', ?)").run(dias(15), TC);
  db.prepare("INSERT INTO movimientos (fecha, tipo, categoria, concepto, monto, moneda, tc) VALUES (?, 'egreso', 'alquiler', 'Alquiler del local', 2500, 'BOB', ?)").run(dias(5), TC);

  const insAuto = db.prepare(`INSERT INTO autos (marca, modelo, anio, color, tipo, combustible, transmision, kilometraje, cilindrada, descripcion, estado, destacado,
    compra_fecha, compra_precio, compra_moneda, compra_tc, compra_canal, precio_publicado, venta_fecha, venta_precio, venta_moneda, venta_tc, venta_canal,
    doc_ruat, doc_gravamenes, doc_robo, doc_infracciones, doc_impuestos, doc_transferencia, placa)
    VALUES (@marca, @modelo, @anio, @color, @tipo, @combustible, @transmision, @kilometraje, @cilindrada, @descripcion, @estado, @destacado,
    @compra_fecha, @compra_precio, 'USD', ${TC}, @compra_canal, @precio_publicado, @venta_fecha, @venta_precio, @venta_moneda, @venta_tc, @venta_canal,
    @d, @d, @d, @d, @d, @d, @placa)`);
  let i = 0;
  for (const a of autos) {
    i += 1;
    const r = insAuto.run({
      marca: a.marca, modelo: a.modelo, anio: a.anio, color: a.color, tipo: a.tipo, combustible: a.combustible, transmision: a.transmision,
      kilometraje: a.kilometraje, cilindrada: a.cilindrada || null, descripcion: a.desc || null, estado: a.estado, destacado: a.destacado || 0,
      compra_fecha: dias(a.hace), compra_precio: a.compra, compra_canal: a.canal, precio_publicado: a.precio,
      venta_fecha: a.vendidoHace != null ? dias(a.vendidoHace) : null, venta_precio: a.venta || null,
      venta_moneda: a.venta ? 'USD' : null, venta_tc: a.venta ? TC : null, venta_canal: a.ventaCanal || null,
      d: a.docs, placa: `${2000 + i * 37}${'ABCDEFGHJ'[i % 9]}${'KLMNPRST'[i % 8]}${'UVWXYZ'[i % 6]}`,
    });
    const id = Number(r.lastInsertRowid);
    db.prepare('UPDATE autos SET codigo = ? WHERE id = ?').run('A-' + String(id).padStart(4, '0'), id);
    for (let v = 0; v < 2; v += 1) {
      db.prepare('INSERT INTO fotos (auto_id, archivo, orden) VALUES (?, ?, ?)').run(id, await imagen(a.hex, `${a.marca} ${a.modelo} ${a.anio}`, v), v);
    }
    for (let g = 0; g < 2 + (i % 3); g += 1) {
      const [categoria, concepto, monto] = GASTOS[(i + g) % GASTOS.length];
      db.prepare("INSERT INTO gastos (auto_id, fecha, categoria, concepto, monto, moneda, tc) VALUES (?, ?, ?, ?, ?, 'BOB', ?)").run(id, dias(Math.max(0, a.hace - 2 - g)), categoria, concepto, monto, TC);
    }
  }

  const insSol = db.prepare('INSERT INTO solicitudes (nombre, telefono, marca, modelo, anio, kilometraje, estado_auto, precio_esperado, mensaje, canal, estado, oferta) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
  insSol.run('Juan Mamani', '71234567', 'Toyota', 'Ipsum', 2004, 210000, 'detalles', 7000, 'Necesito vender rápido, papeles al día.', 'tiktok', 'nueva', null);
  insSol.run('María Quispe', '76543210', 'Nissan', 'Tiida', 2012, 98000, 'bueno', 8500, null, 'marketplace', 'contactado', null);
  insSol.run('Carlos Choque', '69876543', 'Toyota', 'RAV4', 2010, 160000, 'chocado', 9000, 'Choque en la parte delantera.', 'radio', 'ofertado', 7800);

  const insPrecio = db.prepare("INSERT INTO precios_ref (fecha, marca, modelo, anio, kilometraje, precio, moneda, tc, fuente, vendido_rapido) VALUES (?, ?, ?, ?, ?, ?, 'USD', ?, ?, ?)");
  const precios = [
    ['Toyota', 'RAV4', 2012, 150000, 16000, 'feria', 1], ['Toyota', 'RAV4', 2010, 170000, 14500, 'marketplace', 0], ['Toyota', 'RAV4', 2013, 130000, 17500, 'marketplace', 1],
    ['Toyota', 'Noah', 2008, 180000, 12000, 'feria', 1], ['Toyota', 'Noah', 2009, 165000, 12800, 'grupo', 0],
    ['Suzuki', 'Swift', 2015, 90000, 9200, 'marketplace', 1], ['Nissan', 'X-Trail', 2010, 160000, 12000, 'feria', 0],
    ['Toyota', 'Hiace', 2006, 250000, 19500, 'feria', 1], ['Toyota', 'Ipsum', 2004, 200000, 8000, 'marketplace', 0],
  ];
  precios.forEach((p, k) => insPrecio.run(dias(k * 3), ...p.slice(0, 5), TC, p[5], p[6]));

  const insComp = db.prepare('INSERT INTO compradores (nombre, telefono, marca, modelo, tipo, combustible, anio_min, precio_max, canal) VALUES (?,?,?,?,?,?,?,?,?)');
  insComp.run('Luis Condori', '73334444', 'Toyota', 'Noah', null, null, 2007, 13000, 'feria');
  insComp.run('Ana Flores', '75556666', null, null, 'vagoneta', null, 2010, 17000, 'web');
  insComp.run('Jorge Apaza', '67778888', 'Toyota', 'Hilux', null, 'diesel', 2012, 25000, 'tiktok');
  db.prepare("UPDATE autos SET visitas = CASE id WHEN 1 THEN 86 WHEN 2 THEN 54 WHEN 3 THEN 31 WHEN 4 THEN 112 ELSE 0 END").run();
  db.prepare("UPDATE settings SET value = 'Juan Pérez Mamani' WHERE key = 'titular_nombre' AND value = ''").run();
  db.prepare("UPDATE settings SET value = '1234567 LP' WHERE key = 'titular_ci' AND value = ''").run();
  db.prepare("UPDATE autos SET comprador_nombre = 'Marco Ticona', comprador_ci = '7654321 LP', chasis = 'ZRE142-1234567' WHERE estado = 'vendido'").run();

  console.log('Datos de ejemplo cargados. Usuario: admin  Contraseña: admin12345');
})();
