# The end-to-end walks in a container: the same walks as `npm run e2e`, headless, on Playwright's own image.
# The image holds only what the repo holds. The walks run with the container's network off (see compose.yaml).
FROM mcr.microsoft.com/playwright:v1.65.2-noble
ENV NEXT_TELEMETRY_DISABLED=1 E2E_NETWORK=none CI=1
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm run build:cli
# The package is packed and installed into the test repo now, while the build has the network.
ENV E2E_BASE=/walks
RUN node scripts/e2e.mjs --install-only
CMD ["node", "scripts/e2e.mjs"]
