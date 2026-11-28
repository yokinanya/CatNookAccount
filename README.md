<p align="center">
  <img src="https://s3.yokina.moe/previews/miya/miya_mi_cat/0418f3a8039b0964-240.webp" width="200" alt="Logo" />
</p>

<h1 align="center">CatNook Account</h1>

<p align="center">
  <a href="./LICENSE">
    <img alt="License" src="https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square"/>
  </a>
  <a href="https://www.npmjs.com">
    <img alt="Static Badge" src="https://img.shields.io/badge/npm-v10.5.0-blue?style=flat-square" />
  </a>
  <a href="https://nodejs.org">
    <img alt="Static Badge" src="https://img.shields.io/badge/node-v18.17.1-blue.svg?style=flat-square" />
  </a>
</p>

## 项目介绍

这是一个提供基于 OAuth2.0 / OIDC 标准协议的账号快捷登录服务平台，可以帮助开发者快速实现账号快捷登录功能。

- 图标、页面插图和表情形象主要来自 [猫猫冲表情站](https://stickers.catnook.zip/) 收录资源，相关版权归原作者所有：
  - [喵田弥夜](https://space.bilibili.com/846180)
  - [桃井最中](https://space.bilibili.com/692437895)

### 官方网站

待更新。

## 使用文档

- [OIDC 配置说明](./docs/oidc-config.md)
- [部署说明](./docs/deployment.md)

## 数据库

后端使用 PostgreSQL。首次部署只需要创建空库并导入表结构，不迁移旧数据：

```bash
createdb nyancy_account
psql -d nyancy_account -f backend/sql/nya_normal.sql
```

该 SQL 文件可以重复执行：表与索引都是 `IF NOT EXISTS`，新增列使用 `ADD COLUMN IF NOT EXISTS`。

然后复制 `deploy/backend/config.example.json` 为 `backend/config.json`，配置 `database`、`session.secret`、`security.allowedOrigins`、`webAuthn` 和 `oidc`。后端启动时会校验配置，缺少必填项会直接报错退出。

创建首个用户后，可以把指定 uid 配置为管理员，默认 uid 为 `1`：

```bash
pnpm --dir backend set-admin
pnpm --dir backend set-admin 2
```

## 功能

- 用户注册、登录
- OAuth2.0 协议授权

## 贡献者

CatNook Account 基于上游项目 [NyancyAccount](https://github.com/Nyancy-Org/NyancyAccount) 继续开发，感谢上游项目作者与所有贡献者。

![贡献者列表](https://contrib.nn.ci/api?repo=Nyancy-Org/NyancyAccount)

## 许可证

根据 [Apache 2.0](./LICENSE) 协议开源
