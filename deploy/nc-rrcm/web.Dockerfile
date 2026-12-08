# Site (apps/portal) para o nc-rrcm: build do Vite + nginx servindo o SPA e repassando /api e /downloads.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/portal/package.json apps/portal/
RUN npm ci
COPY packages packages
COPY apps/portal apps/portal
ENV VITE_API_URL=/api VITE_APP_VERSION=0.1.0
RUN npm run build:shared && npm run build:portal

FROM nginx:1.27-alpine
COPY deploy/nc-rrcm/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/portal/dist /usr/share/nginx/html
