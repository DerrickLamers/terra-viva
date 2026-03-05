# compositor/Dockerfile
# The compositor runs on Node 1 alongside Redis
# Needs the full source tree including public/ for serving the frontend

FROM node:20-alpine

WORKDIR /app

COPY package.json .
RUN npm install --omit=dev

# Compositor needs everything
COPY shared/   ./shared/
COPY compositor/ ./compositor/
COPY public/   ./public/

RUN addgroup -S terra && adduser -S terra -G terra
USER terra

EXPOSE 3000

CMD ["node", "compositor/index.js"]
