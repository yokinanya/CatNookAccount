# IP Geo Service

一个独立的 IP 地理信息查询服务，组合使用 ip2region xdb 和 GeoLite2 mmdb。它不依赖 CatNook Account 后端，也不会影响登录主流程。

## 数据文件

把数据库文件放到 `data/` 目录，文件不会提交到 Git：

- `ip2region_v4.xdb`
- `ip2region_v6.xdb`
- `GeoLite2-City.mmdb`
- `GeoLite2-ASN.mmdb`

GeoLite2 需要 MaxMind 账号和 License Key 下载，注意不要把 mmdb 文件公开分发。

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
