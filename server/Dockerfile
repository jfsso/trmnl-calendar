# Build from the repository root: docker build -f server/Dockerfile -t trmnl-calendar-server .
FROM node:26-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-fund --no-audit
COPY core core
COPY server/index.js server/index.js
USER node
EXPOSE 5000
CMD ["node", "server/index.js", "server"]
