$ErrorActionPreference = 'Stop'

pnpm --dir backend build
pnpm --dir backend exec jest --runInBand
pnpm --dir backend peers check
pnpm --dir frontend build

Push-Location ip-geo-service
try {
  go test ./...
  $binary = Join-Path $env:TEMP 'ip-geo-service-check.exe'
  go build -o $binary ./cmd/ip-geo-service
  Remove-Item $binary -ErrorAction SilentlyContinue
} finally {
  Pop-Location
}