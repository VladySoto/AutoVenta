'use strict';
// Genera imágenes listas para publicar en redes: cuadrada (Marketplace, Facebook, Instagram)
// y vertical (TikTok, estados de WhatsApp, historias).
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { usd, bob, formatoNumero } = require('./dinero');
const { COMBUSTIBLES, TRANSMISIONES } = require('./catalogos');

const FORMATOS = {
  cuadrada: { ancho: 1080, alto: 1080, fotoAlto: 700 },
  vertical: { ancho: 1080, alto: 1920, fotoAlto: 1080, cabecera: 150 },
};

const COLORES = { marca: '#0f2742', acento: '#f08a24', ok: '#157f3b', claro: '#c7d3e0' };
const FUENTE = "DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif";

function xml(t) {
  return String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Reduce el tamaño de letra para que el texto entre en el ancho disponible.
function ajustar(texto, tamano, anchoMax, factor = 0.6) {
  const largo = String(texto).length || 1;
  return Math.max(28, Math.min(tamano, Math.floor(anchoMax / (largo * factor))));
}

function texto(x, y, contenido, { tam, color = '#fff', peso = 400, ancla = 'start' }) {
  return `<text x="${x}" y="${y}" font-family="${FUENTE}" font-size="${tam}" font-weight="${peso}" fill="${color}" text-anchor="${ancla}">${xml(contenido)}</text>`;
}

function etiqueta(x, y, contenido, { tam = 34, fondo, color = '#fff', ancla = 'start' }) {
  const ancho = Math.round(String(contenido).length * tam * 0.62 + tam * 1.2);
  const alto = Math.round(tam * 1.7);
  const x0 = ancla === 'end' ? x - ancho : x;
  return `<rect x="${x0}" y="${y}" width="${ancho}" height="${alto}" rx="${alto / 2}" fill="${fondo}"/>`
    + texto(x0 + ancho / 2, y + alto * 0.68, contenido, { tam, color, peso: 700, ancla: 'middle' });
}

async function fotoBase(rutaFoto, ancho, alto) {
  if (rutaFoto && fs.existsSync(rutaFoto)) {
    return sharp(rutaFoto).resize(ancho, alto, { fit: 'cover', position: 'attention' }).toBuffer();
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}"><rect width="100%" height="100%" fill="#dfe4ea"/>${texto(ancho / 2, alto / 2, 'Foto pronto', { tam: 60, color: '#5d6b7a', peso: 700, ancla: 'middle' })}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function generarImagen(auto, settings, formato, rutaFoto) {
  const f = FORMATOS[formato];
  if (!f) throw new Error('Formato no válido');
  const { ancho, alto, fotoAlto } = f;
  const cab = f.cabecera || 0;
  const tc = settings.tipo_cambio_num;
  const titulo = `${auto.marca} ${auto.modelo} ${auto.anio || ''}`.trim().toUpperCase();
  const datos = [
    auto.kilometraje != null ? formatoNumero(auto.kilometraje) + ' km' : null,
    COMBUSTIBLES[auto.combustible], TRANSMISIONES[auto.transmision],
  ].filter(Boolean).join('  ·  ');
  const precio = auto.precio_publicado ? usd(auto.precio_publicado) : 'Consultar precio';
  const precioBs = auto.precio_publicado ? bob(auto.precio_publicado * tc) : '';
  const wa = settings.whatsapp ? `WhatsApp ${settings.whatsapp}` : '';
  const verificado = Number(auto.doc_ruat) && Number(auto.doc_gravamenes) && Number(auto.doc_robo) && Number(auto.doc_infracciones) && Number(auto.doc_impuestos);
  const m = 60; // margen

  const capas = [];
  // Fondo
  capas.push(`<rect width="${ancho}" height="${alto}" fill="${COLORES.marca}"/>`);

  // Cabecera con la marca (solo vertical) o etiqueta sobre la foto (cuadrada)
  if (cab) {
    capas.push(texto(m, 95, settings.marca_nombre, { tam: ajustar(settings.marca_nombre, 64, 560), peso: 800 }));
    capas.push(texto(ancho - m, 92, settings.marca_eslogan || '', { tam: ajustar(settings.marca_eslogan || '', 32, 420), color: COLORES.claro, ancla: 'end' }));
  }
  const top = cab;
  // Degradado inferior sobre la foto para que se lean las etiquetas
  capas.push(`<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset=".25" stop-color="#000" stop-opacity="0"/></linearGradient></defs>`);
  capas.push(`<rect x="0" y="${top}" width="${ancho}" height="${fotoAlto}" fill="url(#g)"/>`);
  if (!cab) capas.push(etiqueta(ancho - 40, top + 36, settings.marca_nombre, { fondo: COLORES.marca, tam: 36, ancla: 'end' }));
  if (verificado) capas.push(etiqueta(40, top + 36, '✔ PAPELES VERIFICADOS', { fondo: COLORES.ok, tam: 32 }));
  if (auto.estado === 'reservado') capas.push(etiqueta(40, top + fotoAlto - 100, 'RESERVADO', { fondo: COLORES.acento, color: '#1b1203', tam: 40 }));

  // Panel de datos
  let y = top + fotoAlto;
  const grande = formato === 'vertical';
  y += grande ? 120 : 92;
  capas.push(texto(m, y, titulo, { tam: ajustar(titulo, grande ? 78 : 62, ancho - 2 * m, 0.66), peso: 800 }));
  if (datos) { y += grande ? 70 : 56; capas.push(texto(m, y, datos, { tam: ajustar(datos, grande ? 40 : 34, ancho - 2 * m, 0.55), color: COLORES.claro })); }
  y += grande ? 150 : 112;
  const tamPrecio = grande ? 120 : 92;
  capas.push(texto(m, y, precio, { tam: tamPrecio, color: COLORES.acento, peso: 800 }));
  // El monto en Bs va al lado si entra; si no, en la línea de abajo.
  const anchoPrecio = precio.length * tamPrecio * 0.66;
  const bsAlLado = precioBs && m + anchoPrecio + precioBs.length * 36 * 0.6 + 40 < ancho - m && !grande;
  if (bsAlLado) capas.push(texto(ancho - m, y, precioBs, { tam: 36, color: COLORES.claro, ancla: 'end' }));
  y += grande ? 70 : 52;
  capas.push(texto(m, y, !bsAlLado && precioBs ? `${precioBs}  ·  Precio al contado` : 'Precio al contado', { tam: grande ? 40 : 32, color: '#fff', peso: 600 }));

  // Pie con WhatsApp y código
  const pieAlto = grande ? 150 : 0;
  if (grande) {
    capas.push(`<rect x="0" y="${alto - pieAlto}" width="${ancho}" height="${pieAlto}" fill="#1fa855"/>`);
    capas.push(texto(ancho / 2, alto - pieAlto / 2 + 18, wa || settings.marca_nombre, { tam: ajustar(wa || settings.marca_nombre, 56, ancho - 2 * m), peso: 800, ancla: 'middle' }));
    capas.push(texto(ancho - m, alto - pieAlto - 40, `Cód. ${auto.codigo}`, { tam: 32, color: COLORES.claro, ancla: 'end' }));
    if (settings.direccion) capas.push(texto(m, alto - pieAlto - 40, settings.direccion, { tam: ajustar(settings.direccion, 32, 700), color: COLORES.claro }));
  } else {
    capas.push(texto(ancho - m, y, wa, { tam: ajustar(wa, 36, 520), color: '#4ade80', peso: 700, ancla: 'end' }));
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}">${capas.join('')}</svg>`;
  const fondo = await sharp(Buffer.from(svg)).png().toBuffer();
  const foto = await fotoBase(rutaFoto, ancho, fotoAlto);
  // Se dibuja: fondo → foto → capas de texto otra vez (para que queden encima de la foto)
  const encima = await sharp(Buffer.from(svg.replace(`<rect width="${ancho}" height="${alto}" fill="${COLORES.marca}"/>`, ''))).png().toBuffer();
  return sharp(fondo)
    .composite([{ input: foto, top, left: 0 }, { input: encima, top: 0, left: 0 }])
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}

function rutaFotoPrincipal(db, dirFotos, autoId) {
  const f = db.prepare('SELECT archivo FROM fotos WHERE auto_id = ? ORDER BY orden, id LIMIT 1').get(autoId);
  return f ? path.join(dirFotos, path.basename(f.archivo)) : null;
}

module.exports = { generarImagen, rutaFotoPrincipal, FORMATOS };
