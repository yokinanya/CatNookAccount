# 部署说明

本文按生产环境说明：服务器已有 Nginx 和 PostgreSQL 容器，本项目的 Compose 只运行 CatNook Account 后端、可选前端静态容器和 IP Geo 服务。

## 服务结构

- 宿主机 Nginx：对公网开放 `80/443`，负责 HTTPS、静态文件和反向代理。
- PostgreSQL：使用服务器上已有的 PostgreSQL 容器，不在本项目 Compose 中创建。
- `backend`：NestJS 后端，默认绑定 `127.0.0.1:1239`。
- `ip-geo-service`：内部 IP 地理位置查询服务，只给后端调用。
- `frontend`：可选静态前端容器，默认 profile 为 `frontend-container`，绑定 `127.0.0.1:1240`。

## 准备 PostgreSQL

推荐让 PostgreSQL 容器和本项目后端容器加入同一个 Docker 网络，然后在 `deploy/backend/config.json` 中用 PostgreSQL 容器名作为 `database.host`。

示例：

```bash
docker network create catnook-net
docker network connect catnook-net <postgres-container-name>
```

本项目 Compose 默认使用外部网络 `catnook-net`。启动后可以用下面的命令确认后端能解析 PostgreSQL 容器名：

```bash
docker compose exec backend getent hosts <postgres-container-name>
```

能解析到 IP 后，在服务器上执行以下命令初始化数据库和表结构：

```bash
docker exec -it <postgres-container-name> psql -U postgres -c "CREATE USER nyancy_account WITH PASSWORD 'CHANGE_ME';"
docker exec -it <postgres-container-name> psql -U postgres -c "CREATE DATABASE nyancy_account OWNER nyancy_account;"
docker exec -i <postgres-container-name> psql -U nyancy_account -d nyancy_account < backend/sql/nya_normal.sql
```

如果用户或数据库已经存在，前两条会报已存在错误，可以忽略或先按实际名称调整。第三条会把 `backend/sql/nya_normal.sql` 从宿主机导入到容器内 PostgreSQL。

如果 PostgreSQL 容器已经把 `5432` 发布到宿主机，也可以继续用 `host.docker.internal` 连接；这种方式需要确认端口只对本机或内网开放。

## 准备配置

复制配置样例：

```bash
cp .env.compose.example .env
cp deploy/backend/config.example.json deploy/backend/config.json
```

修改 `deploy/backend/config.json`：

- `database.host`：填写 PostgreSQL 容器名、共享网络别名，或 `host.docker.internal`。
- `database.user`、`database.password`、`database.database`：填写 PostgreSQL 账号和库名。
- `session.secret`：填写长期固定的随机字符串。
- `oidc.issuer`、`oidc.publicBaseUrl`、`oidc.authorizationEndpoint`：填写外部 HTTPS 地址。
- `oidc.privateJwk`：生产环境必须固定配置，生成方式见 [OIDC 配置说明](./oidc-config.md)。
- `webAuthn.rpID` 和 `webAuthn.expectedOrigin`：填写公网域名和 HTTPS 源。
- `smtpConfig`：填写发信账号。

IP Geo 数据文件放到 `ip-geo-service/data/`：

```text
ip-geo-service/data/ip2region_v4.xdb
ip-geo-service/data/ip2region_v6.xdb
ip-geo-service/data/GeoLite2-City.mmdb
ip-geo-service/data/GeoLite2-ASN.mmdb
```

缺少某个数据文件时 IP Geo 服务仍可启动，只是对应字段返回为空或 `Unknown`。

## 启动服务

只启动后端和 IP Geo 服务：

```bash
docker compose up -d --build backend ip-geo-service
```

如果前端也由容器提供静态文件：

```bash
docker compose --profile frontend-container up -d --build
```

如果宿主机 Nginx 直接服务前端静态文件，则在本机或 CI 构建：

```bash
pnpm --dir frontend build
```

然后把 `frontend/dist` 作为 Nginx 的站点根目录。

## Nginx 示例

以下示例假设前端容器监听 `127.0.0.1:1240`，后端监听 `127.0.0.1:1239`：

```nginx
server {
  listen 443 ssl http2;
  server_name account.example.com;

  location /v1/ {
    proxy_pass http://127.0.0.1:1239/api/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }

  location /api/ {
    proxy_pass http://127.0.0.1:1239/api/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }

  location /.well-known/ {
    proxy_pass http://127.0.0.1:1239/.well-known/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }

  location / {
    proxy_pass http://127.0.0.1:1240;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

如果宿主机 Nginx 直接服务 `frontend/dist`，把最后一个 `location /` 改为：

```nginx
root /path/to/CatNookAccount/frontend/dist;
index index.html;

location / {
  try_files $uri $uri/ /index.html;
}
```

## 本地带 Nginx 测试

本地想把 Nginx 也放进 Compose 里测试完整转发链路时，使用独立文件：

```powershell
Copy-Item deploy/backend/config.local-nginx.example.json deploy/backend/config.json
docker compose -f docker-compose.local-nginx.yml up -d --build
```

默认入口是 `http://localhost:8080`。这个本地文件包含 `nginx`、`frontend`、`backend` 和 `ip-geo-service`，不包含 PostgreSQL；`database.host` 仍需填写容器可访问的 PostgreSQL 地址。

## 初始化管理员

创建首个用户后执行：

```bash
docker compose exec backend pnpm set-admin
docker compose exec backend pnpm set-admin 2
```

不传 uid 时默认配置 `1` 为管理员。

## 验证

```bash
curl https://account.example.com/.well-known/openid-configuration
curl https://account.example.com/.well-known/jwks.json
curl https://account.example.com/api/oauth2/userinfo
```

`userinfo` 未携带 token 时返回认证错误是正常的，重点是请求能到后端并返回 JSON。

## 更新

```bash
git pull
docker compose up -d --build backend ip-geo-service
docker compose --profile frontend-container up -d --build frontend
```

如果使用宿主机 Nginx 直接服务前端，更新后重新运行 `pnpm --dir frontend build` 并确认 Nginx 指向最新 `dist`。
