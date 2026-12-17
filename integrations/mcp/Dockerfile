# Build from the unpacked portable ZIP or dist/mcp. No npm or post-install scripts.
FROM node:22-alpine
WORKDIR /opt/ucuzubul
COPY --chmod=0444 ucuzubul.mjs LICENSE THIRD-PARTY-NOTICES.txt ./
USER node
ENV NODE_ENV=production
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s --start-period=8s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3100/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
ENTRYPOINT ["node", "ucuzubul.mjs", "--http", "--host", "0.0.0.0", "--port", "3100"]
