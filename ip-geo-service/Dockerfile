FROM golang:1.24-bookworm AS builder

WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/ip-geo-service ./cmd/ip-geo-service

FROM gcr.io/distroless/static-debian12:nonroot

WORKDIR /app

COPY --from=builder /out/ip-geo-service /app/ip-geo-service

EXPOSE 8080

ENTRYPOINT ["/app/ip-geo-service"]