#!/usr/bin/env bash
# Instala o actualiza AutoVenta en un servidor Ubuntu (por ejemplo Oracle Cloud Always Free).
#
# Uso (en el servidor):
#   git clone https://github.com/VladySoto/AutoVenta.git
#   sudo bash AutoVenta/scripts/instalar-servidor.sh
#
# Para actualizar después: vuelve a ejecutar el mismo comando. Tus datos se conservan.
#
# Opcional, antes del comando:
#   DOMINIO=tumarca.com.bo   usar tu propio dominio (debe apuntar a la IP del servidor)
#   RAMA=main                usar otra rama del repositorio
set -euo pipefail

# Al actualizar, git reemplaza este mismo archivo: nos ejecutamos desde una copia.
if [ -z "${AUTOVENTA_COPIA:-}" ]; then
  COPIA="$(mktemp /tmp/instalar-autoventa.XXXXXX.sh)"
  cp "$0" "$COPIA"
  AUTOVENTA_COPIA=1 exec bash "$COPIA" "$@"
fi

REPO_URL="${REPO_URL:-https://github.com/VladySoto/AutoVenta.git}"
RAMA="${RAMA:-}"
DIR="/opt/autoventa"
CODIGO="$DIR/codigo"
ENV_FILE="$DIR/config.env"
RESPALDOS="$DIR/respaldos"
RED="autoventa-red"

paso() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
error() { printf '\n\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || error "Ejecuta con sudo: sudo bash $0"
command -v apt-get >/dev/null || error "Este script es para Ubuntu o Debian."

paso "Instalando Docker y herramientas"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y docker.io git curl openssl ca-certificates iptables-persistent
systemctl enable --now docker

paso "Descargando el código"
mkdir -p "$DIR" "$RESPALDOS"
if [ -d "$CODIGO/.git" ]; then
  git -C "$CODIGO" fetch --depth 1 origin ${RAMA:+"$RAMA"}
  git -C "$CODIGO" reset --hard FETCH_HEAD
else
  git clone --depth 1 ${RAMA:+--branch "$RAMA"} "$REPO_URL" "$CODIGO"
fi

if [ ! -f "$ENV_FILE" ]; then
  paso "Configuración inicial"
  echo "Crea el usuario para entrar al panel (/admin)."
  while true; do
    read -r -p "Usuario (3 a 30 letras minúsculas o números, sin espacios): " ADMIN_USER </dev/tty
    ADMIN_USER="$(printf '%s' "$ADMIN_USER" | tr '[:upper:]' '[:lower:]')"
    if printf '%s' "$ADMIN_USER" | grep -Eq '^[a-z0-9._-]{3,30}$'; then break; fi
    echo "Usuario no válido, intenta de nuevo."
  done
  while true; do
    read -r -s -p "Contraseña (mínimo 8 caracteres): " ADMIN_PASSWORD </dev/tty; echo
    read -r -s -p "Repite la contraseña: " ADMIN_PASSWORD2 </dev/tty; echo
    if [ "${#ADMIN_PASSWORD}" -lt 8 ]; then echo "Muy corta, intenta de nuevo."
    elif [ "$ADMIN_PASSWORD" != "$ADMIN_PASSWORD2" ]; then echo "No coinciden, intenta de nuevo."
    else break; fi
  done
  umask 077
  cat > "$ENV_FILE" <<EOF
NODE_ENV=production
DATA_DIR=/data
PORT=3000
SESSION_SECRET=$(openssl rand -hex 32)
ADMIN_USER=$ADMIN_USER
ADMIN_PASSWORD=$ADMIN_PASSWORD
EOF
  chmod 600 "$ENV_FILE"
fi

# Dirección web: tu dominio, o una gratis basada en la IP (ej. 129-151-10-20.sslip.io)
if [ -z "${DOMINIO:-}" ] && [ -f "$DIR/dominio" ]; then DOMINIO="$(cat "$DIR/dominio")"; fi
if [ -z "${DOMINIO:-}" ]; then
  IP="$(curl -fsS --max-time 10 https://api.ipify.org || curl -fsS --max-time 10 https://ifconfig.me || true)"
  [ -n "$IP" ] || error "No pude averiguar la IP pública. Ejecuta de nuevo con DOMINIO=... delante."
  DOMINIO="${IP//./-}.sslip.io"
fi
echo "$DOMINIO" > "$DIR/dominio"

paso "Abriendo los puertos 80 y 443 en el firewall del servidor"
for PUERTO in 80 443; do
  iptables -C INPUT -p tcp --dport "$PUERTO" -j ACCEPT 2>/dev/null \
    || iptables -I INPUT 1 -p tcp --dport "$PUERTO" -j ACCEPT
done
netfilter-persistent save >/dev/null 2>&1 || true

paso "Construyendo el sistema (la primera vez tarda unos minutos)"
docker build -t autoventa "$CODIGO"
docker network inspect "$RED" >/dev/null 2>&1 || docker network create "$RED" >/dev/null

paso "Iniciando el sistema"
docker rm -f autoventa >/dev/null 2>&1 || true
docker run -d --name autoventa --restart unless-stopped --network "$RED" \
  --env-file "$ENV_FILE" -v autoventa-datos:/data autoventa >/dev/null

paso "Iniciando HTTPS para $DOMINIO"
cat > "$DIR/Caddyfile" <<EOF
$DOMINIO {
  encode gzip
  request_body {
    max_size 120MB
  }
  reverse_proxy autoventa:3000
}
EOF
docker rm -f autoventa-https >/dev/null 2>&1 || true
docker run -d --name autoventa-https --restart unless-stopped --network "$RED" \
  -p 80:80 -p 443:443 \
  -v "$DIR/Caddyfile:/etc/caddy/Caddyfile:ro" -v caddy-datos:/data -v caddy-config:/config \
  caddy:2 >/dev/null

paso "Programando copia de seguridad diaria (3:00 a. m., guarda las últimas 14)"
cat > /etc/cron.d/autoventa-respaldo <<EOF
0 3 * * * root docker exec autoventa node scripts/respaldo.js >/dev/null && docker run --rm -v autoventa-datos:/data:ro -v $RESPALDOS:/r alpine sh -c 'cd /data && tar czf /r/autoventa-\$(date +\%Y\%m\%d).tar.gz respaldo.db \$(ls -d uploads 2>/dev/null)' && ls -1t $RESPALDOS/autoventa-*.tar.gz | tail -n +15 | xargs -r rm -f
EOF
chmod 644 /etc/cron.d/autoventa-respaldo

paso "Comprobando"
for _ in $(seq 1 30); do
  if docker exec autoventa node -e "fetch('http://127.0.0.1:3000/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
    OK=1; break
  fi
  sleep 2
done
[ "${OK:-0}" = 1 ] || { docker logs --tail 30 autoventa; error "El sistema no arrancó. Revisa los mensajes de arriba."; }

cat <<EOF

=====================================================================
 ✅ AutoVenta está funcionando
    Catálogo:  https://$DOMINIO
    Panel:     https://$DOMINIO/admin

 Si la página no abre en 2-3 minutos, revisa que en Oracle Cloud
 estén abiertos los puertos 80 y 443 (ver la guía, paso 4).

 Copias de seguridad diarias en: $RESPALDOS
 Para actualizar: sudo bash $CODIGO/scripts/instalar-servidor.sh
=====================================================================
EOF
