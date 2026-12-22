#!/bin/sh
# Veri klasörünü uygulama kullanıcısına verip yetkisiz kullanıcıyla çalıştırır.
set -e
mkdir -p /data
chown -R node:node /data
exec su-exec node "$@"
