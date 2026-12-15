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
RUN npm run build \
    -w @epita-adhd/contracts \
    -w @epita-adhd/nest-auth \
    -w @epita-adhd/nest-observability \
    -w @epita-adhd/nest-transport \
    -w @epita-adhd/nest-tenancy

# Define arguments and environment variables
ARG APP_NAME
ENV APP_NAME=${APP_NAME}

# Bundle app source
COPY backend ./backend

WORKDIR /usr/src/app/backend
RUN npm run build -- ${APP_NAME}

# Shell form so ${APP_NAME} is expanded at runtime
CMD node dist/apps/${APP_NAME}/main.js
