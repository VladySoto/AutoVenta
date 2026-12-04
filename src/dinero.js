'use strict';
// Todo monto se guarda con su moneda (USD o BOB) y el tipo de cambio del día.
// Para sumar se convierte a dólares usando el tipo de cambio guardado en cada registro.

function aUsd(monto, moneda, tc) {
  const m = Number(monto) || 0;
  if (moneda === 'BOB') return tc > 0 ? m / tc : 0;
  return m;
}

function formatoNumero(n, decimales = 0) {
  const v = Number(n) || 0;
  return v.toLocaleString('es-BO', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
}

function usd(n) {
  return '$us ' + formatoNumero(Math.round(Number(n) || 0));
}

function bob(n) {
  return 'Bs ' + formatoNumero(Math.round(Number(n) || 0));
}

function monto(n, moneda) {
  return moneda === 'BOB' ? bob(n) : usd(n);
}

// Convierte un número entero a letras (para contratos y recibos). Ej: 12500 → "doce mil quinientos".
const UNIDADES = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
  'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte',
  'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const CENTENAS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

function menorMil(n) {
  if (n === 0) return '';
  if (n === 100) return 'cien';
  const c = Math.floor(n / 100); const r = n % 100;
  let t = CENTENAS[c];
  if (r) {
    const dec = r < 30 ? UNIDADES[r] : DECENAS[Math.floor(r / 10)] + (r % 10 ? ' y ' + UNIDADES[r % 10] : '');
    t = (t ? t + ' ' : '') + dec;
  }
  return t;
}

function numeroALetras(valor) {
  let n = Math.floor(Math.abs(Number(valor) || 0));
  if (n === 0) return 'cero';
  const partes = [];
  const millones = Math.floor(n / 1e6); n %= 1e6;
  const miles = Math.floor(n / 1000); const resto = n % 1000;
  if (millones) partes.push(millones === 1 ? 'un millón' : menorMil(millones).replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un') + ' millones');
  if (miles) partes.push(miles === 1 ? 'mil' : menorMil(miles).replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un') + ' mil');
  if (resto) partes.push(menorMil(resto));
  return partes.join(' ');
}

// "12.500 (doce mil quinientos 00/100) dólares estadounidenses"
function montoEnLetras(monto, moneda) {
  const v = Number(monto) || 0;
  const cent = String(Math.round((v - Math.floor(v)) * 100)).padStart(2, '0');
  const nombre = moneda === 'BOB' ? 'bolivianos' : 'dólares estadounidenses';
  return `${formatoNumero(Math.floor(v))} (${numeroALetras(v)} ${cent}/100) ${nombre}`;
}

module.exports = { aUsd, formatoNumero, usd, bob, monto, numeroALetras, montoEnLetras };
