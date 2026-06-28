#!/usr/bin/env bash
set -euo pipefail

pnpm --dir backend build
pnpm --dir backend exec jest --runInBand
pnpm --dir backend peers check
pnpm --dir frontend build

tmp_binary="${TMPDIR:-/tmp}/ip-geo-service-check"
(
  cd ip-geo-service
  go test ./...
  go build -o "$tmp_binary" ./cmd/ip-geo-service
)
rm -f "$tmp_binary"