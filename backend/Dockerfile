FROM node:24-alpine

WORKDIR /usr/src/app

# Install deps first for layer caching (npm workspace: root + backend + shared packages).
# --workspace limits the install to backend and the workspaces it depends on.
COPY package.json package-lock.json ./
COPY packages ./packages
COPY backend/package.json ./backend/
RUN npm ci --workspace=backend --include-workspace-root

# Build only the shared packages the backend depends on (output: packages/*/dist).
# Keep in sync with the @epita-adhd/* entries in backend/package.json. Not
# `build:packages`: that compiles every package, including frontend-only ones
# whose dependencies aren't installed in this image.
RUN npm run build -w @epita-adhd/contracts \
    && npm run build -w @epita-adhd/nest-observability -w @epita-adhd/nest-transport \
    && npm run build -w @epita-adhd/nest-auth -w @epita-adhd/nest-cache -w @epita-adhd/nest-tenancy

# Bundle app source
COPY backend ./backend

WORKDIR /usr/src/app/backend
RUN npm run build -- --all

# One image for every service: docker-compose.yml picks the app with `command`
