FROM node:26-slim

WORKDIR /app

COPY backend/package*.json ./backend/
RUN npm --prefix backend ci --omit=dev

COPY web/package*.json ./web/
RUN npm --prefix web ci

COPY package.json ./
COPY backend ./backend
COPY web ./web

RUN npm --prefix web run build

ENV NODE_ENV=production
ENV PORT=4000
ENV HOST=0.0.0.0
ENV LUCKORA_DB_PATH=/app/data/luckora.db

RUN mkdir -p /app/data
EXPOSE 4000

CMD ["node", "backend/src/server.js"]
