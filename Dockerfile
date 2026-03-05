# Dockerfile
# Shared image for all Terra Viva node daemons
# Build arg NODE_NAME determines which node daemon runs

FROM node:20-alpine

# Build argument — set at build time per node
ARG NODE_NAME
ENV NODE_NAME=${NODE_NAME}

WORKDIR /app

# Install dependencies first (layer caching)
COPY package.json .
RUN npm install --omit=dev

# Copy source
COPY shared/ ./shared/
COPY nodes/${NODE_NAME}/ ./nodes/${NODE_NAME}/

# Non-root user for security
RUN addgroup -S terra && adduser -S terra -G terra
USER terra

CMD ["node", "--experimental-vm-modules", "nodes/${NODE_NAME}/index.js"]
