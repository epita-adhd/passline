FROM node:22-alpine

ARG APP_NAME
ENV APP_NAME=${APP_NAME}

WORKDIR /usr/src/app

# Install deps first for layer caching (npm workspace: root + backend)
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
RUN npm ci

# Bundle app source
COPY backend ./backend

WORKDIR /usr/src/app/backend
RUN npm run build -- ${APP_NAME}

# Shell form so ${APP_NAME} is expanded at runtime
CMD node dist/apps/${APP_NAME}/main.js
