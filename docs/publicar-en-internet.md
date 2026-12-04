# Cómo publicar AutoVenta en internet

El proyecto ya está preparado para publicarse con **Docker**: tiene `Dockerfile` y `railway.json`. La guía usa **Railway** (railway.com) porque se conecta directo con GitHub, da HTTPS gratis y tiene discos persistentes. Más abajo hay otras opciones.

> **Importante:** la base de datos y las fotos se guardan en la carpeta `/data`. Esa carpeta tiene que estar en un **volumen persistente**. Si no, se borran cada vez que el sistema se actualiza.

---

## Antes de empezar

- [ ] Una cuenta de **GitHub** con acceso al repositorio `VladySoto/AutoVenta` (ya la tienes).
- [ ] Una **tarjeta habilitada para pagos en el exterior**. Railway cobra en dólares; su plan básico cuesta alrededor de **US$5 al mes**, pero confirma el precio actual en su página. Consulta en tu banco el límite para compras internacionales.
- [ ] Decide un **usuario y contraseña** para el panel (al menos 8 caracteres).

---

## Paso 1: Crear la cuenta

1. Entra a **railway.com** y elige **Login → GitHub**.
2. Autoriza a Railway para ver tus repositorios. Puedes darle acceso solo a `AutoVenta`.
3. Activa el plan pagado (Hobby) con tu tarjeta. El plan de prueba sirve para ensayar, pero no para dejarlo funcionando de forma permanente.

## Paso 2: Crear el proyecto desde GitHub

1. Botón **New Project → Deploy from GitHub repo**.
2. Elige **VladySoto/AutoVenta**.
3. Railway detecta el `Dockerfile` y empieza a construir. La primera vez tarda unos minutos.
4. En el servicio, ve a **Settings → Source** y revisa la **rama (branch)**. El código está en la rama `ccr-5173507f-1o242a`. Elige esa, o la rama principal si después unes los cambios ahí.

## Paso 3: Agregar el volumen (disco permanente)

1. En el lienzo del proyecto, haz clic derecho sobre el servicio (o usa el menú **+ New / Volume**) y elige **Attach Volume** o **Add Volume**.
2. En **Mount path** escribe: `/data`
3. Guarda.

## Paso 4: Poner las variables

En el servicio, pestaña **Variables**, agrega estas variables (botón **New Variable** o **Raw Editor**):

```
NODE_ENV=production
DATA_DIR=/data
SESSION_SECRET=escribe-aqui-una-frase-larga-y-secreta-de-mas-de-40-letras
ADMIN_USER=tu_usuario
ADMIN_PASSWORD=tu_contraseña_segura
```

- **SESSION_SECRET:** una frase larga e inventada que nadie más conozca, por ejemplo con palabras, números y símbolos mezclados. No la compartas.
- **ADMIN_USER / ADMIN_PASSWORD:** crean tu usuario la **primera vez** que arranca el sistema. Después puedes cambiar la contraseña desde el panel, en Configuración.
- **PORT** no hace falta: lo pone Railway.

Al guardar, Railway vuelve a publicar el sistema solo.

## Paso 5: Obtener la dirección web

1. En el servicio: **Settings → Networking → Generate Domain**.
2. Te da una dirección como `autoventa-production.up.railway.app`.
3. Abre esa dirección y deberías ver el catálogo (vacío).
4. Entra a `…/admin` con tu usuario y contraseña.

## Paso 6: Configurar el negocio

En el panel, ve a **Configuración** y completa:

- nombre de la marca y eslogan (cuando los tengas)
- **WhatsApp del negocio**
- dirección y horario
- tipo de cambio
- nombre y CI del titular (para los contratos)
- links de Facebook y TikTok

Después registra tu primer auto.

> Mientras el WhatsApp y la marca estén por definirse, puedes usar el sistema igual. Al cambiarlos en Configuración, todo se actualiza solo. **Solo las hojas QR que ya hayas impreso** quedan con los datos anteriores: imprímelas de nuevo.

---

## Tu propio dominio (opcional, cuando tengas la marca)

1. Compra el dominio, por ejemplo `tumarca.com.bo` en **NIC Bolivia** (nic.bo) o `tumarca.com` en cualquier registrador.
2. En Railway: **Settings → Networking → Custom Domain**, escribe el dominio. Railway te mostrará un registro **CNAME** para copiar.
3. En el panel de tu dominio, crea ese registro CNAME. En unas horas la página funciona con tu dominio y con HTTPS.

---

## Copias de seguridad

Tus datos son la base de datos y las fotos del volumen `/data`.

- Revisa en Railway si tu plan ofrece **backups del volumen** y actívalos.
- Además, cada cierto tiempo, descarga una copia. Desde la terminal de Railway (o `railway ssh`) puedes comprimir la carpeta: `tar czf /tmp/respaldo.tar.gz /data`.
- Si algo falla, avísame y te ayudo a armar un respaldo automático.

---

## Actualizaciones

Cada vez que se suban cambios a la rama conectada en GitHub, Railway vuelve a publicar el sistema solo. Tus datos se conservan porque están en el volumen.

---

## Otras opciones de hosting

| Opción | Ventaja | Ojo |
|---|---|---|
| **Railway** (recomendado) | Muy fácil, conectado a GitHub, HTTPS automático | Pago en dólares con tarjeta |
| **Fly.io** | Barato, volúmenes persistentes | Se maneja con un programa de terminal (`fly`) |
| **VPS** (DigitalOcean, Hetzner, Contabo…) | Control total, precio fijo bajo | Hay que instalar Docker, HTTPS (Caddy/Nginx) y respaldos uno mismo |
| Hosting local en Bolivia | Factura en Bs | Debe permitir Node.js o Docker y disco persistente; muchos hostings baratos solo sirven para PHP |

Cualquier opción sirve si puede ejecutar el `Dockerfile` y montar un volumen en `/data`.

### Probar la imagen en tu computadora (opcional)

```bash
docker build -t autoventa .
docker run -p 3000:3000 -v autoventa-datos:/data \
  -e SESSION_SECRET=una-frase-larga -e ADMIN_USER=admin -e ADMIN_PASSWORD=clave-de-prueba \
  -e NODE_ENV=development autoventa
```

Luego abre http://localhost:3000. En tu computadora usa `NODE_ENV=development` porque no hay HTTPS.
