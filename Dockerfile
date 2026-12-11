FROM rust:1-bookworm@sha256:e8e9a26557403bec5a37ba8b0c3f57ec0992f984ade7dee820071ab418a86b85 AS toolchain
FROM toolchain AS build
RUN sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources && apt-get -o Acquire::Retries=3 update && apt-get -o Acquire::Retries=3 install -y --no-install-recommends libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY src-tauri/ src-tauri/
COPY scripts/laya/ scripts/laya/
RUN --mount=type=cache,target=/usr/local/cargo/registry --mount=type=cache,target=/usr/local/cargo/git --mount=type=cache,target=/build/src-tauri/target \
    mkdir -p dist && CARGO_NET_GIT_FETCH_WITH_CLI=true cargo build --locked --jobs 6 --manifest-path src-tauri/Cargo.toml --release --bin synaroute && install -s src-tauri/target/release/synaroute /usr/local/bin/synaroute

FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e
COPY --from=toolchain /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
RUN sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources && apt-get -o Acquire::Retries=3 update && apt-get -o Acquire::Retries=3 install -y --no-install-recommends ca-certificates curl libwebkit2gtk-4.1-0 libayatana-appindicator3-1 librsvg2-2 && rm -rf /var/lib/apt/lists/*
COPY --from=build /usr/local/bin/synaroute /usr/local/bin/synaroute
ENV HOME=/tmp
USER 65532:65532
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD curl --fail --silent --max-time 2 http://127.0.0.1:8787/healthz || exit 1
ENTRYPOINT ["/usr/local/bin/synaroute", "--serve"]
