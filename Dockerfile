FROM node:24.24.0-alpine3.25@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /build
COPY package.json package-lock.json ./
# Corepack brings the version of npm named in package.json. Another one may refuse the lock file.
RUN corepack enable npm && npm ci
COPY . .
# Source maps are for error reports. They would show visitors the source code.
RUN npm run build && find dist -name '*.map' -delete

FROM nginx:1.30.9-alpine@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce
# What a deployment may set. The entrypoint writes the values into the templates when the container starts.
ENV SITE_SCHEME=http \
    SITE_DOMAIN= \
    ACME_EMAIL= \
    ACME_DIRECTORY=https://acme-v02.api.letsencrypt.org/directory \
    WEB_SENTRY_DSN= \
    WEB_SENTRY_ENVIRONMENT= \
    WEB_RELEASE=dev \
    WEB_FILES_ORIGIN= \
    WEB_APP_ID=ro.carservice.app \
    WEB_APPLE_TEAM= \
    WEB_ANDROID_CERTIFICATE= \
    NGINX_ENVSUBST_FILTER="^(SITE|ACME|WEB)_" \
    NGINX_ENVSUBST_OUTPUT_DIR=/etc/nginx/site \
    NGINX_ENTRYPOINT_QUIET_LOGS=1
RUN apk upgrade --no-cache \
    && install -d -o nginx -g nginx /etc/nginx/site /var/lib/acme
COPY nginx/ /etc/nginx/
COPY --from=build /build/dist/car-service-frontend/browser/ /srv/web/
USER nginx
EXPOSE 8080 8443
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --start-interval=1s \
    CMD wget -q -O /dev/null http://127.0.0.1:8079/
