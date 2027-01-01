FROM rust:slim-bookworm AS builder
WORKDIR /app

COPY Cargo.toml Cargo.lock ./
# Pre-cache dependencies cleanly
RUN mkdir src && echo "fn main() {}" > src/main.rs && cargo build --release && rm -rf src

COPY config ./config
COPY migrations ./migrations
COPY src ./src
RUN touch src/main.rs && cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY --from=builder /app/target/release/price-tracker-backend /usr/local/bin/price-tracker-backend
COPY --from=builder /app/config /app/config

ENV PORT=8080
EXPOSE 8080
CMD ["price-tracker-backend"]
