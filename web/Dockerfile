# syntax=docker/dockerfile:1
# Web image (ADR-0012): nginx-unprivileged serving the SPA with the strict security headers from
# web/security-headers.json, and proxying /api/ to the backend (BACKEND_URL).
# Build context: repository root. CI builds web/dist first (pnpm --filter web build).
#   docker build -f web/Dockerfile -t memo-web .

ARG NODE_IMAGE=node:24.21.0-alpine3.24@sha256:ebfe2f90462722a7a4de65e91990e97fe0d401c70e0e762c5b53302f905ec1c1
ARG RUNTIME_IMAGE=nginxinc/nginx-unprivileged:1.31.6-alpine3.24@sha256:884e0b7f42f303641b0f4e78755aea647521dca0b89ca3be7992ad78b5c07434

FROM ${NODE_IMAGE} AS headers
WORKDIR /work
COPY web/security-headers.json web/nginx/render-headers.mjs ./
RUN node render-headers.mjs security-headers.json > security-headers.conf

FROM ${RUNTIME_IMAGE}
ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.title="memo-web" \
      org.opencontainers.image.source="https://github.com/nazihar/memo-revamp" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.licenses="LicenseRef-Proprietary"
# Security fixes published after the pinned base was built: libexpat CVE-2026-77214 (2.9.0-r0), brotli-libs
# CVE-2026-111497 (1.2.1-r0), curl/libcurl CVE-2026-92392 (8.23.0-r0), libx11 CVE-2026-88806 (1.8.14-r0), musl
# CVE-2026-107891 (1.2.6-r3), libxslt CVE-2026-87636 and CVE-2026-9947 (1.1.43-r4), zlib CVE-2026-85091
# (1.3.2-r1), libxml2 CVE-2026-86144 (2.13.9-r3), busybox/ssl_client CVE-2026-140044 (1.37.0-r32), libcrypto3/libssl3
# CVE-2026-107494 and CVE-2026-124709 (3.5.10-r0). A no-op once the base image ships them; remove then (Renovate's
# container-image update will show it).
USER root
RUN apk upgrade --no-cache libexpat brotli-libs curl libcurl libx11 musl musl-utils libxslt libxml2 zlib \
      busybox busybox-binsh ssl_client libcrypto3 libssl3
# Live updates (ADR-0079): each open stream holds two connections in the proxy (the browser's and the backend's), and
# the base image's 1,024 a worker ran out at 3,900 streams on two nodes (load run 50991480266: "worker_connections are
# not enough", and the meeting's refetches cut). 16,384 a worker covers two nodes at their cap of 2,000 streams each
# even when one worker takes most of them; the descriptor limit is raised to match where the runtime allows it.
RUN sed -i -e 's/^\(\s*worker_connections\s\+\)1024;/\116384;/' \
      -e 's/^worker_processes\(.*\)$/worker_processes\1\nworker_rlimit_nofile 40000;/' /etc/nginx/nginx.conf \
    && grep -q 'worker_connections  16384;' /etc/nginx/nginx.conf \
    && grep -q '^worker_rlimit_nofile 40000;' /etc/nginx/nginx.conf
COPY --chown=101:101 web/dist/ /usr/share/nginx/html/
COPY web/nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=headers /work/security-headers.conf /etc/nginx/snippets/security-headers.conf
# Only these three are substituted into the template; nginx's own $variables are left alone. NGINX_RESOLVER is Docker's
# embedded DNS; Kubernetes sets the cluster DNS service.
ENV BACKEND_URL=http://backend:8080 \
    OFFICE_URL=http://onlyoffice \
    NGINX_RESOLVER=127.0.0.11 \
    NGINX_ENVSUBST_FILTER=^(BACKEND_URL|OFFICE_URL|NGINX_RESOLVER)$
USER 101
EXPOSE 8080
