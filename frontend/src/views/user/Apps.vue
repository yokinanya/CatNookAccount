<script lang="ts" setup>
import { computed, ref, onMounted } from 'vue'
import { OAuth2AuthorizationInfo, OAuth2ClientInfo, OidcProviderMetadata } from '@/types'
import {
  getMyOAuth2AppsApi,
  delMyOAuth2AppApi,
  getMyOAuth2AuthorizationsApi,
  revokeMyOAuth2AuthorizationApi,
  getOidcProviderMetadataApi
} from '@/apis/oauth2'
import oOauth2 from './dialog/oOauth2.vue'
import { indexStore } from '@/stores'
import { resetOAuth2SecretApi } from '@/apis/oauth2'

const { showMsg, openConfirmDialog } = indexStore()
const serverItems = ref<OAuth2ClientInfo[]>([])
const authorizedItems = ref<OAuth2AuthorizationInfo[]>([])
const oOauth2Dialog = ref<InstanceType<typeof oOauth2>>()
const cardLoading = ref(false)

const fallbackProviderMetadata = (): OidcProviderMetadata => ({
  issuer: window.location.origin,
  authorization_endpoint: `${window.location.origin}/oauth2/authorize`,
  token_endpoint: `${window.location.origin}/api/oauth2/token`,
  userinfo_endpoint: `${window.location.origin}/api/oauth2/userinfo`,
  jwks_uri: `${window.location.origin}/.well-known/jwks.json`
})

const providerMetadata = ref<OidcProviderMetadata>(fallbackProviderMetadata())
const providerEndpoints = computed(() => [
  {
    label: 'OpenID 连接自动发现 URL',
    value: `${providerMetadata.value.issuer.replace(/\/$/, '')}/.well-known/openid-configuration`
  },
  { label: '身份验证 URL', value: providerMetadata.value.authorization_endpoint },
  { label: '令牌 URL', value: providerMetadata.value.token_endpoint },
  { label: '证书 URL', value: providerMetadata.value.jwks_uri }
])

const listItems = (value?: string, fallback?: string) => {
  const source = value || fallback || ''
  if (!source) return []
  try {
    const parsed = JSON.parse(source)
    if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean)
  } catch (e) {
    return source
      .split(/[\n,\s]+/)
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return []
}

const getAppList = async () => {
  cardLoading.value = true
  const { data } = await getMyOAuth2AppsApi()
  serverItems.value = data
  cardLoading.value = false
}

const getAuthorizationList = async () => {
  const { data } = await getMyOAuth2AuthorizationsApi()
  authorizedItems.value = data
}

const getProviderMetadata = async () => {
  try {
    providerMetadata.value = await getOidcProviderMetadataApi()
  } catch (err) {
    console.warn('OIDC Provider 元数据获取失败，已使用当前站点地址作为兜底', err)
  }
}

const toDelete = async (item: OAuth2ClientInfo) => {
  const flag = await openConfirmDialog('警告', '你确定要删除这个 OAuth2 应用吗？此操作不可逆转！')
  if (!flag) return
  cardLoading.value = true
  const { msg } = await delMyOAuth2AppApi(item)
  await getAppList()
  return showMsg(msg, 'green')
}

const toResetSecret = async (item: OAuth2ClientInfo) => {
  const flag = await openConfirmDialog('警告', '是否重置此应用的密钥？')
  if (!flag) return
  cardLoading.value = true
  const { msg } = await resetOAuth2SecretApi(item)
  await getAppList()
  return showMsg(msg, 'green')
}

const toRevokeAuthorization = async (item: OAuth2AuthorizationInfo) => {
  const flag = await openConfirmDialog('警告', `是否撤销 ${item.client?.name || item.clientId} 的授权？`)
  if (!flag) return
  cardLoading.value = true
  const { msg } = await revokeMyOAuth2AuthorizationApi(item)
  await getAuthorizationList()
  cardLoading.value = false
  return showMsg(msg, 'green')
}

onMounted(async () => {
  await Promise.all([getAppList(), getAuthorizationList(), getProviderMetadata()])
})
</script>

<template>
  <div>
    <v-progress-linear indeterminate v-if="cardLoading"></v-progress-linear>
    <v-card-title class="d-flex align-center justify-space-between">
      总计 {{ serverItems.length }} 个应用
      <v-btn
        class="ml-4"
        variant="outlined"
        color="primary"
        prepend-icon="mdi-plus"
        @click="oOauth2Dialog?.openDialog()"
        >添加</v-btn
      >
    </v-card-title>

    <v-card-text>
      <v-expansion-panels flat class="pa-0" variant="accordion">
        <v-expansion-panel v-for="(item, i) in serverItems" :key="i" :title="item.name">
          <v-expansion-panel-text>
            <v-row align="center">
              <v-col cols="12" sm="12" md="6">
                <p class="text-subtitle-1 font-weight-medium">ID</p>
                <span class="text-body-2 text-medium-emphasis">{{ item.id }}</span>
              </v-col>
              <v-col cols="12" sm="12" md="6">
                <p class="text-subtitle-1 font-weight-medium">客户端 Secret</p>
                <CopyTool :text="item.secret">
                  <template #default="{ copy, style, act }">
                    <span
                      v-bind="act"
                      @click="copy"
                      :style="style"
                      class="text-body-2 text-medium-emphasis"
                      >{{ item.secret }}</span
                    >
                  </template>
                </CopyTool>
                <v-tooltip text="重置密钥" location="bottom">
                  <template v-slot:activator="{ props }">
                    <v-icon
                      v-bind="props"
                      icon="mdi-lock-reset"
                      color="warning"
                      class="ml-2"
                      @click="toResetSecret(item)"
                    ></v-icon>
                  </template>
                </v-tooltip>
              </v-col>
              <v-col cols="12" sm="12" md="6">
                <p class="text-subtitle-1 font-weight-medium">回调 Url</p>
                <div class="d-flex flex-column ga-1">
                  <CopyTool
                    v-for="redirectUri in listItems(item.redirectUris, item.redirect)"
                    :key="redirectUri"
                    :text="redirectUri"
                    location="bottom"
                  >
                    <template #default="{ copy, style, act }">
                      <span
                        v-bind="act"
                        @click="copy"
                        :style="style"
                        class="text-body-2 text-medium-emphasis endpoint-url"
                        >{{ redirectUri }}</span
                      >
                    </template>
                  </CopyTool>
                </div>
              </v-col>
              <v-col cols="12" sm="12" md="6">
                <p class="text-subtitle-1 font-weight-medium">授权范围</p>
                <div class="d-flex flex-wrap ga-2">
                  <v-chip
                    v-for="scope in listItems(item.allowedScopes, 'openid profile email')"
                    :key="scope"
                    size="small"
                    variant="tonal"
                  >
                    {{ scope }}
                  </v-chip>
                </div>
              </v-col>
              <v-col cols="12" sm="12" md="6">
                <p class="text-subtitle-1 font-weight-medium">PKCE</p>
                <v-chip size="small" :color="item.requirePkce ? 'primary' : 'default'">
                  {{ item.requirePkce ? '要求 S256' : '可选' }}
                </v-chip>
              </v-col>
              <v-col v-for="endpoint in providerEndpoints" :key="endpoint.label" cols="12">
                <p class="text-subtitle-1 font-weight-medium">{{ endpoint.label }}</p>
                <CopyTool :text="endpoint.value" location="bottom">
                  <template #default="{ copy, style, act }">
                    <span
                      v-bind="act"
                      @click="copy"
                      :style="style"
                      class="text-body-2 text-medium-emphasis endpoint-url"
                      >{{ endpoint.value }}</span
                    >
                  </template>
                </CopyTool>
              </v-col>
              <v-col cols="12" sm="12" md="6">
                <v-btn
                  color="primary"
                  class="mr-4"
                  variant="outlined"
                  prepend-icon="mdi-pencil-outline"
                  @click="oOauth2Dialog?.openDialog(item)"
                  >编辑</v-btn
                >
                <v-btn
                  color="red"
                  variant="tonal"
                  prepend-icon="mdi-delete-outline"
                  @click="toDelete(item)"
                  >删除</v-btn
                >
              </v-col>
            </v-row>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </v-card-text>

    <v-divider></v-divider>

    <v-card-title class="d-flex align-center justify-space-between">
      已授权 {{ authorizedItems.length }} 个应用
    </v-card-title>

    <v-card-text>
      <v-expansion-panels flat class="pa-0" variant="accordion">
        <v-expansion-panel
          v-for="item in authorizedItems"
          :key="item.id"
          :title="item.client?.name || `Client ${item.clientId}`"
        >
          <v-expansion-panel-text>
            <v-row align="center">
              <v-col cols="12" sm="6">
                <p class="text-subtitle-1 font-weight-medium">Client ID</p>
                <span class="text-body-2 text-medium-emphasis">{{ item.clientId }}</span>
              </v-col>
              <v-col cols="12" sm="6">
                <p class="text-subtitle-1 font-weight-medium">Scope</p>
                <span class="text-body-2 text-medium-emphasis">{{ item.scopes || '-' }}</span>
              </v-col>
              <v-col cols="12" sm="6">
                <p class="text-subtitle-1 font-weight-medium">授权时间</p>
                <span class="text-body-2 text-medium-emphasis">{{ new Date(item.createdAt ?? '').toLocaleString() }}</span>
              </v-col>
              <v-col cols="12" sm="6">
                <p class="text-subtitle-1 font-weight-medium">最近使用</p>
                <span class="text-body-2 text-medium-emphasis">{{ new Date(item.updatedAt ?? '').toLocaleString() }}</span>
              </v-col>
              <v-col cols="12">
                <v-btn
                  color="red"
                  variant="tonal"
                  prepend-icon="mdi-shield-remove-outline"
                  @click="toRevokeAuthorization(item)"
                  >撤销授权</v-btn
                >
              </v-col>
            </v-row>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </v-card-text>

    <oOauth2 ref="oOauth2Dialog" @update="getAppList" />
  </div>
</template>

<style scoped>
.endpoint-url {
  cursor: pointer;
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: bottom;
  white-space: nowrap;
}
</style>
