FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json tsconfig.json vite.config.ts ./
COPY packages/core/package.json packages/core/tsconfig.json ./packages/core/
COPY packages/mcp/package.json packages/mcp/tsconfig.json ./packages/mcp/
COPY packages/api/package.json packages/api/tsconfig.json ./packages/api/
COPY packages/sdk-ts/package.json packages/sdk-ts/tsconfig.json ./packages/sdk-ts/

RUN npm ci --legacy-peer-deps --ignore-scripts --no-audit --no-fund

COPY . .

RUN npm run build --workspaces --if-present && npm run build

FROM node:22-alpine AS runtime

WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/.output ./.output
COPY --from=builder /app/public ./public

RUN mkdir -p /app/.ucuzubul && chown -R node:node /app
USER node

EXPOSE 3001 3100 4173

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.UCUZUBUL_API_PORT || 3001) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "packages/api/dist/cli.js"]
