# Publicar AutoVenta GRATIS en Oracle Cloud (Always Free)

Oracle Cloud regala un servidor de por vida en su plan **Always Free**. Con esta guía, tu sistema queda en internet con HTTPS y copias de seguridad diarias, a **costo cero**.

Tiempo aproximado: **30 a 45 minutos**, la primera vez.

> Los nombres de los botones de Oracle pueden cambiar un poco con el tiempo. Si no encuentras algo exacto, busca el más parecido.

---

## Lo que necesitas

- Tu **tarjeta de débito** Visa o Mastercard habilitada para **compras por internet en el exterior**. Oracle hace un cobro temporal de verificación, de alrededor de US$1, que el banco devuelve en unos días. **No te cobran** mientras no cambies de plan.
  - Oracle dice que no acepta tarjetas prepagas, virtuales o de débito que piden PIN. Muchas tarjetas de débito para compras en línea sí pasan. Si la rechaza, mira "Si Oracle rechaza tu tarjeta", al final.
- Un número de **celular** para recibir un código SMS.
- Una computadora con Windows, Mac o Linux.

---

## Paso 1: Crear la cuenta

1. Entra a **oracle.com/cloud/free** y elige **Start for free**.
2. Llena tus datos y verifica tu correo.
3. **Home Region (región principal):** elige una cercana, como **Brazil East (Sao Paulo)** o **Chile Central (Santiago)**. **No se puede cambiar después.**
4. Verifica tu celular y agrega la tarjeta.
5. Espera el correo de "cuenta lista". Puede tardar desde unos minutos hasta algunas horas.

## Paso 2: Crear el servidor

1. Entra a la consola de Oracle Cloud. En el menú ☰ ve a **Compute → Instances → Create instance**.
2. **Name:** `autoventa`
3. **Image and shape → Edit:**
   - **Image:** *Canonical Ubuntu* **24.04** (o 22.04).
   - **Shape:** *Ampere* → **VM.Standard.A1.Flex**, con **1 OCPU y 6 GB** de memoria. Debe decir **"Always Free-eligible"**.
4. **Networking:** deja "Create new virtual cloud network" y "Create new public subnet". Revisa que esté marcado **Assign a public IPv4 address**.
5. **Add SSH keys:** elige **Generate a key pair for me** y presiona **Save private key**.
   - Guarda ese archivo `.key` en un lugar seguro, por ejemplo en `Documentos/autoventa/`. **Sin él no podrás entrar al servidor.**
6. **Create**. Espera a que diga **Running** y **copia la "Public IP address"**, por ejemplo `129.151.10.20`.

> **Si dice "Out of capacity":** prueba otro *Availability domain* (AD-2 o AD-3) o vuelve a intentar más tarde. También sirve la forma **VM.Standard.E2.1.Micro** (AMD, también "Always Free"): es más lenta, pero alcanza para empezar.

## Paso 3: Abrir los puertos de la página web (80 y 443)

1. En la página de tu instancia, haz clic en la **Subnet** (en "Primary VNIC").
2. Entra a **Security Lists → Default Security List…**
3. **Add Ingress Rules** y agrega dos reglas:

| Source CIDR | IP Protocol | Destination Port Range |
|---|---|---|
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |

4. Guarda.

## Paso 4: Entrar al servidor

**En Windows** (PowerShell) o **Mac/Linux** (Terminal), escribe esto cambiando la ruta de tu archivo `.key` y la IP:

```bash
ssh -i "C:\Users\TU_USUARIO\Documents\autoventa\ssh-key.key" ubuntu@129.151.10.20
```

- La primera vez pregunta "Are you sure…?": escribe `yes`.
- **Si en Windows sale "UNPROTECTED PRIVATE KEY FILE"**, ejecuta esto una vez en PowerShell y vuelve a intentar:
  ```powershell
  icacls "C:\Users\TU_USUARIO\Documents\autoventa\ssh-key.key" /inheritance:r /grant:r "$($env:USERNAME):R"
  ```
- **En Mac o Linux**, si sale el mismo error: `chmod 600 ruta/ssh-key.key`

Estás dentro cuando ves algo como `ubuntu@autoventa:~$`.

## Paso 5: Instalar AutoVenta (un solo comando)

Copia y pega estas dos líneas:

```bash
git clone https://github.com/VladySoto/AutoVenta.git
sudo bash AutoVenta/scripts/instalar-servidor.sh
```

El script:
- instala Docker,
- te pide el **usuario y la contraseña del panel**,
- construye el sistema,
- activa el **HTTPS**,
- abre los puertos en el firewall del servidor,
- programa una **copia de seguridad diaria**.

Al final muestra tu dirección, por ejemplo:

```
Catálogo:  https://129-151-10-20.sslip.io
Panel:     https://129-151-10-20.sslip.io/admin
```

Esa dirección es **gratis** y funciona mientras no tengas dominio propio. Si no abre en 2 o 3 minutos, revisa el paso 3.

## Paso 6: Configurar el negocio

Entra a `/admin` con tu usuario y completa **Configuración**:
- marca y eslogan (provisionales por ahora)
- WhatsApp
- dirección
- tipo de cambio
- titular (nombre y CI)

¡Listo para registrar autos!

---

## Uso diario del servidor

| Quiero… | Comando (dentro del servidor) |
|---|---|
| **Actualizar** a la última versión | `sudo bash /opt/autoventa/codigo/scripts/instalar-servidor.sh` |
| Ver si está funcionando | `sudo docker ps` |
| Ver los mensajes del sistema | `sudo docker logs --tail 50 autoventa` |
| Ver las copias de seguridad | `ls -lh /opt/autoventa/respaldos` |

### Bajar las copias de seguridad a tu computadora (hazlo cada semana)

Las copias diarias se guardan **en el mismo servidor**. Si Oracle borrara el servidor, se perderían junto con él. Por eso conviene bajarlas a tu computadora. Desde tu computadora (no dentro del servidor):

```bash
scp -i "ruta\ssh-key.key" "ubuntu@129.151.10.20:/opt/autoventa/respaldos/*.tar.gz" .
```

Cada archivo `.tar.gz` contiene la base de datos (`respaldo.db`) y todas las fotos.

### Usar tu propio dominio (cuando tengas la marca)

1. Compra el dominio, por ejemplo `tumarca.com.bo` en nic.bo.
2. En la configuración del dominio, crea un registro **A** que apunte a la **IP de tu servidor**.
3. Espera unos minutos y ejecuta en el servidor:
   ```bash
   sudo DOMINIO=tumarca.com.bo bash /opt/autoventa/codigo/scripts/instalar-servidor.sh
   ```

El HTTPS del nuevo dominio se activa solo.

---

## Cosas importantes que debes saber

- **Oracle puede recuperar servidores "Always Free" que considera inactivos**, es decir, que usan muy poco procesador, red y memoria durante 7 días. Un sistema como este usa pocos recursos, así que existe ese riesgo. Para protegerte:
  1. **Baja las copias de seguridad a tu computadora cada semana** (ver arriba).
  2. Cuando el negocio esté funcionando, puedes pasar la cuenta a **"Pay As You Go"**. Así deja de aplicar esa regla y **sigues sin pagar** mientras uses solo los recursos gratis. Igual revisa las condiciones actuales en la página de Oracle.
- **Entra a la consola de Oracle de vez en cuando**: cuentas sin uso por mucho tiempo pueden darse de baja.
- **No compartas** el archivo `.key` ni la contraseña del panel.

---

## Si Oracle rechaza tu tarjeta

1. Pide a tu banco que **habilite compras internacionales por internet** en tu tarjeta de débito y vuelve a intentar.
2. Prueba con la tarjeta de otra persona de confianza, solo para la verificación. No se cobra.
3. Si no funciona, alternativas:
   - **Tu propia computadora**, prendida todo el día, con un "túnel" gratis. Pídeme esa guía.
   - **Railway** (unos US$5 al mes). Muchas tarjetas de débito sí funcionan ahí. Mira [`publicar-en-internet.md`](publicar-en-internet.md).
