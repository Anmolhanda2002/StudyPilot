# syntax=docker/dockerfile:1.7
# Build from the repository root:  docker build -f apps/api/Dockerfile -t asp-api .
# The same image runs the API (default) and the worker (command: node dist/worker.js).

FROM node:22-slim AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
RUN npm ci --workspace @asp/api --include-workspace-root
COPY apps/api apps/api
RUN npm run build -w @asp/api

FROM node:22-slim AS prod-deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
RUN npm ci --workspace @asp/api --omit=dev \
 && mkdir -p apps/api/node_modules \
 && npm cache clean --force

FROM node:22-slim AS runtime
ENV NODE_ENV=production \
    STORAGE_LOCAL_DIR=/data/storage
# Keep the workspace layout so hoisted (/repo/node_modules) and nested dependencies both resolve.
WORKDIR /repo/apps/api
COPY --from=prod-deps /repo/node_modules /repo/node_modules
COPY --from=prod-deps /repo/apps/api/node_modules ./node_modules
COPY --from=build /repo/apps/api/dist ./dist
COPY apps/api/package.json ./package.json
RUN mkdir -p /data/storage && chown -R node:node /data
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]
