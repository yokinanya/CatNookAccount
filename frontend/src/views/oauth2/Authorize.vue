<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useRouteHash, useRouteQuery } from '@vueuse/router'
import router from '@/router'
import { indexStore } from '@/stores'
import { getOAuth2AppInfoApi, getCodeApi } from '@/apis/oauth2'
import { useDisplay } from 'vuetify'

const emit = defineEmits<{
  update: [type: 'title' | 'image', arg: string]
  reset: []
}>()
const { xs } = useDisplay()
const { isLogin, showMsg } = indexStore()
const client_id = useRouteQuery('client_id')
const response_type = useRouteQuery('response_type')
const redirect_uri = useRouteQuery('redirect_uri')
const scope = useRouteQuery('scope')
const nonce = useRouteQuery('nonce')
const codeChallenge = useRouteQuery('code_challenge')
const codeChallengeMethod = useRouteQuery('code_challenge_method')
const urlHash = useRouteHash()
const state2 = useRouteQuery('state')
const checked = ref(false)
const cardLoading = ref(false)
const btnLoading = ref(false)
const ok = ref(true)
const clientInfo = ref<{
  id: number
  createdAt: Date
  name: string
  logoUri?: string
  clientUri?: string
  allowedScopes?: string
}>()

const queryString = (value: unknown) => {
  const firstValue = Array.isArray(value) ? value[0] : value
  return typeof firstValue === 'string' ? firstValue.trim() : ''
}

const clientIdValue = computed(() => queryString(client_id.value))
const responseTypeValue = computed(() => queryString(response_type.value) || 'code')
const redirectUriValue = computed(() => queryString(redirect_uri.value))
const scopeValue = computed(() => queryString(scope.value))
const stateValue = computed(() => queryString(state2.value))
const nonceValue = computed(() => queryString(nonce.value))
const codeChallengeValue = computed(() => queryString(codeChallenge.value))
const codeChallengeMethodValue = computed(() => queryString(codeChallengeMethod.value))

const scopeMap: Record<string, { title: string; icon: string }> = {
  openid: { title: '登录身份标识', icon: 'mdi-card-account-details-outline' },
  profile: { title: '基础资料', icon: 'mdi-account-circle-outline' },
  email: { title: '邮箱地址', icon: 'mdi-email-outline' }
}

const requestedScopes = computed(() =>
  scopeValue.value
    .split(/\s+/)
    .map((item) => item.trim())
    .filter(Boolean)
)

const permissionItems = computed(() => {
  if (requestedScopes.value.length === 0) {
    return [{ title: '基础 OAuth2 授权', icon: 'mdi-key-variant' }]
  }

  return requestedScopes.value.map((item) => ({
    title: scopeMap[item]?.title ?? item,
    icon: scopeMap[item]?.icon ?? 'mdi-shield-key-outline'
  }))
})

const toErr = (msg: string, img = '044.png') => {
  emit('update', 'image', img)
  router.replace({
    path: '/oauth2/error',
    query: { msg }
  })
}

const SAFE_REDIRECT_PROTOCOLS = ['https:', 'http:']
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]']

// 回调地址必须是 https，或指向本机的 http 地址，避免 javascript: 等协议被执行
const isSafeRedirectUri = (value: string) => {
  try {
    const url = new URL(value)
    if (!SAFE_REDIRECT_PROTOCOLS.includes(url.protocol)) return false
    if (url.username || url.password) return false
    if (url.protocol === 'http:' && !LOOPBACK_HOSTS.includes(url.hostname)) return false
    return true
  } catch {
    return false
  }
}

const buildRedirectUrl = (redirectUri: string, code: string, state?: string) => {
  const target = new URL(redirectUri)
  target.searchParams.set('code', code)
  if (state) target.searchParams.set('state', state)
  return target.toString()
}

const checkQuery = () => {
  if (!isLogin.value) {
    const thisUrl = encodeURIComponent(window.location.href)
    return router.replace({
      path: '/auth/login',
      query: { redirect: thisUrl }
    })
  }
  if (!clientIdValue.value) return toErr('无效的客户端 ID')
  if (responseTypeValue.value !== 'code') return toErr('不支持的响应类型')
  if (!isSafeRedirectUri(redirectUriValue.value)) return toErr('无效的重定向 Url')
  checked.value = true
  init()
}

const init = async () => {
  cardLoading.value = true
  const { msg, data } = await getOAuth2AppInfoApi(clientIdValue.value)
  if (data) clientInfo.value = data
  else toErr(msg)

  cardLoading.value = false
}

const authorize = async () => {
  btnLoading.value = true
  const _ru = redirectUriValue.value
  const _uh = (urlHash.value as string) ?? ''
  if (!isSafeRedirectUri(_ru)) {
    btnLoading.value = false
    return toErr('无效的重定向 Url')
  }
  try {
    const { data } = await getCodeApi({
      client_id: clientIdValue.value,
      state: stateValue.value || undefined,
      redirect_uri: _ru,
      scope: scopeValue.value || undefined,
      nonce: nonceValue.value || undefined,
      code_challenge: codeChallengeValue.value || undefined,
      code_challenge_method: codeChallengeMethodValue.value || undefined
    })
    const { code, state } = data
    if (stateValue.value && state !== stateValue.value) {
      btnLoading.value = false
      return showMsg('state 不匹配，可能遭受到了攻击', 'red')
    }
    emit('update', 'image', '086.png')
    ok.value = false
    setTimeout(() => {
      window.location.href = buildRedirectUrl(_ru, code, state) + _uh
    }, 2000)
  } finally {
    btnLoading.value = false
  }
}

const back = () => {
  window.history.back()
}

onMounted(() => {
  checkQuery()
})

onUnmounted(() => emit('reset'))
</script>

<template>
  <v-card :disabled="!checked" variant="flat" class="brightness" :loading="cardLoading">
    <v-card-text :class="ok ? 'pb-0' : ''">
      <p class="text-body-1">第三方应用 {{ clientInfo?.name }} 正在向您请求获取权限</p>
      <v-card v-if="!ok" class="mt-4" variant="tonal" color="success">
        <v-card-title>欧耶 ~ (/≧▽≦)/~</v-card-title>
        <v-card-text>授权成功，正在重定向......</v-card-text>
      </v-card>

      <v-card color="primary" variant="tonal" class="my-4">
        <v-card-title class="text-body-1"> 应用信息 </v-card-title>
        <v-card-text>
          <v-row v-if="!xs">
            <v-col cols="6" sm="12" md="6">
              <p class="text-subtitle-1 font-weight-medium">ID</p>
              <span class="text-body-2 text-medium-emphasis">{{ clientInfo?.id }}</span>
            </v-col>
            <v-col cols="6" sm="12" md="6">
              <p class="text-subtitle-1 font-weight-medium">创建时间</p>
              <span class="text-body-2 text-medium-emphasis">{{
                new Date(clientInfo?.createdAt ?? '').toLocaleString()
              }}</span>
            </v-col>
          </v-row>
          <v-list v-else density="compact" base-color="primary">
            <v-list-item title="ID" :subtitle="clientInfo?.id" prepend-icon="mdi-id-card">
            </v-list-item>
            <v-list-item
              title="创建时间"
              :subtitle="new Date(clientInfo?.createdAt ?? '').toLocaleString()"
              prepend-icon="mdi-clock-time-four-outline"
            >
            </v-list-item>
          </v-list>
        </v-card-text>
      </v-card>
      <v-card v-if="ok" color="warning" variant="tonal">
        <v-card-title class="text-body-1"> 授权信息 </v-card-title>
        <v-card-text class="pb-0">
          <v-list density="compact" base-color="orange-darken-2">
            <v-list-item
              v-for="item in permissionItems"
              :key="item.title"
              :title="item.title"
              :prepend-icon="item.icon"
            >
            </v-list-item>
          </v-list>
        </v-card-text>
      </v-card>
    </v-card-text>
    <v-card-actions v-if="ok" style="padding: 1rem">
      <v-btn class="flex-grow-1" color="error" prepend-icon="mdi-close" @click="back"> 取消 </v-btn>

      <v-btn
        class="flex-grow-1"
        color="primary"
        variant="outlined"
        append-icon="mdi-check"
        @click="authorize"
        :loading="btnLoading"
      >
        授权
      </v-btn>
    </v-card-actions>
  </v-card>
</template>
