# syntax=docker/dockerfile:1
# The web app of Cartouche, self-hosted: static files served by nginx. See docs/self-hosting.md.
#   docker compose up -d

# ---- build the web app
# The output is plain JavaScript, so it is built once on the build machine, whatever the target.
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
# The path under which the app is reached, with a slash at both ends.
ARG BASE_HREF=/
WORKDIR /repo
# The lockfile first: the download is reused until a dependency changes. pnpm is installed in the version that
# `packageManager` of package.json names.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install -g "$(node -p 'require("./package.json").packageManager')" && pnpm fetch
COPY . .
RUN pnpm install --offline --frozen-lockfile --filter '@gravionlabs/cartouche-web...' \
  && pnpm --filter @gravionlabs/cartouche-web run build --base-href "$BASE_HREF"

# ---- serve it: nginx as a user without rights, and nothing of the build
FROM nginxinc/nginx-unprivileged:1.30-alpine
# `source` ties the published image to this repository.
LABEL org.opencontainers.image.title="Cartouche" \
  org.opencontainers.image.source="https://github.com/GravionLabs/cartouche" \
  org.opencontainers.image.licenses="MIT OR Apache-2.0"
COPY <<'NGINX' /etc/nginx/conf.d/default.conf
# A file with a content hash in its name (main-GPAIQJVT.js) never changes; everything else is asked for again, and
# answered with 304 while it is the same. The status is part of the key: a missing file is never kept for a year.
map "$status:$uri" $cache_control {
    default                                                  "no-cache";
    "~^200:/health$"                                         "no-store";
    "~^(200|206|304):.*-[A-Za-z0-9_-]{8}\.(js|css|woff2)$"   "public, max-age=31536000, immutable";
}

server {
    listen 8080;
    server_tokens off;
    root /usr/share/nginx/html;
    # A redirect must not name the port or the host of the container: there may be a proxy in front.
    absolute_redirect off;

    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_types text/css application/javascript application/json image/svg+xml application/wasm;

    # Every header is set here and none in a location: an add_header there would drop all of these.
    # 'wasm-unsafe-eval' compiles WebAssembly, the parser of source code, and no JavaScript.
    # Styles are also set at run time (Angular, f-flow), hence 'unsafe-inline' for styles only.
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'" always;
    add_header Cache-Control $cache_control always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;

    location = /health {
        access_log off;
        default_type application/json;
        return 200 '{"status":"ok"}';
    }

    # A missing file is a 404, so that a wrong address of an asset is not answered with the page.
    location ~ \.[^/]*$ {
        try_files $uri =404;
    }

    # A route of the app opens the app.
    location / {
        try_files $uri /index.html;
    }
}
NGINX
COPY --from=build /repo/apps/web/dist/web/browser /usr/share/nginx/html
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --start-interval=1s \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1
