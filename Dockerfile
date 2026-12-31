# The storefront and admin as a container, for a server that runs Docker
# (staging). Node 26.15.1 with npm 11.21.3, the versions package.json demands.
FROM node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS build
WORKDIR /storefront
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json .npmrc ./
# The install's own step builds the theme fonts from the source, which is not
# copied yet. It runs below, once the source is here.
RUN npm ci --ignore-scripts
COPY . .
# Whether this server resizes photos, the one picture host it may fetch them
# from, and the picture storage the admin may upload to (README, "Photos").
# deploy.sh passes all three from deploy/.env. Off when they are not given.
ARG PHOTO_RESIZE=""
ARG MEDIA_PUBLIC_ORIGIN=""
ARG MEDIA_UPLOAD_ORIGIN=""
ENV PHOTO_RESIZE=$PHOTO_RESIZE MEDIA_PUBLIC_ORIGIN=$MEDIA_PUBLIC_ORIGIN MEDIA_UPLOAD_ORIGIN=$MEDIA_UPLOAD_ORIGIN
RUN npm run fonts && npm run build && npm prune --omit=dev --ignore-scripts

FROM node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214
WORKDIR /storefront
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
# The same three as the build had, so the pages and the server always agree.
ARG PHOTO_RESIZE=""
ARG MEDIA_PUBLIC_ORIGIN=""
ARG MEDIA_UPLOAD_ORIGIN=""
ENV PHOTO_RESIZE=$PHOTO_RESIZE MEDIA_PUBLIC_ORIGIN=$MEDIA_PUBLIC_ORIGIN MEDIA_UPLOAD_ORIGIN=$MEDIA_UPLOAD_ORIGIN
COPY --from=build --chown=node:node /storefront/package.json /storefront/next.config.ts ./
COPY --from=build --chown=node:node /storefront/node_modules ./node_modules
COPY --from=build --chown=node:node /storefront/public ./public
COPY --from=build --chown=node:node /storefront/.next ./.next
USER node
# STOREFRONT_PORT and the address to listen on come from deploy/compose.yaml.
CMD ["sh", "-c", "exec node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port ${STOREFRONT_PORT:-3100}"]
