# WebKit in Linux, for Macs. Debian 12, because Playwright has a WebKit for it.
FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
# The same as in package-lock.json. A test refuses to talk to a browser of another version.
ARG PLAYWRIGHT
ENV PLAYWRIGHT_BROWSERS_PATH=/browsers
RUN npm install --global "playwright@${PLAYWRIGHT:?}" && playwright install --with-deps webkit \
  && rm -rf /var/lib/apt/lists/*
USER node
ENTRYPOINT ["playwright", "run-server", "--host", "0.0.0.0", "--port", "3000"]
