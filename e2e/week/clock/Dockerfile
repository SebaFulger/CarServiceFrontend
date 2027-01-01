# The same Alpine as the images of the API and of PostgreSQL, which load this library.
FROM alpine:3.24
RUN apk add --no-cache libfaketime
COPY --chmod=755 <<'SCRIPT' /start.sh
#!/bin/sh
cp /usr/lib/faketime/libfaketimeMT.so.1 /clock/faketime.so
echo +0 >/clock/offset
exec sleep infinity
SCRIPT
ENTRYPOINT ["/start.sh"]
HEALTHCHECK --interval=1s CMD test -s /clock/offset
