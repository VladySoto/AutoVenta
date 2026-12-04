'use strict';
// Arma un link de WhatsApp (wa.me). Los números bolivianos de 8 dígitos reciben el código 591.
function enlaceWhatsapp(numero, texto) {
  let n = String(numero || '').replace(/\D/g, '');
  if (!n) return null;
  if (n.length === 8) n = '591' + n;
  return `https://wa.me/${n}${texto ? '?text=' + encodeURIComponent(texto) : ''}`;
}
module.exports = { enlaceWhatsapp };
