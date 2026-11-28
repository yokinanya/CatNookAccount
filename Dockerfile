# 前后端一体化镜像：后端进程同时提供 API、OIDC 发现端点和前端静态资源

FROM node:24-bookworm-slim AS frontend-builder

WORKDIR /app/frontend

RUN corepack enable && corepack prepare pnpm@11.1.3 --activate

COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY frontend/ ./
RUN pnpm build

FROM node:24-bookworm-slim AS backend-builder

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.1.3 --activate

COPY backend/package.json backend/pnpm-lock.yaml backend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY backend/ ./
RUN pnpm build
RUN pnpm prune --prod

FROM node:24-bookworm-slim AS runtime

ENV NODE_ENV=production
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.1.3 --activate

COPY --from=backend-builder /app/package.json /app/pnpm-lock.yaml ./
COPY --from=backend-builder /app/node_modules ./node_modules
COPY --from=backend-builder /app/dist ./dist
COPY --from=backend-builder /app/scripts ./scripts
COPY --from=backend-builder /app/sql ./sql
COPY --from=backend-builder /app/template ./template
COPY --from=frontend-builder /app/frontend/dist ./public

# 运行用户只需要写日志目录，配置目录以只读方式挂载
RUN mkdir -p /app/logs && chown -R node:node /app/logs

USER node

EXPOSE 1239

CMD ["node", "dist/main.js"]
