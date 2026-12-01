# Lab 4b: x402 on Lightning, on regtest.
#
# One image with three programs:
#   ldk-server, ldk-server-cli: LDK Server, a Lightning node (lightningdevkit/ldk-server).
#   x402-ln: a community tool for x402's "exact" scheme on Lightning ("lnbtc"): a demo server
#            (with the facilitator inside) and a client that pays (benthecarman/x402-ln-tools).
# Nobody publishes images for them, so we build both from pinned commits. Docker does the build,
# so you need no Rust on your computer. It takes several minutes, only the first time.

FROM rust:1.99.1-slim-bookworm@sha256:f2c004e3d2d8b547e8cf7ffbc29205385f4e71d23e53e4e383065db5e9f822cd AS builder

# LDK Server's dependencies link OpenSSL, so the build needs its headers.
RUN apt-get update && apt-get install -y --no-install-recommends pkg-config libssl-dev ca-certificates && rm -rf /var/lib/apt/lists/*

# LDK Server: the commit that x402-ln-tools pins for its client library (2026-09-29).
ADD https://github.com/lightningdevkit/ldk-server.git#08316de8795a759eee08dc3873d32f980fbd0fe0 /src/ldk-server
WORKDIR /src/ldk-server
RUN cargo build --release --locked -p ldk-server -p ldk-server-cli

# x402-ln-tools (2026-10-03).
ADD https://github.com/benthecarman/x402-ln-tools.git#ed8c0fbec8eacbc3663bbde278bc8928296ea74a /src/x402-ln-tools
WORKDIR /src/x402-ln-tools
RUN cargo build --release --locked

FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libssl3 && rm -rf /var/lib/apt/lists/*
COPY --from=builder /src/ldk-server/target/release/ldk-server /usr/local/bin/ldk-server
COPY --from=builder /src/ldk-server/target/release/ldk-server-cli /usr/local/bin/ldk-server-cli
COPY --from=builder /src/x402-ln-tools/target/release/x402-ln /usr/local/bin/x402-ln

ENTRYPOINT ["ldk-server"]
