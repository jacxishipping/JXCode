FROM node:22-alpine
WORKDIR /app
COPY wren-connect.mjs ./
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 STUDIO_DIR=/app/studio
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/health || exit 1
CMD ["node", "wren-connect.mjs"]
