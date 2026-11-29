# 部署说明

本文按生产环境说明：服务器已有 Nginx 和 PostgreSQL 容器，本项目的 Compose 只运行 CatNook Account 后端和 IP Geo 服务，前端静态文件由后端进程直接托管。

## 服务结构

- 宿主机 Nginx（可选）：只做 HTTPS 终止与反向代理，不服务前端静态文件。
- PostgreSQL：使用服务器上已有的 PostgreSQL 容器，不在本项目 Compose 中创建。
- `backend`：NestJS 后端，同时提供 `/api`、`/.well-known` 和前端页面，默认绑定 `127.0.0.1:1239`。
- `ip-geo-service`：内部 IP 地理位置查询服务，只给后端调用。

前端构建产物在镜像内被复制到 `/app/public`，由后端的 `express.static` 与 SPA 回退统一提供，因此不再需要 nginx 容器或额外的静态站点配置。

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
- `database.maxConnections`：连接池上限，默认 `20`。
- `session.secret`：填写长期固定的随机字符串，至少 32 个字符（`openssl rand -base64 48`）。缺失或仍是示例占位值时后端会拒绝启动。
- `session.cookieSecure`：通过 HTTPS 提供服务时保持 `true`；本地 http 调试才设为 `false`。
- `security.trustProxy`：反向代理层数，默认 `1`。设置后后端用 `req.ip` 取得真实客户端 IP，限流与登录日志才按真实来源统计。
- `security.allowedOrigins`：允许的来源列表，留空时会自动取 `webAuthn.expectedOrigin`、`oidc.issuer`、`oidc.publicBaseUrl`。非 GET 请求会校验 `Origin`/`Referer`，不在列表内会被拒绝。
- `oidc.issuer`、`oidc.publicBaseUrl`、`oidc.authorizationEndpoint`：填写外部 HTTPS 地址。
- `static.enabled`：是否由后端托管前端静态文件，生产环境保持 `true`；只跑 API 或本地对接 Vite dev server 时设为 `false`。启用时 `static.directory`（相对后端根目录，默认 `public`）下必须有 `index.html`，否则后端拒绝启动。
- `oidc.privateJwk`：生产环境必须固定配置，生成方式见 [OIDC 配置说明](./oidc-config.md)。仅本地开发可设置 `oidc.allowEphemeralKey` 为 `true`。
- `webAuthn.rpID` 和 `webAuthn.expectedOrigin`：填写公网域名和 HTTPS 源。
- `smtpConfig`：填写发信账号。`from` 为发件人显示名与地址（如 `CatNook Account <no-reply@example.com>`），留空时回退到 `auth.user`。

配置文件必须存在，缺失时后端会直接报错并提示路径，可用环境变量 `CATNOOK_CONFIG_PATH` 指定其他位置。

IP Geo 数据文件放到 `ip-geo-service/data/`，可直接用仓库脚本下载（自动复用 `HTTP_PROXY` / `HTTPS_PROXY`）：

```bash
./scripts/download-ip-geo-data.sh
```

```powershell
pwsh -File scripts/download-ip-geo-data.ps1
```

```text
ip-geo-service/data/ip2region_v4.xdb
ip-geo-service/data/ip2region_v6.xdb
ip-geo-service/data/GeoLite2-City.mmdb
ip-geo-service/data/GeoLite2-ASN.mmdb
```

缺少某个数据文件时 IP Geo 服务仍可启动，只是对应字段返回为空或 `Unknown`。

## 容器运行方式

- `backend` 以 `node` 用户运行，只对 `/app/logs` 有写权限；`config.json` 以只读方式挂载。
- `ip-geo-service` 使用只读根文件系统，临时目录挂载为 `tmpfs`。
- 所有服务启用 `no-new-privileges` 与 `init`，以便正确回收子进程。

## 从旧版本升级

1. 重新执行一次表结构文件（可重复执行），新增会话表、`emailVerified` 列、唯一约束与索引：

```bash
docker exec -i <postgres-container-name> psql -U nyancy_account -d nyancy_account < backend/sql/nya_normal.sql
```

2. 补一份真实收到的邮件确认状态（可选，用于修正历史数据）：

```sql
UPDATE "user" SET "emailVerified" = true WHERE "verifyToken" IS NULL;
```

3. 比对 `deploy/backend/config.example.json`，补齐 `session`、`security`、`log`、`static`、`database.maxConnections` 等新增字段，并删除已废弃的 `isReverseProxy`、`isCdn`。
4. 反向代理后必须正确设置 `X-Real-IP` 与 `X-Forwarded-For`（示例 Nginx 已包含），并把 `security.trustProxy` 设成实际的代理层数，否则所有用户会共用同一个限流桶。
5. 旧的 `frontend` 静态容器与 `docker-compose.local-nginx.yml` 已删除，前端改由后端托管：更新后执行 `docker compose up -d --build` 即可，同时移除宿主机 Nginx 中指向 `127.0.0.1:1240` 的 `location`，以及 `/v1/` 到 `/api/` 的重写规则（前端请求路径已统一为 `/api`）。

## 启动服务

镜像已发布到 Docker Hub（`yokinanya/catnook-account`、`yokinanya/catnook-ip-geo-service`），可以直接拉取预构建镜像启动：

```bash
docker compose pull
docker compose up -d
```

需要固定版本时在 `.env` 里把 `CATNOOK_ACCOUNT_IMAGE`、`CATNOOK_IP_GEO_IMAGE` 改成带版本标签的完整镜像名（例如 `yokinanya/catnook-account:1.0.0`）。

也可以在本机从源码构建，一次构建同时产出后端和前端静态文件：

```bash
docker compose up -d --build
```

不想使用 Docker 时，也可以在本机构建后再启动后端：

```bash
pnpm --dir frontend build
rm -rf backend/public && cp -r frontend/dist backend/public
pnpm --dir backend start:prod
```

`frontend/dist` 复制到 `backend/public` 后，后端会直接对外提供前端页面；`config.json` 里的 `static.enabled` 需要保持 `true`。Windows 上把 `rm -rf`/`cp -r` 换成 `Remove-Item -Recurse -Force backend/public` 与 `Copy-Item -Recurse frontend/dist backend/public`。

## 反向代理示例

宿主机 Nginx 只需要把整个站点转发到 `127.0.0.1:1239`，前端页面、`/api` 和 `/.well-known` 都由后端处理：

```nginx
server {
  listen 443 ssl http2;
  server_name account.example.com;
  server_tokens off;

  # HSTS 只能在确认全站 HTTPS 可用后开启
  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

  client_max_body_size 1m;

  location / {
    proxy_pass http://127.0.0.1:1239;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

安全响应头、静态资源缓存策略和 SPA 回退都由后端负责，无需在 Nginx 侧重复配置。

注意：不要在 Nginx 里为 `/favicon.ico`、`/robots.txt` 添加 `location =` 精确匹配（`nginxconfig.io` 生成的 `general.conf` 默认就带这两条），它们的优先级高于 `location /`，会让请求绕过反向代理直接返回 404，表现为浏览器标签页没有站点图标。

## 本地开发

后端和前端分别启动，Vite dev server 监听 `127.0.0.1:1240`，并把 `/api`、`/.well-known` 代理到 `127.0.0.1:1239`：

```powershell
Copy-Item deploy/backend/config.local.example.json backend/config.json
pnpm --dir backend start:dev
pnpm --dir frontend dev
```

`config.local.example.json` 里 `static.enabled` 为 `false`，避免本地没有 `backend/public/index.html` 时启动失败。访问 `http://127.0.0.1:1240`。

## 初始化管理员

创建首个用户后执行：

```bash
docker compose exec backend pnpm set-admin
docker compose exec backend pnpm set-admin 2
```

不传 uid 时默认配置 `1` 为管理员。

## 验证

```bash
curl https://account.example.com/
curl https://account.example.com/.well-known/openid-configuration
curl https://account.example.com/.well-known/jwks.json
curl https://account.example.com/api/oauth2/userinfo
```

第一条应返回前端 `index.html`，`userinfo` 未携带 token 时返回认证错误是正常的，重点是请求能到后端并返回 JSON。

## 更新

使用预构建镜像：

```bash
git pull
docker compose pull
docker compose up -d
```

从源码重新构建：

```bash
git pull
docker compose up -d --build
```

前端与后端在同一个镜像内构建，更新后不再需要单独重建静态站点。
