# jnk-portal no nc-rrcm (contingência da conta da DigitalOcean, bloqueada em 30/11/2026).
# Uma imagem para a API, as migrations e os jobs agendados (supercronic). O site vai no nginx (web.Dockerfile).
# Mantém as devDependencies: migrations e crons rodam com tsx, como no App Platform.
FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates tzdata \
 && rm -rf /var/lib/apt/lists/*

ENV SUPERCRONIC_URL=https://github.com/aptible/supercronic/releases/download/v0.2.52/supercronic-linux-amd64 \
    SUPERCRONIC_SHA1SUM=ceb24d8f00dd413eae87e7ff0b3b10d065acbf98 \
    SUPERCRONIC=supercronic-linux-amd64
RUN curl -fsSLO "$SUPERCRONIC_URL" \
 && echo "${SUPERCRONIC_SHA1SUM}  ${SUPERCRONIC}" | sha1sum -c - \
 && chmod +x "$SUPERCRONIC" \
 && mv "$SUPERCRONIC" "/usr/local/bin/${SUPERCRONIC}" \
 && ln -s "/usr/local/bin/${SUPERCRONIC}" /usr/local/bin/supercronic

WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/portal/package.json apps/portal/
RUN npm ci

COPY packages packages
COPY apps/api apps/api
COPY downloads downloads
RUN npm run build:shared && npm run build:api

COPY deploy/nc-rrcm/crontab /app/crontab

ENV NODE_ENV=production TZ=America/Sao_Paulo PORT=3001
RUN useradd --system --uid 10001 --home-dir /app jnk && chown -R jnk /app
USER jnk
EXPOSE 3001
CMD ["npm", "run", "start", "--workspace=apps/api"]
