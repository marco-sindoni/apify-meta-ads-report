# Build stage
FROM apify/actor-node:22 AS builder

# OpenUI packages send install telemetry unless disabled.
ENV DO_NOT_TRACK=1 OPENUI_TELEMETRY_DISABLED=1

COPY --chown=myuser package*.json ./
RUN npm ci --include=dev --audit=false

COPY --chown=myuser . ./
RUN npm run build

# Runtime stage
FROM apify/actor-node:22

ENV DO_NOT_TRACK=1 OPENUI_TELEMETRY_DISABLED=1

COPY --chown=myuser package*.json ./
RUN npm ci --omit=dev --omit=optional --audit=false \
    && echo "Installed NPM packages:" \
    && (npm list --omit=dev --all || true) \
    && echo "Node.js version:" && node --version

COPY --from=builder --chown=myuser /usr/src/app/dist ./dist
COPY --chown=myuser .actor ./.actor

CMD ["npm", "run", "start", "--silent"]
