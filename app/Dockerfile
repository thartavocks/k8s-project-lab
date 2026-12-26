# ---------- Stage 1: install dependency ----------
# npm cuma dibutuhin di sini (waktu build).
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev --ignore-scripts && npm cache clean --force

# ---------- Stage 2: image akhir (yang di-deploy) ----------
FROM node:22-alpine

# Buang package manager bawaan base image (npm, npx, corepack, yarn).
# Isinya banyak library (tar, cross-spawn, dll) yang sering kena CVE,
# padahal app cuma butuh "node" buat jalan.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg

WORKDIR /app
ENV NODE_ENV=production

# Ambil hasil install dari stage 1 aja — npm-nya nggak ikut kebawa
COPY --from=deps /app/node_modules ./node_modules
COPY package.json server.js ./

USER node
EXPOSE 3000
CMD ["node", "server.js"]
