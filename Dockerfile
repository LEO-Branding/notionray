# One build stage feeds both runtime images of docker-compose.yml.
# Its output is plain JS, so a multi-platform build runs it once, natively.
FROM --platform=$BUILDPLATFORM node:22-bookworm AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/package-lock.json ./server/
RUN npm ci && npm ci --prefix server
COPY . .
# The build context has no .git, so version.json takes its sha from here.
ARG GIT_SHA=000000000000
RUN GIT_SHA="$GIT_SHA" npm run build \
 && npm run build:agent \
 && npm run build --prefix server

FROM node:22-bookworm-slim AS server
ENV NODE_ENV=production \
    BIND_HOST=0.0.0.0 \
    PORT=8787 \
    COLLAB_PORT=8788 \
    PUBLIC_SHELL_PATH=/app/dist/public.html
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/server/dist ./dist
COPY --from=build /app/server/agent-bundle ./agent-bundle
COPY --from=build /app/dist/public.html /app/dist/public.html
WORKDIR /app
USER node
EXPOSE 8787 8788
CMD ["node", "server/dist/index.js"]

FROM caddy:2 AS web
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
