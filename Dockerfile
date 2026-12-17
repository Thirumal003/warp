# ---- Build stage ----
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tailwind.config.js index.html ./
COPY scripts/ scripts/
COPY src/ src/
COPY public/ public/
COPY server/ server/
RUN npm run build

# ---- Runtime stage ----
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist
COPY server/ ./server/
COPY public/ ./public/

# Chat history and uploads live here; mount a volume on this path.
RUN mkdir -p /app/data
VOLUME /app/data

EXPOSE 3000
CMD ["npm", "start"]
