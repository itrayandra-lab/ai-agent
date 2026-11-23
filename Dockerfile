# RAIVERSE AGENT: satu image untuk lokal dan VPS. Panduan: docs/DOCKER.md
# Node 24 punya node:sqlite bawaan (dipakai penyimpanan P7), tanpa paket tambahan.
FROM node:24-slim AS app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4400 \
    DATA_DIR=/app/data
WORKDIR /app

# Dependensi dulu supaya lapisan ini di-cache selama package*.json tidak berubah.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# Kode aplikasi. Yang tidak perlu dikecualikan lewat .dockerignore.
COPY server ./server
COPY public ./public
COPY scripts ./scripts
COPY integrations ./integrations
COPY tools ./tools

# Data (database, catatan, kunci) HARUS di volume, bukan di image.
RUN mkdir -p /app/data && chown -R node:node /app
VOLUME ["/app/data"]
USER node
EXPOSE 4400

# Sehat = server menjawab HTTP (401 karena belum login juga berarti hidup).
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4400)+'/api/auth/me').then(()=>process.exit(0),()=>process.exit(1))"

CMD ["node", "server/index.js"]
