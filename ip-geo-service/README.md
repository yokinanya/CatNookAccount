# IP Geo Service

一个独立的 IP 地理信息查询服务，组合使用 ip2region xdb 和 GeoLite2 mmdb。它不依赖 CatNook Account 后端，也不会影响登录主流程。

## 数据文件

把数据库文件放到 `data/` 目录（已在 `.gitignore` 中忽略）：

- `ip2region_v4.xdb`
- `ip2region_v6.xdb`
- `GeoLite2-City.mmdb`
- `GeoLite2-ASN.mmdb`

用仓库脚本下载（推荐，会复用 `HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY` 环境变量）：

```powershell
# 全部四个文件
pwsh -File scripts/download-ip-geo-data.ps1

# 显式指定代理
pwsh -File scripts/download-ip-geo-data.ps1 -Proxy http://127.0.0.1:7890

# 只要 ip2region
pwsh -File scripts/download-ip-geo-data.ps1 -SkipGeoIP

# 改用 MaxMind 官方 GeoLite2（需要 License Key）
pwsh -File scripts/download-ip-geo-data.ps1 -GeoIpSource official -MaxMindLicenseKey <key>
```

```bash
./scripts/download-ip-geo-data.sh
HTTPS_PROXY=http://127.0.0.1:7890 ./scripts/download-ip-geo-data.sh
./scripts/download-ip-geo-data.sh --skip-geoip
```

脚本默认的 GeoLite2 副本来自 [P3TERX/GeoLite.mmdb](https://github.com/P3TERX/GeoLite.mmdb)，不需要 MaxMind 账号；
需要走官方渠道时用 `-GeoIpSource official` / `--geoip-source official`，并提供 `MAXMIND_LICENSE_KEY`。

已存在且大小正常的文件会被跳过，加 `-Force` / `--force` 可强制重新下载。
mmdb 数据受 MaxMind 许可约束，不要公开分发。

手动下载地址：

- ip2region：<https://github.com/lionsoul2014/ip2region/tree/master/data>
- GeoLite2：<https://www.maxmind.com/en/geolite2/signup>

## 配置

复制 `.env.example` 为 `.env`，或直接设置环境变量：

```text
IP_GEO_ADDR=:8080
IP2REGION_V4_XDB=./data/ip2region_v4.xdb
IP2REGION_V6_XDB=./data/ip2region_v6.xdb
IP2REGION_CACHE=vectorIndex
IP2REGION_WORKERS=20
GEOLITE2_CITY_MMDB=./data/GeoLite2-City.mmdb
GEOLITE2_ASN_MMDB=./data/GeoLite2-ASN.mmdb
```

未配置某个数据库时服务仍会启动，只是对应信息返回为空或 `Unknown`。

## 启动

```powershell
go run ./cmd/ip-geo-service
```

CatNook Account 后端接入时，先启动一次后端让它自动生成完整的 `backend/config.json`，然后在其中修改 `ipGeo` 字段：

```json
"ipGeo": {
  "serviceUrl": "http://127.0.0.1:8080",
  "timeout": 800
}
```

`serviceUrl` 留空时后端不会调用本服务，会继续使用 Cloudflare 国家码或 `Unknown` 作为登录 IP 位置。

查询：

```powershell
curl "http://127.0.0.1:8080/lookup?ip=1.1.1.1"
```

局域网、回环、链路本地、未指定地址和 `100.64.0.0/10` 共享地址空间会直接返回本地地址结果，不会继续查询 ip2region 或 GeoLite2：

```powershell
curl "http://127.0.0.1:8080/lookup?ip=192.168.31.88"
```

健康检查：

```powershell
curl "http://127.0.0.1:8080/healthz"
```

## 返回示例

```json
{
  "ip": "1.1.1.1",
  "countryCode": "AU",
  "countryName": "Australia",
  "region": "Queensland",
  "city": "South Brisbane",
  "isp": "Cloudflare",
  "asn": 13335,
  "asnOrg": "CLOUDFLARENET",
  "latitude": -27.4766,
  "longitude": 153.0166,
  "timeZone": "Australia/Brisbane",
  "source": "ip2region+geolite2"
}
```

局域网 IP 示例：

```json
{
  "ip": "192.168.31.88",
  "countryName": "局域网",
  "region": "私有地址",
  "isp": "Private Network",
  "source": "local"
}
```

## Docker

```powershell
docker build -t nyancy-ip-geo-service ./ip-geo-service
docker run --rm -p 8080:8080 -v ${PWD}/ip-geo-service/data:/app/data nyancy-ip-geo-service
```

建议只暴露在内网，由业务服务调用，不直接开放到公网。
