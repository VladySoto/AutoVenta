'use strict';
// Cálculos del negocio: costo por auto, ganancia, inventario, caja y reportes.
const { aUsd } = require('./dinero');
const { DOCS_SELLO, ESTADOS_PUBLICOS } = require('./catalogos');

function hoy() {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function diasEntre(desde, hasta) {
  if (!desde) return 0;
  const a = new Date(desde + 'T00:00:00Z');
  const b = new Date((hasta || hoy()) + 'T00:00:00Z');
  return Math.max(0, Math.round((b - a) / 86400000));
}

function papelesVerificados(auto) {
  return DOCS_SELLO.every((k) => Number(auto[k]) === 1);
}

// Agrega al auto: total de gastos, costo total, ganancia, días en inventario.
function enriquecerAuto(db, auto) {
  if (!auto) return auto;
  const gastos = db.prepare('SELECT monto, moneda, tc FROM gastos WHERE auto_id = ?').all(auto.id);
  const gastosUsd = gastos.reduce((s, g) => s + aUsd(g.monto, g.moneda, g.tc), 0);
  const compraUsd = aUsd(auto.compra_precio, auto.compra_moneda, auto.compra_tc);
  const costoUsd = compraUsd + gastosUsd;
  const vendido = auto.estado === 'vendido' && auto.venta_precio != null;
  const ventaUsd = vendido ? aUsd(auto.venta_precio, auto.venta_moneda, auto.venta_tc) : null;
  return {
    ...auto,
    compraUsd,
    gastosUsd,
    costoUsd,
    ventaUsd,
    gananciaUsd: vendido ? ventaUsd - costoUsd : null,
    gananciaEstimadaUsd: auto.precio_publicado ? auto.precio_publicado - costoUsd : null,
    dias: diasEntre(auto.compra_fecha, vendido ? auto.venta_fecha : null),
    verificado: papelesVerificados(auto),
  };
}

function fotoPrincipal(db, autoId) {
  const f = db.prepare('SELECT archivo FROM fotos WHERE auto_id = ? ORDER BY orden, id LIMIT 1').get(autoId);
  return f ? f.archivo : null;
}

function listarAutosPublicos(db, filtros = {}) {
  const where = [`estado IN (${ESTADOS_PUBLICOS.map(() => '?').join(',')})`];
  const params = [...ESTADOS_PUBLICOS];
  if (filtros.q) {
    where.push('(marca LIKE ? OR modelo LIKE ? OR codigo LIKE ?)');
    const like = `%${filtros.q}%`;
    params.push(like, like, like);
  }
  if (filtros.marca) { where.push('marca = ?'); params.push(filtros.marca); }
  if (filtros.tipo) { where.push('tipo = ?'); params.push(filtros.tipo); }
  if (filtros.combustible) { where.push('combustible = ?'); params.push(filtros.combustible); }
  const max = Number(filtros.precio_max);
  if (max > 0) { where.push('precio_publicado <= ?'); params.push(max); }
  const ordenes = {
    recientes: 'destacado DESC, id DESC',
    precio_asc: 'precio_publicado ASC',
    precio_desc: 'precio_publicado DESC',
    anio_desc: 'anio DESC',
  };
  const orden = ordenes[filtros.orden] || ordenes.recientes;
  const rows = db.prepare(`SELECT * FROM autos WHERE ${where.join(' AND ')} ORDER BY ${orden}`).all(...params);
  return rows.map((a) => ({ ...a, foto: fotoPrincipal(db, a.id), verificado: papelesVerificados(a) }));
}

function marcasPublicas(db) {
  return db.prepare(`SELECT DISTINCT marca FROM autos WHERE estado IN (${ESTADOS_PUBLICOS.map(() => '?').join(',')}) ORDER BY marca`)
    .all(...ESTADOS_PUBLICOS).map((r) => r.marca);
}

function sumaMovimientos(db) {
  const rows = db.prepare('SELECT tipo, monto, moneda, tc FROM movimientos').all();
  let ingresos = 0; let egresos = 0;
  for (const r of rows) {
    const v = aUsd(r.monto, r.moneda, r.tc);
    if (r.tipo === 'ingreso') ingresos += v; else egresos += v;
  }
  return { ingresos, egresos };
}

// Saldo de caja = aportes/ingresos − egresos generales − compras − gastos de autos + ventas.
function caja(db) {
  const autos = db.prepare('SELECT compra_precio, compra_moneda, compra_tc, estado, venta_precio, venta_moneda, venta_tc FROM autos').all();
  let compras = 0; let ventas = 0;
  for (const a of autos) {
    compras += aUsd(a.compra_precio, a.compra_moneda, a.compra_tc);
    if (a.estado === 'vendido' && a.venta_precio != null) ventas += aUsd(a.venta_precio, a.venta_moneda, a.venta_tc);
  }
  const gastosAutos = db.prepare('SELECT monto, moneda, tc FROM gastos').all()
    .reduce((s, g) => s + aUsd(g.monto, g.moneda, g.tc), 0);
  const mov = sumaMovimientos(db);
  return {
    compras, ventas, gastosAutos,
    ingresosOtros: mov.ingresos,
    egresosOtros: mov.egresos,
    saldo: mov.ingresos - mov.egresos - compras - gastosAutos + ventas,
  };
}

// Lista unificada de movimientos de caja (compras, gastos, ventas y movimientos manuales).
function libroCaja(db, { desde, hasta } = {}) {
  const items = [];
  for (const a of db.prepare('SELECT * FROM autos').all()) {
    const nombre = `${a.codigo} ${a.marca} ${a.modelo} ${a.anio || ''}`.trim();
    items.push({ fecha: a.compra_fecha, tipo: 'egreso', categoria: 'Compra de auto', concepto: nombre, monto: a.compra_precio, moneda: a.compra_moneda, usd: aUsd(a.compra_precio, a.compra_moneda, a.compra_tc), autoId: a.id });
    if (a.estado === 'vendido' && a.venta_precio != null) {
      items.push({ fecha: a.venta_fecha, tipo: 'ingreso', categoria: 'Venta de auto', concepto: nombre, monto: a.venta_precio, moneda: a.venta_moneda, usd: aUsd(a.venta_precio, a.venta_moneda, a.venta_tc), autoId: a.id });
    }
  }
  const gastos = db.prepare('SELECT g.*, a.codigo, a.marca, a.modelo FROM gastos g JOIN autos a ON a.id = g.auto_id').all();
  for (const g of gastos) {
    items.push({ fecha: g.fecha, tipo: 'egreso', categoria: 'Gasto de auto', concepto: `${g.codigo} ${g.marca} ${g.modelo} – ${g.concepto || g.categoria}`, monto: g.monto, moneda: g.moneda, usd: aUsd(g.monto, g.moneda, g.tc), autoId: g.auto_id });
  }
  for (const m of db.prepare('SELECT * FROM movimientos').all()) {
    items.push({ fecha: m.fecha, tipo: m.tipo, categoria: m.categoria, concepto: m.concepto, monto: m.monto, moneda: m.moneda, usd: aUsd(m.monto, m.moneda, m.tc), movimientoId: m.id });
  }
  return items
    .filter((i) => (!desde || i.fecha >= desde) && (!hasta || i.fecha <= hasta))
    .sort((x, y) => (y.fecha || '').localeCompare(x.fecha || ''));
}

function resumen(db, settings) {
  const todos = db.prepare('SELECT * FROM autos').all().map((a) => enriquecerAuto(db, a));
  const inventario = todos.filter((a) => a.estado !== 'vendido');
  const vendidos = todos.filter((a) => a.estado === 'vendido');
  const mes = hoy().slice(0, 7);
  const vendidosMes = vendidos.filter((a) => (a.venta_fecha || '').startsWith(mes));
  const compradosMes = todos.filter((a) => (a.compra_fecha || '').startsWith(mes));
  const hace90 = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const vendidos90 = vendidos.filter((a) => (a.venta_fecha || '') >= hace90);
  const diasAlerta = settings.dias_alerta_num;

  const contar = (rows, campo) => {
    const out = {};
    for (const r of rows) { const k = r[campo] || 'sin_dato'; out[k] = (out[k] || 0) + 1; }
    return Object.entries(out).sort((a, b) => b[1] - a[1]);
  };

  const solicitudes = db.prepare('SELECT canal, estado FROM solicitudes').all();

  return {
    inventarioCount: inventario.length,
    aLaVenta: inventario.filter((a) => a.estado === 'venta' || a.estado === 'reservado').length,
    capitalInvertido: inventario.reduce((s, a) => s + a.costoUsd, 0),
    vendidosMes: vendidosMes.length,
    gananciaMes: vendidosMes.reduce((s, a) => s + a.gananciaUsd, 0),
    compradosMes: compradosMes.length,
    gananciaTotal: vendidos.reduce((s, a) => s + a.gananciaUsd, 0),
    diasPromedioVenta: vendidos90.length ? Math.round(vendidos90.reduce((s, a) => s + a.dias, 0) / vendidos90.length) : null,
    gananciaPromedio: vendidos90.length ? vendidos90.reduce((s, a) => s + a.gananciaUsd, 0) / vendidos90.length : null,
    estancados: inventario.filter((a) => a.dias >= diasAlerta).sort((a, b) => b.dias - a.dias),
    sinPapeles: inventario.filter((a) => (a.estado === 'venta' || a.estado === 'reservado') && !a.verificado),
    solicitudesNuevas: solicitudes.filter((s) => s.estado === 'nueva').length,
    ventasPorCanal: contar(vendidos, 'venta_canal'),
    comprasPorCanal: contar(todos, 'compra_canal'),
    solicitudesPorCanal: contar(solicitudes, 'canal'),
    caja: caja(db),
    coincidencias: db.prepare("SELECT * FROM compradores WHERE estado = 'activo'").all()
      .map((c) => ({ ...c, autos: autosPara(db, c) })).filter((c) => c.autos.length),
    masVistos: inventario.filter((a) => a.estado === 'venta' || a.estado === 'reservado')
      .sort((a, b) => (b.visitas || 0) - (a.visitas || 0)).slice(0, 5),
  };
}

// ¿El auto le sirve a este comprador que está esperando?
function autoSirveA(auto, c) {
  const igual = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  const contiene = (a, b) => String(a || '').toLowerCase().includes(String(b || '').trim().toLowerCase());
  if (c.marca && !igual(auto.marca, c.marca)) return false;
  if (c.modelo && !contiene(auto.modelo, c.modelo)) return false;
  if (c.tipo && auto.tipo !== c.tipo) return false;
  if (c.combustible && auto.combustible !== c.combustible) return false;
  if (c.anio_min && (!auto.anio || auto.anio < c.anio_min)) return false;
  if (c.precio_max && (!auto.precio_publicado || auto.precio_publicado > c.precio_max)) return false;
  return true;
}

function compradoresPara(db, auto) {
  return db.prepare("SELECT * FROM compradores WHERE estado = 'activo' ORDER BY id").all().filter((c) => autoSirveA(auto, c));
}

function autosPara(db, comprador) {
  const rows = db.prepare(`SELECT * FROM autos WHERE estado IN (${ESTADOS_PUBLICOS.map(() => '?').join(',')}) ORDER BY id DESC`).all(...ESTADOS_PUBLICOS);
  return rows.filter((a) => autoSirveA(a, comprador));
}

// Precio máximo a pagar por un auto para lograr el margen deseado.
function precioMaximoCompra(precioVenta, gastosEstimados, margenDeseado) {
  return Math.max(0, (Number(precioVenta) || 0) - (Number(gastosEstimados) || 0) - (Number(margenDeseado) || 0));
}

module.exports = {
  hoy, diasEntre, papelesVerificados, enriquecerAuto, fotoPrincipal,
  listarAutosPublicos, marcasPublicas, caja, libroCaja, resumen, precioMaximoCompra,
  autoSirveA, compradoresPara, autosPara,
};
