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
  echo "   Mevcut web sunucunuzdan yönlendirme için KURULUM.md 'Yol B' bölümüne bakın."
  PROFILE=""
fi

echo ">> Sistem derleniyor ve başlatılıyor..."
docker compose $PROFILE up -d --build

echo ">> Sistemin hazır olması bekleniyor..."
for i in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:3000/saglik >/dev/null 2>&1; then break; fi
  sleep 2
done
curl -fsS http://127.0.0.1:3000/saglik >/dev/null && echo ">> Sistem çalışıyor." || { echo "!! Sistem yanıt vermiyor. Kayıtlar: docker compose logs sinav"; exit 1; }

SITE=$(grep -E '^SITE_ADRESI=' .env | cut -d= -f2- | tr -d ' "')
IP=$(hostname -I 2>/dev/null | awk '{print $1}')
echo
if [ -z "$PROFILE" ]; then echo "   Adres: web sunucunuzda yönlendirmeyi yaptıktan sonra kendi alan adınız"
elif [ "$SITE" = ":80" ] || [ -z "$SITE" ]; then echo "   Adres: http://$IP"
else echo "   Adres: https://$SITE"; fi
if [ -f data/ILK-YONETICI-KODU.txt ]; then
  echo; cat data/ILK-YONETICI-KODU.txt
fi
