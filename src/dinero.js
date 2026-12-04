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

module.exports = { aUsd, formatoNumero, usd, bob, monto };
