# Siber Güvenlik Akademisi Sınav Sistemi
FROM node:22-alpine
RUN apk add --no-cache tzdata su-exec
ENV NODE_ENV=production TZ=Europe/Istanbul TZ_SINAV=Europe/Istanbul DATA_DIR=/data PORT=3000
WORKDIR /app
COPY app/ /app/
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh && mkdir -p /data
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:3000/saglik || exit 1
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "--no-warnings", "server.js"]
