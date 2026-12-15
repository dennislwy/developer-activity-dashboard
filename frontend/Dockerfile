FROM node:22-alpine AS build

WORKDIR /app

# Pinned to the pnpm major that wrote pnpm-lock.yaml and reads `allowBuilds`.
RUN npm install -g pnpm@12.9.1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

# Vite inlines this at build time; /api/v1 is proxied to the API by nginx.
ARG VITE_API_BASE_URL=/api/v1
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN pnpm build

FROM nginx:1.27-alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
