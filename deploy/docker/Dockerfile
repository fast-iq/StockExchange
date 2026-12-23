# syntax=docker/dockerfile:1
FROM docker.io/library/node:24-alpine AS build
WORKDIR /app
RUN npm install --global corepack@latest && corepack enable pnpm
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile
COPY apps/server apps/server
RUN pnpm --filter @stockexchange/server build

FROM docker.io/library/node:24-alpine
WORKDIR /app
RUN npm install --global corepack@latest && corepack enable pnpm
ENV NODE_ENV=production
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile --prod --filter @stockexchange/server \
  && mkdir -p /data && chown node:node /data
COPY --from=build /app/apps/server/dist apps/server/dist
ENV PORT=8080
ENV HOST=0.0.0.0
ENV DB_PATH=/data/stockexchange.sqlite
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=1m --timeout=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/server/dist/index.js"]
