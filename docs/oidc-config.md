# OIDC 配置说明

本文说明 `backend/config.json` 中 `oidc` 配置的含义、推荐配置方式，以及 `privateJwk` 的生成方法。

## 基本概念

CatNook Account 的 OIDC 能力基于已有 OAuth2 授权码流程扩展，提供以下端点：

- Discovery: `/.well-known/openid-configuration`
- JWKS: `/.well-known/jwks.json`
- Authorize: `/oauth2/authorize`
- Token: `/api/oauth2/token`
- UserInfo: `/api/oauth2/userinfo`

其中 `issuer` 是 OIDC Provider 的公开身份标识。客户端校验 `id_token` 时会严格比对 JWT 里的 `iss`，因此生产环境必须配置成外部客户端可访问、且稳定不变的地址。

## 字段说明

```json
"oidc": {
  "issuer": "",
  "publicBaseUrl": "",
  "authorizationEndpoint": "",
  "jwksKeyId": "",
  "signingAlg": "RS256",
  "privateJwk": null,
  "allowEphemeralKey": false,
  "accessTokenTtl": 3600,
  "idTokenTtl": 600,
  "refreshTokenTtl": 2592000,
  "authorizationCodeTtl": 180,
  "supportedScopes": ["openid", "profile", "email"]
}
```

- `issuer`: OIDC Provider 的公开地址，不要带末尾 `/`。生产环境必填，例如 `https://account.example.com`。
- `publicBaseUrl`: 公开基础地址，通常和 `issuer` 相同。未配置时会回退到 `issuer`，再回退到 `http://localhost:${httpPort}`。
- `authorizationEndpoint`: 授权页地址。如果授权页由前端路由承载，填前端地址，例如 `https://account.example.com/oauth2/authorize`。
- `jwksKeyId`: JWKS 和 JWT Header 使用的 `kid`。可留空自动从公钥计算；固定 `privateJwk` 后也可以填一个稳定名字。
- `signingAlg`: JWT 签名算法，当前建议保持 `RS256`。
- `privateJwk`: JWT 签名私钥 JWK。生产环境必须固定配置。
- `allowEphemeralKey`: 是否允许在 `privateJwk` 为空时生成临时签名密钥。默认 `false`，此时后端会在启动阶段报错；仅本地开发可设为 `true`。
- `accessTokenTtl`: Access Token 有效期，单位秒。
- `idTokenTtl`: ID Token 有效期，单位秒。
- `refreshTokenTtl`: Refresh Token 有效期，单位秒。
- `authorizationCodeTtl`: 授权码有效期，单位秒。
- `supportedScopes`: 支持的 OIDC Scope，默认 `openid profile email`。

## 本地开发示例

如果后端运行在 `http://localhost:1239`，前端运行在 `http://localhost:1240`：

```json
"oidc": {
  "issuer": "http://localhost:1239",
  "publicBaseUrl": "http://localhost:1239",
  "authorizationEndpoint": "http://localhost:1240/oauth2/authorize",
  "jwksKeyId": "",
  "signingAlg": "RS256",
  "privateJwk": null,
  "allowEphemeralKey": true,
  "accessTokenTtl": 3600,
  "idTokenTtl": 600,
  "refreshTokenTtl": 2592000,
  "authorizationCodeTtl": 180,
  "supportedScopes": ["openid", "profile", "email"]
}
```

`privateJwk` 为 `null` 且 `allowEphemeralKey` 为 `true` 时，后端启动会生成临时签名密钥。这样适合本地调试，但服务重启后旧 token 会失效。

## 生产环境示例

如果账号站统一部署在 `https://account.example.com`：

```json
"oidc": {
  "issuer": "https://account.example.com",
  "publicBaseUrl": "https://account.example.com",
  "authorizationEndpoint": "https://account.example.com/oauth2/authorize",
  "jwksKeyId": "catnook-account-2026",
  "signingAlg": "RS256",
  "privateJwk": {
    "kty": "RSA",
    "n": "...",
    "e": "AQAB",
    "d": "...",
    "p": "...",
    "q": "...",
    "dp": "...",
    "dq": "...",
    "qi": "...",
    "alg": "RS256",
    "use": "sig",
    "kid": "catnook-account-2026"
  },
  "allowEphemeralKey": false,
  "accessTokenTtl": 3600,
  "idTokenTtl": 600,
  "refreshTokenTtl": 2592000,
  "authorizationCodeTtl": 180,
  "supportedScopes": ["openid", "profile", "email"]
}
```

生产环境不要把 `privateJwk` 保持为 `null`，否则每次重启都会生成新的签名密钥，旧 token 和旧 JWKS 缓存都会失效。`allowEphemeralKey` 为 `false` 时，`privateJwk` 缺失会直接导致后端启动失败。

## 生成 privateJwk

在 `backend` 目录运行以下命令：

```powershell
node -e "const {generateKeyPair,exportJWK,calculateJwkThumbprint}=require('jose');(async()=>{const alg='RS256';const {privateKey,publicKey}=await generateKeyPair(alg,{extractable:true});const publicJwk=await exportJWK(publicKey);const jwk=await exportJWK(privateKey);jwk.alg=alg;jwk.use='sig';jwk.kid=await calculateJwkThumbprint(publicJwk);console.log(JSON.stringify(jwk,null,2));})();"
```

把输出的整个 JSON 对象填入 `oidc.privateJwk`。如果想让 `jwksKeyId` 和私钥里的 `kid` 保持一致，可以把输出里的 `kid` 复制到 `oidc.jwksKeyId`。

也可以输出到文件，方便手动复制：

```powershell
node -e "const {generateKeyPair,exportJWK,calculateJwkThumbprint}=require('jose');(async()=>{const alg='RS256';const {privateKey,publicKey}=await generateKeyPair(alg,{extractable:true});const publicJwk=await exportJWK(publicKey);const jwk=await exportJWK(privateKey);jwk.alg=alg;jwk.use='sig';jwk.kid=await calculateJwkThumbprint(publicJwk);console.log(JSON.stringify(jwk,null,2));})();" > oidc-private-jwk.json
```

`privateJwk` 是私钥，必须按密钥处理。不要提交到 Git，不要发给客户端，不要放进前端环境变量。

## 客户端接入信息

客户端通常只需要配置 Discovery 地址：

```text
https://account.example.com/.well-known/openid-configuration
```

如果客户端不支持 Discovery，则手动填写：

- Issuer: `https://account.example.com`
- Authorization Endpoint: `https://account.example.com/oauth2/authorize`
- Token Endpoint: `https://account.example.com/api/oauth2/token`
- UserInfo Endpoint: `https://account.example.com/api/oauth2/userinfo`
- JWKS URI: `https://account.example.com/.well-known/jwks.json`
- Response Type: `code`
- Grant Type: `authorization_code`
- PKCE: `S256`
- Scopes: `openid profile email`

## 验证配置

配置完成并启动后端后，先打开 Discovery 文档：

```powershell
curl "http://localhost:1239/.well-known/openid-configuration"
```

重点检查这些字段是否是客户端能访问到的地址：

- `issuer`
- `authorization_endpoint`
- `token_endpoint`
- `userinfo_endpoint`
- `jwks_uri`

然后检查 JWKS：

```powershell
curl "http://localhost:1239/.well-known/jwks.json"
```

如果 `privateJwk` 固定，后端重启前后 JWKS 里的 `kid` 和公钥内容应保持不变。

## 常见问题

- `issuer` 不匹配：客户端报 `invalid issuer` 或 `issuer mismatch`。检查客户端配置和 Discovery 里的 `issuer` 是否完全一致。
- 授权页打不开：检查 `authorizationEndpoint` 是否指向前端路由，且前端能访问后端 API。
- Token 换取失败：检查客户端的回调地址、Client Secret、PKCE `code_verifier` 是否和授权请求匹配。
- 重启后 token 失效：生产环境需要固定 `privateJwk`，不要使用 `null`。
- 反向代理后地址错误：`issuer` 和 `publicBaseUrl` 应填写外部 HTTPS 地址，不要填写内网地址或容器地址。