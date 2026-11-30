# Lab 3b: the Wavelength wallet daemon (waved) and its command line (wavecli).
#
# Lightning Labs publishes no Docker image, so we build one from the source:
# the release v0.2.1, pinned by its commit, with base images pinned by digest.
# Docker does the build, so you need no Go on your computer.
#
# The two build tags turn on the everyday wallet commands (create, balance,
# send, recv) and the swaps to Lightning. wavecli's MCP server needs them too.

FROM golang:1.27.3-alpine@sha256:fa3d596898d9f126af7c01d14ee7597bab3f39cccf392ef36b69fe77cd681f18 AS builder

# Wavelength v0.2.1 (released 2026-10-31). Docker fetches the repository and its baselib submodule.
ADD https://github.com/lightninglabs/wavelength.git#76fabd09430b476367145009441e6622a5e2e12c /build
WORKDIR /build

RUN go mod download
RUN CGO_ENABLED=0 go build -trimpath -tags="wavewalletrpc swapruntime" -o /out/waved ./cmd/waved
RUN CGO_ENABLED=0 go build -trimpath -tags="wavewalletrpc swapruntime" -o /out/wavecli ./cmd/wavecli

FROM alpine:3.21@sha256:bc21487101ae47172509130ee1092cc273a831968d64b617776d1f69c81e42ab

RUN apk add --no-cache ca-certificates
COPY --from=builder /out/waved /usr/local/bin/waved
COPY --from=builder /out/wavecli /usr/local/bin/wavecli

ENTRYPOINT ["waved"]
