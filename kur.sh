#!/usr/bin/env bash
# Sınav sistemini kurar ya da yeniden başlatır. Taşınan bir klasörde de aynen çalışır.
# Kullanım: sudo ./kur.sh
set -euo pipefail
cd "$(dirname "$0")"
if [ "$(id -u)" -ne 0 ]; then echo "Lütfen sudo ile çalıştırın: sudo ./kur.sh"; exit 1; fi

if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  echo ">> Docker kuruluyor (internet gerekir)..."
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker >/dev/null 2>&1 || true

[ -f .env ] || cp .env.example .env
mkdir -p data caddy/data caddy/config
chmod +x kur.sh tasi-paketle.sh docker-entrypoint.sh 2>/dev/null || true

PROFILE="--profile caddy"
if ss -ltn 2>/dev/null | grep -qE ':(80|443)\s' && ! docker ps --format '{{.Names}}' | grep -q '^sinav-caddy$'; then
  echo ">> 80/443 portlarını başka bir web sunucusu kullanıyor. Yalnızca uygulama başlatılıyor (127.0.0.1:3000)."
  echo "   Mevcut web sunucunuzdan 127.0.0.1:3000 adresine yönlendirme yapın (README, Klasör yapısı)."
  PROFILE=""
fi

# Web sunucusu (Caddy) ayarı .env'deki SITE_ADRESI'ne göre oluşturulur.
SITE=$(grep -E '^SITE_ADRESI=' .env | tail -1 | cut -d= -f2- | tr -d ' "'"'"'\r')
[ -n "$SITE" ] || SITE=":80"
{
  echo "# Bu dosya kur.sh tarafından .env'deki SITE_ADRESI'ne göre oluşturulur; elle düzenlemeyin."
  echo "(uygulama) {"
  echo "	encode gzip"
  echo "	request_body {"
  echo "		max_size 32MB"
  echo "	}"
  echo "	reverse_proxy sinav:3000"
  echo "}"
  if [ "$SITE" = ":80" ] || [ "$SITE" = "http://" ]; then
    echo ":80 {"; echo "	import uygulama"; echo "}"
  else
    echo "# Alan adı: HTTPS (Let's Encrypt sertifikası otomatik)"
    echo "$SITE {"; echo "	import uygulama"; echo "}"
    echo "# IP adresiyle ya da başka adla gelenler: HTTP (kurum içi erişim)"
    echo "http:// {"; echo "	import uygulama"; echo "}"
  fi
} > caddy/Caddyfile

# Cloudflare Tunnel (.env içinde TUNNEL_TOKEN doluysa)
TOKEN=$(grep -E '^TUNNEL_TOKEN=' .env | tail -1 | cut -d= -f2- | tr -d ' "'"'"'\r')
TUNNEL=""
if [ -n "$TOKEN" ]; then
  TUNNEL="--profile tunnel"
  if [ "$SITE" != ":80" ] && [ "$SITE" != "http://" ]; then
    echo "!! TUNNEL_TOKEN tanımlıyken SITE_ADRESI=:80 olmalı (HTTPS'i Cloudflare verir). .env dosyasını düzeltin."
    exit 1
  fi
else
  docker compose --profile tunnel stop tunnel >/dev/null 2>&1 || true
  docker compose --profile tunnel rm -f tunnel >/dev/null 2>&1 || true
fi

echo ">> Sistem derleniyor ve başlatılıyor..."
docker compose $PROFILE $TUNNEL up -d --build
[ -n "$PROFILE" ] && docker compose $PROFILE restart caddy >/dev/null 2>&1 || true

echo ">> Sistemin hazır olması bekleniyor..."
for i in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:3000/saglik >/dev/null 2>&1; then break; fi
  sleep 2
done
curl -fsS http://127.0.0.1:3000/saglik >/dev/null && echo ">> Sistem çalışıyor." || { echo "!! Sistem yanıt vermiyor. Kayıtlar: docker compose logs sinav"; exit 1; }

IP=$(hostname -I 2>/dev/null | awk '{print $1}')
echo
if [ -z "$PROFILE" ]; then echo "   Adres: web sunucunuzda yönlendirmeyi yaptıktan sonra kendi alan adınız"
elif [ -n "$TUNNEL" ]; then
  TADR=$(grep -E '^TUNNEL_ADRES=' .env | tail -1 | cut -d= -f2- | tr -d ' "'"'"'\r')
  echo "   Adres (internetten ve kurum içinden, HTTPS): https://${TADR:-ALAN-ADINIZ}"
  echo "   Adres (kurum içinden, IP):                   http://$IP"
  echo "   Tünel durumu: sudo docker compose --profile tunnel logs --tail 20 tunnel"
elif [ "$SITE" = ":80" ] || [ "$SITE" = "http://" ]; then echo "   Adres: http://$IP"
else
  echo "   Adres (internetten, HTTPS): https://$SITE"
  echo "   Adres (kurum içinden, IP):  http://$IP"
  echo "   Sertifika durumu: sudo docker compose logs caddy | grep -i -E 'certificate|error'"
fi
if [ -f data/ILK-YONETICI-KODU.txt ]; then
  echo; cat data/ILK-YONETICI-KODU.txt
fi
