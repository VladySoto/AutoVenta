'use strict';
// Exporta una DEMO estática y navegable del sistema (para presentar), a partir del sistema real funcionando.
// Uso:
//   1) npm run datos-demo && TRUST_PROXY=1 npm start   (en otra terminal)
//   2) node scripts/exportar-demo.js <carpeta-salida> [http://localhost:3000] [usuario] [contraseña]
// La carpeta resultante (index.html + imágenes + vistas para imprimir) se puede abrir o publicar tal cual.
const fs = require('fs');
const path = require('path');

const OUT = path.resolve(process.argv[2] || 'demo-estatica');
const BASE = (process.argv[3] || 'http://localhost:3000').replace(/\/$/, '');
const USUARIO = process.argv[4] || 'admin';
const CLAVE = process.argv[5] || 'admin12345';
const DOMINIO = 'https://tumarca.bo'; // dominio de ejemplo para los links que se muestran
const UA_PUBLICO = 'Mozilla/5.0 (exportador-demo bot)'; // "bot": no suma visitas

let cookie = '';
const vistas = {}; // id -> { titulo, clase, html }
const imagenes = new Map(); // url -> archivo local
const rutas = new Map(); // ruta -> id de vista

function idDe(ruta) {
  const [p, q] = ruta.split('?');
  let id = p === '/' ? 'catalogo' : p.replace(/^\/admin/, '/panel').replace(/^\//, '').replace(/[^A-Za-z0-9]+/g, '-');
  if (id === '') id = 'catalogo';
  if (q) id += '-' + q.replace(/[^A-Za-z0-9]+/g, '-');
  return id.replace(/-+$/, '');
}

async function pedir(ruta, { admin = true, tipo = 'text' } = {}) {
  const r = await fetch(BASE + ruta, {
    redirect: 'manual',
    // Con TRUST_PROXY=1 en el servidor, los links y QR salen con el dominio de ejemplo
    headers: { ...(admin ? { cookie } : { 'user-agent': UA_PUBLICO }), 'x-forwarded-host': new URL(DOMINIO).host, 'x-forwarded-proto': 'https' },
  });
  if (r.status !== 200) return null;
  return tipo === 'buffer' ? Buffer.from(await r.arrayBuffer()) : r.text();
}

async function ingresar() {
  const r1 = await fetch(BASE + '/admin/login');
  cookie = (r1.headers.getSetCookie() || []).map((c) => c.split(';')[0]).join('; ');
  const csrf = (await r1.text()).match(/name="_csrf" value="([^"]+)"/)[1];
  const r2 = await fetch(BASE + '/admin/login', {
    method: 'POST', redirect: 'manual',
    headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ _csrf: csrf, usuario: USUARIO, clave: CLAVE }),
  });
  const nueva = (r2.headers.getSetCookie() || []).map((c) => c.split(';')[0]).join('; ');
  if (nueva) cookie = nueva;
  if (r2.status !== 302 || !/\/admin$/.test(r2.headers.get('location') || '')) throw new Error('No se pudo ingresar al panel');
}

const decodificar = (s) => s.replace(/&amp;/g, '&');
const sinBase = (u) => (u.startsWith(BASE) ? u.slice(BASE.length) || '/' : u);

function nombreImagen(url) {
  let m;
  if ((m = url.match(/^\/fotos\/(.+)$/))) return 'img/' + m[1];
  if ((m = url.match(/^\/admin\/autos\/(\d+)\/imagen\/(cuadrada|vertical)$/))) return `img/redes-${m[1]}-${m[2]}.jpg`;
  if ((m = url.match(/^\/admin\/autos\/(\d+)\/archivos\/(.+)$/))) return `img/doc-${m[1]}-${m[2]}`;
  if ((m = url.match(/^\/admin\/solicitudes\/(\d+)\/foto\/(.+)$/))) return `img/sol-${m[1]}-${m[2]}`;
  return null;
}

function reescribir(html) {
  html = html
    .replace(/<script\b[\s\S]*?<\/script>/g, '')
    .replace(/<input type="hidden" name="_csrf"[^>]*>/g, '');
  html = html.replace(/\b(href|src)="([^"]*)"/g, (todo, attr, valor) => {
    const url = sinBase(decodificar(valor));
    if (attr === 'src') {
      const f = nombreImagen(url);
      if (f) { imagenes.set(url, f); return `src="${f}"`; }
      return todo;
    }
    if (!url.startsWith('/') || /^https?:\/\//.test(url) || url.startsWith('mailto:')) return todo;
    if (rutas.has(url)) return `href="#${rutas.get(url)}"`;
    const f = nombreImagen(url.split('?')[0]);
    if (f) { imagenes.set(url.split('?')[0], f); return `href="#" data-demo-img="${f}"`; }
    return 'href="#" data-demo-no="1"';
  });
  return html.split(BASE).join(DOMINIO).split(encodeURIComponent(BASE)).join(encodeURIComponent(DOMINIO));
}

async function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'img'), { recursive: true });
  await ingresar();

  // 1) Descubrir las páginas
  const catalogo = await pedir('/', { admin: false });
  const autosPublicos = [...new Set([...catalogo.matchAll(/href="\/auto\/(A-\d+)"/g)].map((m) => m[1]))];
  const todos = await pedir('/admin/autos?estado=todos');
  const idsAutos = [...new Set([...todos.matchAll(/href="\/admin\/autos\/(\d+)"/g)].map((m) => m[1]))];
  const sols = await pedir('/admin/solicitudes?estado=nueva') + await pedir('/admin/solicitudes') + (await Promise.all(['contactado', 'ofertado', 'comprado', 'descartado'].map((e) => pedir('/admin/solicitudes?estado=' + e)))).join('');
  const idsSol = [...new Set([...sols.matchAll(/href="\/admin\/solicitudes\/(\d+)"/g)].map((m) => m[1]))];
  const comps = (await Promise.all(['activo', 'atendido', 'cancelado'].map((e) => pedir('/admin/compradores?estado=' + e)))).join('');
  const idsComp = [...new Set([...comps.matchAll(/href="\/admin\/compradores\/(\d+)"/g)].map((m) => m[1]))];

  const publicas = ['/', '/vender', '/buscar', ...autosPublicos.map((c) => '/auto/' + c)];
  const panel = [
    '/admin', '/admin/autos', '/admin/autos?estado=todos', '/admin/autos/nuevo',
    ...['taller', 'tramite', 'venta', 'reservado', 'vendido'].map((e) => '/admin/autos?estado=' + e),
    ...idsAutos.flatMap((id) => [`/admin/autos/${id}`, `/admin/autos/${id}/editar`]),
    '/admin/solicitudes', '/admin/solicitudes/nueva',
    ...['nueva', 'contactado', 'ofertado', 'comprado', 'descartado'].map((e) => '/admin/solicitudes?estado=' + e),
    ...idsSol.map((id) => '/admin/solicitudes/' + id),
    '/admin/compradores', '/admin/compradores/nuevo',
    ...['activo', 'atendido', 'cancelado'].map((e) => '/admin/compradores?estado=' + e),
    ...idsComp.map((id) => '/admin/compradores/' + id),
    '/admin/caja', '/admin/precios', '/admin/configuracion',
  ];
  const imprimibles = idsAutos.flatMap((id) => [`/admin/autos/${id}/hoja`,
    ...['contrato-compra', 'recibo-compra', 'contrato-venta', 'recibo-venta'].map((t) => `/admin/autos/${id}/imprimir/${t}`)]);

  // Registrar rutas que existen (para reescribir los links)
  const paginas = {};
  for (const r of publicas) { const h = await pedir(r, { admin: false }); if (h) { paginas[r] = h; rutas.set(r, idDe(r)); } }
  for (const r of panel) { const h = await pedir(r); if (h) { paginas[r] = h; rutas.set(r, idDe(r)); } }
  for (const r of imprimibles) { const h = await pedir(r); if (h) { paginas[r] = h; rutas.set(r, idDe(r)); } }

  // 2) Convertir cada página
  for (const [r, h] of Object.entries(paginas)) {
    const id = rutas.get(r);
    const titulo = (h.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
    if (imprimibles.includes(r)) {
      const doc = reescribir(h.replace('href="/static/css/imprimir.css"', 'href="imprimir.css"'))
        .replace(/<div class="barra no-imprimir">[\s\S]*?<\/div>/, '<div class="barra no-imprimir"><span>Vista previa · en el sistema real hay un botón para imprimir o guardar en PDF</span></div>');
      const archivo = `imprimir-${id}.html`;
      fs.writeFileSync(path.join(OUT, archivo), doc);
      vistas[id] = { titulo, clase: 'admin', imprimir: archivo };
      continue;
    }
    const clase = (h.match(/<body class="([^"]*)"/) || [])[1] || '';
    const cuerpo = h.slice(h.indexOf('>', h.indexOf('<body')) + 1, h.lastIndexOf('</body>'));
    vistas[id] = { titulo, clase, html: reescribir(cuerpo) };
  }

  // 3) Imágenes y estilos
  for (const [url, archivo] of imagenes) {
    const b = await pedir(url, { tipo: 'buffer', admin: !url.startsWith('/fotos/') });
    if (b) fs.writeFileSync(path.join(OUT, archivo), b);
  }
  const raiz = path.join(__dirname, '..', 'public');
  fs.copyFileSync(path.join(raiz, 'css', 'estilos.css'), path.join(OUT, 'estilos.css'));
  fs.copyFileSync(path.join(raiz, 'css', 'imprimir.css'), path.join(OUT, 'imprimir.css'));
  const ajustes = { marca: (paginas['/'].match(/<title>([^<|–]*)/) || [])[1]?.trim() || 'AutoVenta' };
  const datos = JSON.stringify({ vistas, ajustes }).replace(/</g, '\\u003c');
  const plantilla = fs.readFileSync(path.join(__dirname, 'demo-plantilla.html'), 'utf8');
  fs.writeFileSync(path.join(OUT, 'index.html'), plantilla.replace('/*DATOS*/null', () => datos));

  console.log(`Demo exportada en ${OUT}: ${Object.keys(vistas).length} pantallas, ${imagenes.size} imágenes.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
