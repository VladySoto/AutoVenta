# AutoVenta

Sistema para un negocio de **compra y venta de autos al contado** en El Alto y La Paz.
La marca provisional es **AutoContado** ("Tu auto al contado, hoy"). El nombre, el eslogan, el WhatsApp y los demás datos se cambian desde **Configuración**, sin tocar el código.

El análisis del rubro está en [`docs/analisis-mercado.md`](docs/analisis-mercado.md) y el plan de publicidad en [`docs/plan-publicidad.md`](docs/plan-publicidad.md).

## Capturas

| Catálogo público | Panel: resumen |
|---|---|
| ![Catálogo](docs/capturas/catalogo.png) | ![Resumen](docs/capturas/panel-resumen.png) |
| **Hoja con QR para la feria** | **Contrato para imprimir** |
| ![Hoja feria](docs/capturas/hoja-feria.png) | ![Contrato](docs/capturas/contrato.png) |

## Qué hace

**Página pública (para clientes)**
- Catálogo de autos a la venta con fotos, precio en $us y Bs, y filtros por marca, tipo, combustible y precio.
- Ficha de cada auto con su propio link para compartir en Facebook, TikTok y WhatsApp (muestra foto y precio al compartir).
- Botón de WhatsApp en cada auto, con el código del auto ya escrito en el mensaje.
- Sello **"Papeles verificados"** cuando revisaste RUAT, gravámenes, robo, infracciones e impuestos.
- Formulario **"Vende tu auto al contado"**: la persona deja sus datos y fotos y le haces una oferta.

**Panel interno (solo para ti)**
- **Resumen:**
  - Saldo de caja
  - Plata invertida en autos sin vender
  - Ganancia del mes
  - Días promedio para vender
  - Autos que llevan mucho tiempo sin venderse
  - Por qué canal llegan tus clientes (para saber qué publicidad funciona)
- **Autos:**
  - Registrar la compra
  - Subir fotos (se comprimen solas)
  - Anotar gastos (mecánica, pintura, trámites…)
  - Lista de papeles revisados
  - Cambiar el estado: en taller, en trámite, a la venta, reservado
  - Registrar la venta y ver la ganancia real
  - Botón para **copiar el texto listo para publicar**
  - **Hoja con QR para la feria**: hoja A4 para el parabrisas con precio grande, sello de papeles y dos códigos QR (uno a las fotos y la ficha, otro a tu WhatsApp)
  - **Contratos y recibos para imprimir**: documento privado de compraventa y recibo de pago, de compra y de venta. Se llenan solos, con el monto en letras, y se pueden corregir antes de imprimir
  - **Fotos de documentos** (RUAT, CI, gravámenes, contrato firmado): se guardan solo en el panel
  - **Contador de visitas** de cada auto en la web
  - **Imágenes listas para redes**: cuadrada (Marketplace, Facebook) y vertical (TikTok, estados de WhatsApp), con foto, precio, sello de papeles, marca y WhatsApp
- **Aviso de solicitudes nuevas:** cuando alguien llena el formulario "Vende tu auto", aparece un aviso en el panel y un contador en el menú y en la pestaña del navegador. Se actualiza solo cada minuto.
- **Solicitudes:**
  - La gente que quiere venderte su auto
  - Calculadora de "¿cuánto ofrecer como máximo?"
  - Botón "Lo compré" que pasa los datos al inventario
- **Compradores en espera:** gente que busca un auto que todavía no tienes. Se anotan solos desde la web ("Avísenme cuando llegue") o los anotas tú. Cuando publicas un auto que les sirve, el sistema te lo muestra con un botón para avisarles por WhatsApp.
- **Caja:** las compras, gastos y ventas de autos entran solas. Aquí anotas el capital inicial, el alquiler, la publicidad y los retiros.
- **Precios del mercado:** anota los precios que ves en la feria y en Marketplace para armar tu propia tabla de precios.
- **Configuración:** marca, WhatsApp, dirección, tipo de cambio, nombre y CI del titular (para los contratos) y usuarios (socio o empleado).

Solo maneja **ventas al contado**: no tiene crédito, cuotas ni consignación.

## Probarlo en tu computadora

Necesitas [Node.js](https://nodejs.org) versión 20 o superior.

```bash
npm install
npm run datos-demo          # carga autos de ejemplo (usuario: admin / contraseña: admin12345)
npm start
```

Abre http://localhost:3000 para ver el catálogo y http://localhost:3000/admin para el panel.

Para empezar **sin datos de ejemplo**, no ejecutes `datos-demo` y crea tu usuario:

```bash
npm run crear-usuario -- tu_usuario tu_contraseña
```

## Ponerlo en internet

👉 **Gratis:** [`docs/publicar-gratis-oracle.md`](docs/publicar-gratis-oracle.md). Servidor Oracle Cloud Always Free con un solo comando de instalación (`scripts/instalar-servidor.sh`), HTTPS y copias de seguridad diarias.

👉 **De pago, más simple:** [`docs/publicar-en-internet.md`](docs/publicar-en-internet.md). Railway con Docker, alrededor de US$5 al mes.

Necesitas un servicio que ejecute Node.js y que tenga **disco persistente**, porque la base de datos (SQLite) y las fotos se guardan en la carpeta `DATA_DIR`. Sirven, por ejemplo, un VPS o un servicio con volúmenes (Railway, Fly.io, etc.).

Variables de entorno (mira `.env.example`):

| Variable | Para qué |
|---|---|
| `NODE_ENV=production` | Activa las cookies seguras (necesita HTTPS). |
| `SESSION_SECRET` | Clave larga y aleatoria (obligatoria en producción). |
| `ADMIN_USER`, `ADMIN_PASSWORD` | Crean el primer usuario la primera vez que arranca. |
| `DATA_DIR` | Carpeta en el disco persistente. |
| `PORT` | Puerto (normalmente lo pone el hosting). |

Comando de inicio: `npm start`.

**Copia de seguridad:** copia la carpeta `DATA_DIR` completa (base de datos y fotos), por ejemplo una vez por semana.

## Uso diario recomendado

1. **Llega alguien que quiere vender:** queda en *Solicitudes* (si usó el formulario web) o lo anotas tú. Revisas los precios del mercado y la calculadora, y le haces la oferta.
2. **Lo compras:** botón *"Lo compré → registrar"*. Anota el precio pagado y por dónde llegó.
3. **Lo arreglas:** anota cada gasto en la ficha del auto.
4. **Revisas los papeles** y los marcas en la lista.
5. **Lo publicas:** sube fotos, pon el precio, cambia el estado a *A la venta* y usa **Copiar texto** para publicarlo en Marketplace, grupos, TikTok y WhatsApp.
6. **Lo vendes:** *Registrar venta*, con el precio y el canal por donde llegó el comprador. El sistema calcula la ganancia.
7. **Cada semana:** mira el *Resumen*. Revisa qué autos llevan mucho tiempo sin venderse y qué canal te trae más clientes.

## Desarrollo

```bash
npm run dev    # reinicia el servidor al guardar cambios
npm test       # pruebas automáticas
```

Tecnologías: Node.js, Express, EJS, SQLite (better-sqlite3) y sharp (fotos). No usa ningún framework en el navegador: funciona en cualquier celular.
