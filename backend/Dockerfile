FROM node:22-alpine

WORKDIR /usr/src/app

# Install deps first for layer caching (npm workspace: root + backend + shared packages).
# --workspace limits the install to backend and the workspaces it depends on.
COPY package.json package-lock.json ./
COPY packages ./packages
COPY backend/package.json ./backend/
RUN npm ci --workspace=backend --include-workspace-root

# Build every shared package (output: packages/*/dist)
RUN npm run build:packages

# Define arguments and environment variables
ARG APP_NAME
ENV APP_NAME=${APP_NAME}

# Bundle app source
COPY backend ./backend

WORKDIR /usr/src/app/backend
RUN npm run build -- ${APP_NAME}

# Shell form so ${APP_NAME} is expanded at runtime
CMD node dist/apps/${APP_NAME}/main.js
