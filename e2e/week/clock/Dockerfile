# The same Alpine as the images of the API and of PostgreSQL, which load this library.
FROM alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf
# The volume takes the owner of this folder.
RUN apk add --no-cache libfaketime && install -d -o nobody /clock
COPY --chmod=755 <<'SCRIPT' /start.sh
#!/bin/sh
cp /usr/lib/faketime/libfaketimeMT.so.1 /clock/faketime.so
echo +0 >/clock/offset
exec sleep infinity
SCRIPT
USER nobody
ENTRYPOINT ["/start.sh"]
HEALTHCHECK --interval=1s CMD test -s /clock/offset
