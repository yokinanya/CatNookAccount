package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	ip2region "github.com/lionsoul2014/ip2region/binding/golang/service"
	"github.com/oschwald/geoip2-golang"
)

const (
	unknown = "Unknown"

	readHeaderTimeout = 5 * time.Second
	readTimeout       = 15 * time.Second
	writeTimeout      = 15 * time.Second
	idleTimeout       = 60 * time.Second
)

type config struct {
	Addr             string
	IP2RegionV4Path  string
	IP2RegionV6Path  string
	IP2RegionCache   string
	IP2RegionWorkers int
	GeoLite2CityPath string
	GeoLite2ASNPath  string
}

type app struct {
	config    config
	ip2region *ip2region.Ip2Region
	cityDB    *geoip2.Reader
	asnDB     *geoip2.Reader
}

type lookupResponse struct {
	IP          string   `json:"ip"`
	CountryCode string   `json:"countryCode,omitempty"`
	CountryName string   `json:"countryName,omitempty"`
	Region      string   `json:"region,omitempty"`
	City        string   `json:"city,omitempty"`
	ISP         string   `json:"isp,omitempty"`
	ASN         *uint    `json:"asn,omitempty"`
	ASNOrg      string   `json:"asnOrg,omitempty"`
	Latitude    *float64 `json:"latitude,omitempty"`
	Longitude   *float64 `json:"longitude,omitempty"`
	TimeZone    string   `json:"timeZone,omitempty"`
	Source      string   `json:"source"`
}

type errorResponse struct {
	Error string `json:"error"`
}

func main() {
	cfg := loadConfig()
	application, err := newApp(cfg)
	if err != nil {
		log.Fatalf("failed to initialize service: %v", err)
	}
	defer application.close()

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", application.handleHealthz)
	mux.HandleFunc("GET /lookup", application.handleLookup)

	server := &http.Server{
		Addr:              cfg.Addr,
		Handler:           requestLogger(mux),
		ReadHeaderTimeout: readHeaderTimeout,
		ReadTimeout:       readTimeout,
		WriteTimeout:      writeTimeout,
		IdleTimeout:       idleTimeout,
	}

	go func() {
		log.Printf("ip geo service listening on %s", cfg.Addr)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server failed: %v", err)
		}
	}()

	shutdownCtx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	<-shutdownCtx.Done()

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(ctx); err != nil {
		log.Printf("server shutdown failed: %v", err)
	}
}

func loadConfig() config {
	return config{
		Addr:             env("IP_GEO_ADDR", ":8080"),
		IP2RegionV4Path:  env("IP2REGION_V4_XDB", ""),
		IP2RegionV6Path:  env("IP2REGION_V6_XDB", ""),
		IP2RegionCache:   strings.ToLower(env("IP2REGION_CACHE", "vectorIndex")),
		IP2RegionWorkers: envInt("IP2REGION_WORKERS", 20),
		GeoLite2CityPath: env("GEOLITE2_CITY_MMDB", ""),
		GeoLite2ASNPath:  env("GEOLITE2_ASN_MMDB", ""),
	}
}

func newApp(cfg config) (*app, error) {
	application := &app{config: cfg}

	regionService, err := openIP2Region(cfg)
	if err != nil {
		return nil, err
	}
	application.ip2region = regionService

	cityDB, err := openGeoIP(cfg.GeoLite2CityPath, "GeoLite2 city")
	if err != nil {
		return nil, err
	}
	application.cityDB = cityDB

	asnDB, err := openGeoIP(cfg.GeoLite2ASNPath, "GeoLite2 ASN")
	if err != nil {
		return nil, err
	}
	application.asnDB = asnDB

	return application, nil
}

func openIP2Region(cfg config) (*ip2region.Ip2Region, error) {
	var v4Config *ip2region.Config
	var v6Config *ip2region.Config
	var err error

	cachePolicy, err := ip2regionCachePolicy(cfg.IP2RegionCache)
	if err != nil {
		return nil, err
	}

	if cfg.IP2RegionV4Path != "" {
		v4Config, err = ip2region.NewV4Config(cachePolicy, cfg.IP2RegionV4Path, cfg.IP2RegionWorkers)
		if err != nil {
			return nil, fmt.Errorf("open ip2region v4 xdb: %w", err)
		}
	}

	if cfg.IP2RegionV6Path != "" {
		v6Config, err = ip2region.NewV6Config(cachePolicy, cfg.IP2RegionV6Path, cfg.IP2RegionWorkers)
		if err != nil {
			return nil, fmt.Errorf("open ip2region v6 xdb: %w", err)
		}
	}

	if v4Config == nil && v6Config == nil {
		log.Print("ip2region disabled: no xdb path configured")
		return nil, nil
	}

	regionService, err := ip2region.NewIp2Region(v4Config, v6Config)
	if err != nil {
		return nil, fmt.Errorf("open ip2region service: %w", err)
	}
	return regionService, nil
}

func ip2regionCachePolicy(value string) (int, error) {
	switch value {
	case "", "vectorindex", "vector_index", "vindex":
		return ip2region.VIndexCache, nil
	case "file", "nocache", "no_cache":
		return ip2region.NoCache, nil
	case "content", "buffer", "buffercache", "buffer_cache":
		return ip2region.BufferCache, nil
	default:
		return 0, fmt.Errorf("unsupported IP2REGION_CACHE %q", value)
	}
}

func openGeoIP(path string, name string) (*geoip2.Reader, error) {
	if path == "" {
		log.Printf("%s disabled: no mmdb path configured", name)
		return nil, nil
	}
	reader, err := geoip2.Open(path)
	if err != nil {
		return nil, fmt.Errorf("open %s database: %w", name, err)
	}
	return reader, nil
}

func (application *app) close() {
	if application.ip2region != nil {
		application.ip2region.Close()
	}
	if application.cityDB != nil {
		if err := application.cityDB.Close(); err != nil {
			log.Printf("close GeoLite2 city database failed: %v", err)
		}
	}
	if application.asnDB != nil {
		if err := application.asnDB.Close(); err != nil {
			log.Printf("close GeoLite2 ASN database failed: %v", err)
		}
	}
}

func (application *app) handleHealthz(response http.ResponseWriter, request *http.Request) {
	writeJSON(response, http.StatusOK, map[string]any{
		"ok":               true,
		"ip2regionEnabled": application.ip2region != nil,
		"geoLite2City":     application.cityDB != nil,
		"geoLite2ASN":      application.asnDB != nil,
	})
}

func (application *app) handleLookup(response http.ResponseWriter, request *http.Request) {
	rawIP := strings.TrimSpace(request.URL.Query().Get("ip"))
	if rawIP == "" {
		writeJSON(response, http.StatusBadRequest, errorResponse{Error: "missing ip query parameter"})
		return
	}

	parsedIP := net.ParseIP(rawIP)
	if parsedIP == nil {
		writeJSON(response, http.StatusBadRequest, errorResponse{Error: "invalid ip query parameter"})
		return
	}

	result := lookupResponse{IP: parsedIP.String(), Source: "unknown"}
	if localResult, ok := localIPResponse(parsedIP); ok {
		result = localResult
		writeJSON(response, http.StatusOK, result)
		return
	}

	application.lookupIP2Region(&result)
	application.lookupGeoLite2(parsedIP, &result)

	if result.Source == "unknown" {
		result.Region = unknown
	}
	writeJSON(response, http.StatusOK, result)
}

func (application *app) lookupIP2Region(result *lookupResponse) {
	if application.ip2region == nil {
		return
	}

	region, err := application.ip2region.Search(result.IP)
	if err != nil {
		log.Printf("ip2region lookup failed for %s: %v", result.IP, err)
		return
	}
	if region == "" {
		return
	}

	parts := strings.Split(region, "|")
	if len(parts) > 0 {
		result.CountryName = zeroToEmpty(parts[0])
	}
	if len(parts) > 1 {
		result.Region = zeroToEmpty(parts[1])
	}
	if len(parts) > 2 {
		result.City = zeroToEmpty(parts[2])
	}
	if len(parts) > 3 {
		result.ISP = zeroToEmpty(parts[3])
	}
	if len(parts) > 4 {
		result.CountryCode = zeroToEmpty(parts[4])
	}
	result.Source = "ip2region"
}

func (application *app) lookupGeoLite2(ip net.IP, result *lookupResponse) {
	if application.cityDB != nil {
		city, err := application.cityDB.City(ip)
		if err != nil {
			log.Printf("GeoLite2 city lookup failed for %s: %v", ip, err)
		} else if city != nil {
			mergeCity(result, city)
		}
	}

	if application.asnDB != nil {
		asn, err := application.asnDB.ASN(ip)
		if err != nil {
			log.Printf("GeoLite2 ASN lookup failed for %s: %v", ip, err)
		} else if asn != nil {
			mergeASN(result, asn)
		}
	}
}

func mergeCity(result *lookupResponse, city *geoip2.City) {
	if result.CountryCode == "" {
		result.CountryCode = city.Country.IsoCode
	}
	if result.CountryName == "" {
		result.CountryName = localizedName(city.Country.Names)
	}
	if result.Region == "" && len(city.Subdivisions) > 0 {
		result.Region = localizedName(city.Subdivisions[0].Names)
	}
	if result.City == "" {
		result.City = localizedName(city.City.Names)
	}
	if result.TimeZone == "" {
		result.TimeZone = city.Location.TimeZone
	}
	if city.Location.Latitude != 0 || city.Location.Longitude != 0 {
		result.Latitude = floatPtr(city.Location.Latitude)
		result.Longitude = floatPtr(city.Location.Longitude)
	}
	if result.Source == "unknown" {
		result.Source = "geolite2"
	} else if result.Source != "geolite2" {
		result.Source += "+geolite2"
	}
}

func mergeASN(result *lookupResponse, asn *geoip2.ASN) {
	if asn.AutonomousSystemNumber != 0 {
		asnNumber := uint(asn.AutonomousSystemNumber)
		result.ASN = &asnNumber
	}
	if result.ASNOrg == "" {
		result.ASNOrg = asn.AutonomousSystemOrganization
	}
	if result.Source == "unknown" {
		result.Source = "geolite2"
	} else if !strings.Contains(result.Source, "geolite2") {
		result.Source += "+geolite2"
	}
}

func localizedName(names map[string]string) string {
	for _, language := range []string{"zh-CN", "zh", "en"} {
		if name := names[language]; name != "" {
			return name
		}
	}
	for _, name := range names {
		if name != "" {
			return name
		}
	}
	return ""
}

func writeJSON(response http.ResponseWriter, statusCode int, payload any) {
	response.Header().Set("Content-Type", "application/json; charset=utf-8")
	response.WriteHeader(statusCode)
	if err := json.NewEncoder(response).Encode(payload); err != nil {
		log.Printf("write response failed: %v", err)
	}
}

func requestLogger(next http.Handler) http.Handler {
	return http.HandlerFunc(func(response http.ResponseWriter, request *http.Request) {
		startedAt := time.Now()
		next.ServeHTTP(response, request)
		log.Printf("%s %s %s", request.Method, request.URL.Path, time.Since(startedAt))
	})
}

func env(key string, fallback string) string {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}
	return value
}

func envInt(key string, fallback int) int {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}
	parsed, err := strconv.Atoi(value)
	if err != nil || parsed <= 0 {
		return fallback
	}
	return parsed
}

func zeroToEmpty(value string) string {
	if value == "0" {
		return ""
	}
	return value
}

func floatPtr(value float64) *float64 {
	return &value
}

func localIPResponse(ip net.IP) (lookupResponse, bool) {
	result := lookupResponse{IP: ip.String(), Source: "local"}

	switch {
	case ip.IsLoopback():
		result.CountryName = "本机"
		result.Region = "回环地址"
		result.ISP = "Loopback"
	case ip.IsPrivate():
		result.CountryName = "局域网"
		result.Region = "私有地址"
		result.ISP = "Private Network"
	case ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast():
		result.CountryName = "局域网"
		result.Region = "链路本地"
		result.ISP = "Link-local"
	case ip.IsUnspecified():
		result.CountryName = "未指定地址"
		result.Region = "未指定地址"
		result.ISP = "Unspecified"
	case isSharedAddressIP(ip):
		result.CountryName = "局域网"
		result.Region = "共享地址空间"
		result.ISP = "Carrier-grade NAT"
	default:
		return lookupResponse{}, false
	}

	return result, true
}

func isSharedAddressIP(ip net.IP) bool {
	sharedAddressPrefixes := []string{"100.64.0.0/10"}
	for _, prefix := range sharedAddressPrefixes {
		_, network, err := net.ParseCIDR(prefix)
		if err == nil && network.Contains(ip) {
			return true
		}
	}
	return false
}
