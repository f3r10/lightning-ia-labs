# Lab 4a: lnget, Lightning Labs' command-line client that pays L402 invoices by itself.
#
# Lightning Labs publishes no Docker image for it, so we build one from the source:
# release v1.1.0, pinned by its commit, with base images pinned by digest.
# Docker does the build, so you need no Go on your computer.

FROM golang:1.27.3-alpine@sha256:fa3d596898d9f126af7c01d14ee7597bab3f39cccf392ef36b69fe77cd681f18 AS builder

# lnget v1.1.0 (released 2026-03-20).
ADD https://github.com/lightninglabs/lnget.git#c855f418fc6eb872921f09f85b56d185af0e197e /build
WORKDIR /build

RUN go mod download
RUN CGO_ENABLED=0 go build -trimpath -o /out/lnget ./cmd/lnget

FROM alpine:3.21@sha256:bc21487101ae47172509130ee1092cc273a831968d64b617776d1f69c81e42ab

RUN apk add --no-cache ca-certificates
COPY --from=builder /out/lnget /usr/local/bin/lnget

ENTRYPOINT ["lnget"]
