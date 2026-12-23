# 前端镜像：先在 Node 镜像中构建静态资源，再用 nginx 提供并反代 /api

FROM node:24-alpine AS build
WORKDIR /web

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
# 容器内经 nginx 反代 /api，前端与后端同源，因此接口前缀为 /api
ENV VITE_API_BASE=/api
RUN npm run build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /web/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=10s --timeout=3s --retries=5 \
    CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
