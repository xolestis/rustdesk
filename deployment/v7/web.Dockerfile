ARG NODE_IMAGE
ARG NGINX_IMAGE
FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV CI=1 HUSKY=0
COPY package.json package-lock.json .npmrc ./
RUN npm ci --registry=https://registry.npmjs.org --replace-registry-host=registry.npmmirror.com --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run postinstall && npm run build \
    && cp sindora-source.tar.gz dist/ \
    && cp LICENSE dist/frontend-license.txt

FROM ${NGINX_IMAGE}
ARG SOURCE_COMMIT
ARG KIT_COMMIT
LABEL org.opencontainers.image.source="https://github.com/xolestis/rustdesk" \
      org.opencontainers.image.revision=${KIT_COMMIT} \
      org.opencontainers.image.licenses="AGPL-3.0" \
      fr.sindora.databk.revision=${SOURCE_COMMIT}
USER root
RUN apk upgrade --no-cache
COPY --from=build /app/dist/ /usr/share/nginx/html/
COPY sindora-nginx.conf /etc/nginx/nginx.conf
COPY sindora-proxy.conf /etc/nginx/sindora-proxy.conf
USER 101:101
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]
