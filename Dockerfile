# ─── مرحلة البناء ───────────────────────────────────────────────────
FROM node:lts-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci

COPY . .
RUN npm run build -w @taxi/api && npm run build -w @taxi/web

# ─── مرحلة التشغيل ──────────────────────────────────────────────────
FROM node:lts-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev
# فحص سريع أن better-sqlite3 يعمل على الخادم (يفشل البناء مبكراً إن لم تتوفر النسخة الجاهزة)
RUN node -e "require('better-sqlite3')"

COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/web/dist apps/web/dist

WORKDIR /app/apps/api
ENV WEB_DIST=/app/apps/web/dist
EXPOSE 4000
CMD ["node", "dist/index.js"]
