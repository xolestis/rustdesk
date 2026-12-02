ARG NODE_IMAGE
FROM ${NODE_IMAGE}
ARG KIT_COMMIT
LABEL org.opencontainers.image.source="https://github.com/xolestis/rustdesk" \
      org.opencontainers.image.revision=${KIT_COMMIT}
RUN apk upgrade --no-cache && mkdir /input /state && touch /input/.sindora /state/.sindora \
    && chown -R node:node /input /state \
    && rm -rf /usr/local/lib/node_modules/npm /opt/yarn-* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
COPY deployment/v6/src/collector.mjs deployment/v6/src/native.mjs deployment/v6/src/logs.mjs deployment/v6/src/io.mjs ./
COPY deployment/v7/collector/export-identities.mjs ./
USER 1000:1000
ENTRYPOINT ["node","/app/collector.mjs"]
