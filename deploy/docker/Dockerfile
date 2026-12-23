# syntax=docker/dockerfile:1
FROM docker.io/library/node:24-alpine AS build
WORKDIR /app
RUN npm install --global corepack@latest && corepack enable pnpm
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY apps/server apps/server
COPY apps/web apps/web
RUN pnpm build

# Прод-зависимости ставим отдельным слоем: в рантайме npm/corepack не нужны.
FROM docker.io/library/node:24-alpine AS proddeps
WORKDIR /app
RUN npm install --global corepack@latest && corepack enable pnpm
ENV NODE_ENV=production
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile --prod --filter @stockexchange/server

FROM docker.io/library/node:24-alpine
# Обновляем OS-пакеты (CVE в busybox/ssl_client) и вычищаем npm/corepack —
# рантайму нужен только node, меньше поверхность атаки и мусора в сканах.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
 && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
          /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
ENV NODE_ENV=production
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY --from=proddeps /app/node_modules node_modules
COPY --from=proddeps /app/apps/server/node_modules apps/server/node_modules
RUN mkdir -p /data && chown node:node /data
COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/web/dist apps/web/dist
ENV PORT=8080
ENV HOST=0.0.0.0
ENV DB_PATH=/data/stockexchange.sqlite
ENV WEB_DIST=/app/apps/web/dist
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=1m --timeout=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/server/dist/index.js"]
