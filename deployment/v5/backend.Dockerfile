ARG NODE_IMAGE
FROM ${NODE_IMAGE} AS build
WORKDIR /app
RUN apk upgrade --no-cache && apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund \
    && node -e "require('sqlite3'); require('sharp')"

FROM ${NODE_IMAGE}
ARG SOURCE_COMMIT
ARG KIT_COMMIT
LABEL org.opencontainers.image.source="https://github.com/xolestis/rustdesk" \
      org.opencontainers.image.revision=${KIT_COMMIT} \
      org.opencontainers.image.licenses="AGPL-3.0" \
      fr.sindora.databk.revision=${SOURCE_COMMIT}
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data HOME=/data APP_VERSION=1.12.0
RUN apk upgrade --no-cache && mkdir /data && touch /data/.sindora-volume \
    && chown -R node:node /data \
    && rm -rf /usr/local/lib/node_modules/npm /opt/yarn-* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json /app/package-lock.json /app/LICENSE ./
COPY network/tcp-observation.js ./network/
COPY sindora-verify.mjs ./
USER 1000:1000
HEALTHCHECK --interval=5s --timeout=3s --start-period=20s --retries=12 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/login-options').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["sh", "-ec", "umask 077; node dist/main.js migrate; exec node dist/main.js"]
