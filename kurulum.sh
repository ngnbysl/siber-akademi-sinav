#!/usr/bin/env bash
# Sınav sistemini GitHub'dan indirip kurar; kuruluysa günceller.
# Kullanım: curl -fsSL https://raw.githubusercontent.com/ngnbysl/siber-akademi-sinav/main/kurulum.sh | sudo bash
set -euo pipefail
REPO=https://github.com/ngnbysl/siber-akademi-sinav.git
DIR=/opt/sinav-sistemi
if [ "$(id -u)" -ne 0 ]; then echo "Lütfen sudo ile çalıştırın."; exit 1; fi
if ! command -v git >/dev/null 2>&1; then
  echo ">> git kuruluyor..."
  apt-get update -qq && apt-get install -y -qq git
fi
if [ -d "$DIR/.git" ]; then
  echo ">> Mevcut kurulum güncelleniyor: $DIR"
  git -C "$DIR" fetch -q origin main
  git -C "$DIR" reset -q --hard origin/main
elif [ -d "$DIR" ] && [ -n "$(ls -A "$DIR" 2>/dev/null)" ]; then
  echo ">> $DIR dolu ama GitHub'a bağlı değil. Veriler korunarak bağlanıyor..."
  git -C "$DIR" init -q
  git -C "$DIR" remote add origin "$REPO" 2>/dev/null || git -C "$DIR" remote set-url origin "$REPO"
  git -C "$DIR" fetch -q origin main
  git -C "$DIR" reset -q --hard origin/main
  git -C "$DIR" branch -q -M main
  git -C "$DIR" branch -q --set-upstream-to=origin/main main
else
  echo ">> İndiriliyor: $REPO -> $DIR"
  git clone -q "$REPO" "$DIR"
fi
cd "$DIR"
bash kur.sh
