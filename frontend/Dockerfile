# ---- build stage: compile the Vite app to static files ----
FROM node:22-alpine AS build

WORKDIR /usr/src/app

# Install deps first for layer caching (npm workspace: root + frontend + shared packages).
# --workspace limits the install to frontend and the workspaces it depends on.
COPY package.json package-lock.json ./
COPY packages ./packages
COPY frontend/package.json ./frontend/
RUN npm ci --workspace=frontend --include-workspace-root

# Build only the shared packages the frontend depends on (output: packages/*/dist).
# Not `build:packages`: that compiles every package, including backend-only ones
# whose dependencies (@nestjs/*) aren't installed in this image.
RUN npm run build -w @epita-adhd/api-client

# Bundle app source
COPY frontend ./frontend

WORKDIR /usr/src/app/frontend
RUN npm run build

# ---- runtime stage: serve the static build with nginx ----
FROM nginx:1.30.8

COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /usr/src/app/frontend/dist /usr/share/nginx/html
