# ---- Stage 1: Build the React frontend ----
FROM node:20-alpine AS build
WORKDIR /app/client
COPY client/package.json client/package-lock.json* ./
RUN npm ci
COPY client/ ./
RUN npm run build

# ---- Stage 2: Run the Express server ----
FROM node:20-alpine
WORKDIR /app
COPY server/package.json server/package-lock.json* ./
RUN npm ci --omit=dev
COPY server/ ./
# Copy the built frontend into the server's public directory
COPY --from=build /app/client/dist ./public
EXPOSE 3000
CMD ["node", "index.js"]
