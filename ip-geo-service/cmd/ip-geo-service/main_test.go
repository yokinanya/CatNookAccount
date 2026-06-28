package main

import (
	"net"
	"testing"
)

func TestLocalIPResponse(t *testing.T) {
	tests := []struct {
		name        string
		ip          string
		countryName string
		region      string
		ok          bool
	}{
		{name: "rfc1918 10/8", ip: "10.0.0.1", countryName: "局域网", region: "私有地址", ok: true},
		{name: "rfc1918 172.16/12", ip: "172.16.0.1", countryName: "局域网", region: "私有地址", ok: true},
		{name: "rfc1918 192.168/16", ip: "192.168.31.88", countryName: "局域网", region: "私有地址", ok: true},
		{name: "ipv6 unique local", ip: "fd00::1", countryName: "局域网", region: "私有地址", ok: true},
		{name: "loopback", ip: "127.0.0.1", countryName: "本机", region: "回环地址", ok: true},
		{name: "link local", ip: "169.254.1.1", countryName: "局域网", region: "链路本地", ok: true},
		{name: "cgnat", ip: "100.64.0.1", countryName: "局域网", region: "共享地址空间", ok: true},
		{name: "public", ip: "1.1.1.1", ok: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			result, ok := localIPResponse(net.ParseIP(tt.ip))
			if ok != tt.ok {
				t.Fatalf("ok = %v, want %v", ok, tt.ok)
			}
			if !ok {
				return
			}
			if result.CountryName != tt.countryName {
				t.Fatalf("countryName = %q, want %q", result.CountryName, tt.countryName)
			}
			if result.Region != tt.region {
				t.Fatalf("region = %q, want %q", result.Region, tt.region)
			}
			if result.Source != "local" {
				t.Fatalf("source = %q, want local", result.Source)
			}
		})
	}
}
