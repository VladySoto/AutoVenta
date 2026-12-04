// Pequeñas mejoras de la interfaz. Todo funciona también sin JavaScript.
(function () {
  'use strict';

  // Menú del panel en celular
  const menuBtn = document.querySelector('[data-menu]');
  if (menuBtn) {
    menuBtn.addEventListener('click', function () {
      const nav = document.getElementById(menuBtn.getAttribute('aria-controls'));
      const abierto = nav.classList.toggle('abierto');
      menuBtn.setAttribute('aria-expanded', String(abierto));
    });
  }

  // Galería de fotos
  document.querySelectorAll('[data-galeria]').forEach(function (g) {
    const principal = g.querySelector('[data-galeria-principal]');
    g.querySelectorAll('[data-foto]').forEach(function (b) {
      b.addEventListener('click', function () {
        principal.src = b.getAttribute('data-foto');
        g.querySelectorAll('[data-foto]').forEach(function (x) { x.classList.remove('activa'); });
        b.classList.add('activa');
      });
    });
  });

  // Confirmaciones
  document.querySelectorAll('form[data-confirmar]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      if (!window.confirm(f.getAttribute('data-confirmar'))) e.preventDefault();
    });
  });
  document.querySelectorAll('[data-confirmar-click]').forEach(function (b) {
    b.addEventListener('click', function (e) {
      if (!window.confirm(b.getAttribute('data-confirmar-click'))) e.preventDefault();
    });
  });

  // Evitar doble envío al subir fotos
  document.querySelectorAll('[data-enviando]').forEach(function (b) {
    const form = b.closest('form');
    if (!form) return;
    form.addEventListener('submit', function () {
      setTimeout(function () { b.disabled = true; b.textContent = b.getAttribute('data-enviando'); }, 0);
    });
  });

  // Límite de cantidad de fotos
  document.querySelectorAll('input[type=file][data-max-archivos]').forEach(function (inp) {
    inp.addEventListener('change', function () {
      const max = Number(inp.getAttribute('data-max-archivos'));
      if (inp.files.length > max) {
        window.alert('Puedes subir como máximo ' + max + ' foto(s).');
        inp.value = '';
      }
    });
  });

  // Copiar al portapapeles
  function copiar(texto, boton) {
    const listo = function () {
      const antes = boton.textContent;
      boton.textContent = '¡Copiado!';
      setTimeout(function () { boton.textContent = antes; }, 1500);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(texto).then(listo, function () { window.prompt('Copia el texto:', texto); });
    } else {
      const t = document.createElement('textarea');
      t.value = texto; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); listo(); } catch (e) { window.prompt('Copia el texto:', texto); }
      document.body.removeChild(t);
    }
  }
  document.querySelectorAll('[data-copiar]').forEach(function (b) {
    b.addEventListener('click', function () { copiar(document.querySelector(b.getAttribute('data-copiar')).value, b); });
  });
  document.querySelectorAll('[data-copiar-valor]').forEach(function (b) {
    b.addEventListener('click', function () { copiar(b.getAttribute('data-copiar-valor'), b); });
  });

  // Compartir (celular) o copiar link
  document.querySelectorAll('[data-compartir]').forEach(function (b) {
    b.addEventListener('click', function () {
      const url = b.getAttribute('data-url');
      if (navigator.share) navigator.share({ title: b.getAttribute('data-titulo'), url: url }).catch(function () {});
      else copiar(url, b);
    });
  });

  // Calculadora de oferta máxima
  document.querySelectorAll('[data-calculadora]').forEach(function (c) {
    const campo = function (n) { return c.querySelector('[data-c="' + n + '"]'); };
    const num = function (n) { return Number(String(campo(n).value).replace(',', '.')) || 0; };
    const calcular = function () {
      if (!campo('venta').value) { campo('resultado').textContent = '—'; return; }
      const r = Math.max(0, num('venta') - num('gastos') - num('margen'));
      campo('resultado').textContent = '$us ' + Math.round(r).toLocaleString('es-BO');
    };
    c.addEventListener('input', calcular);
  });
})();
