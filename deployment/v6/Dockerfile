ARG NODE_IMAGE=node:24.22.3-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5
FROM ${NODE_IMAGE} AS builder
WORKDIR /workspace/deployment/v6
COPY deployment/v6/package.json deployment/v6/package-lock.json ./
RUN npm ci --no-audit --no-fund --registry=https://registry.npmjs.org
COPY deployment/v6/build.mjs ./
COPY deployment/v6/src ./src
COPY deployment/v6/web ./web
COPY branding /workspace/branding
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN apk upgrade --no-cache \
    && mkdir -p /data /state /input \
    && touch /data/.sindora /state/.sindora /input/.sindora \
    && chown -R 1000:1000 /data /state /input \
    && rm -rf /usr/local/lib/node_modules/npm /opt/yarn-* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg
USER 1000:1000

FROM runtime AS web
ARG REVISION
LABEL org.opencontainers.image.source="https://github.com/xolestis/rustdesk" \
      org.opencontainers.image.revision=${REVISION}
COPY --from=builder /workspace/deployment/v6/dist/server.mjs /workspace/deployment/v6/dist/backup.mjs ./
COPY --from=builder /workspace/deployment/v6/dist/web ./web
COPY --from=builder /workspace/deployment/v6/node_modules ./node_modules
ENTRYPOINT ["node","/app/server.mjs"]

FROM runtime AS collector
ARG REVISION
LABEL org.opencontainers.image.source="https://github.com/xolestis/rustdesk" \
      org.opencontainers.image.revision=${REVISION}
COPY --from=builder /workspace/deployment/v6/dist/collector.mjs /workspace/deployment/v6/dist/export-registry.mjs ./
ENTRYPOINT ["node","/app/collector.mjs"]
