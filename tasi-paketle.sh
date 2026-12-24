#!/usr/bin/env bash
# Sistemi başka bir sunucuya taşımak için tek bir arşiv dosyası hazırlar.
# Kullanım: sudo ./tasi-paketle.sh
# Yeni sunucuda:  sudo mkdir -p /opt && sudo tar xzf sinav-tasima-*.tar.gz -C /opt && cd /opt/sinav-sistemi && sudo ./kur.sh
set -euo pipefail
cd "$(dirname "$0")"
if [ "$(id -u)" -ne 0 ]; then echo "Lütfen sudo ile çalıştırın: sudo ./tasi-paketle.sh"; exit 1; fi
DIR=$(pwd); NAME=$(basename "$DIR"); PARENT=$(dirname "$DIR")
OUT="$PARENT/sinav-tasima-$(date +%Y%m%d-%H%M).tar.gz"
echo ">> Sistem durduruluyor (veritabanı tutarlı kopyalansın diye)..."
docker compose --profile caddy --profile tunnel stop
echo ">> Arşiv hazırlanıyor: $OUT"
tar czf "$OUT" -C "$PARENT" "$NAME"
echo ">> Sistem yeniden başlatılıyor..."
bash kur.sh >/dev/null 2>&1 || docker compose start
ls -lh "$OUT"
echo
echo "Yeni sunucuya kopyalayın:   scp $OUT kullanici@YENI_SUNUCU:~"
echo "Yeni sunucuda çalıştırın:    sudo mkdir -p /opt && sudo tar xzf ~/$(basename "$OUT") -C /opt && cd /opt/$NAME && sudo ./kur.sh"
echo
echo "NOT: Taşıdıktan sonra eski sunucudaki sistemi kapatın (sudo docker compose --profile caddy --profile tunnel down),"
echo "     iki kopya aynı anda kullanılırsa veriler ayrışır. Alan adı varsa DNS kaydını yeni IP'ye çevirin."
