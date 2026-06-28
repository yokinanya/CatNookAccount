<script lang="ts" setup>
import { ref } from 'vue'
import { indexStore } from '@/stores'
import { useDisplay } from 'vuetify'
import type { VForm } from 'vuetify/lib/components/index.mjs'
import _ from 'lodash'
import { updateMyOAuth2AppApi, newOAuth2AppApi } from '@/apis/oauth2'
import { OAuth2ClientInfo } from '@/types'
import OAuth2ListInput from '@/components/oauth2/OAuth2ListInput.vue'

const emit = defineEmits(['update'])
const { xs } = useDisplay()
const btnLoading = ref(false)
const { showMsg } = indexStore()
const form = ref<InstanceType<typeof VForm>>()
const scopeItems = ['openid', 'profile', 'email']
const requiredRedirectRules = [(value: string[]) => (value.length > 0 ? true : '请填写回调地址')]
const defaultFormData = (): OAuth2ClientInfo => ({
  id: 0,
  userId: 0,
  name: '',
  secret: '',
  redirect: '',
  redirectUris: '',
  allowedScopes: 'openid profile email',
  grantTypes: 'authorization_code refresh_token',
  responseTypes: 'code',
  tokenEndpointAuthMethod: 'client_secret_basic',
  requirePkce: false,
  logoUri: '',
  clientUri: '',
  contacts: '',
  createdAt: new Date(),
  updatedAt: new Date()
})
const formData = ref<OAuth2ClientInfo>(defaultFormData())
const open = ref(false)
const isEditMode = ref(false)

const openDialog = (appInfo?: OAuth2ClientInfo) => {
  open.value = true
  if (appInfo) {
    formData.value = _.cloneDeep(appInfo)
    formData.value.redirectUris ||= formData.value.redirect
    isEditMode.value = true
  } else {
    formData.value = defaultFormData()
    isEditMode.value = false
  }
}

const getListItems = (value?: string) => {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean)
  } catch (e) {
    return value
      .split(/[\n,\s]+/)
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return []
}

const prepareProtocolDefaults = () => {
  const redirectUri = getListItems(formData.value.redirectUris)[0] || formData.value.redirect
  formData.value.redirect = redirectUri
  formData.value.redirectUris ||= redirectUri
  formData.value.allowedScopes ||= 'openid profile email'
  formData.value.grantTypes = 'authorization_code refresh_token'
  formData.value.responseTypes = 'code'
  formData.value.tokenEndpointAuthMethod = 'client_secret_basic'
}

const handleOk = async () => {
  try {
    if (!form.value) return
    const { valid } = await form.value.validate()
    if (!valid) return
    btnLoading.value = true
    prepareProtocolDefaults()
    const { msg } = isEditMode.value
      ? await updateMyOAuth2AppApi(formData.value)
      : await newOAuth2AppApi(formData.value)
    showMsg(msg, 'green')
    emit('update')
    handleCancel()
  } finally {
    btnLoading.value = false
  }
}

const handleCancel = async () => {
  open.value = false
  form.value?.reset()
}

defineExpose({
  openDialog
})
</script>

<template>
  <v-dialog v-model="open" max-width="720" persistent>
    <v-card :title="(isEditMode ? '编辑' : '新增') + ' OAuth2 应用'" variant="flat">
      <v-card-text class="py-0 pt-5">
        <v-form ref="form" fast-fail @submit.prevent>
          <!-- density="compact" -->
          <v-text-field
            v-model="formData.name"
            :rules="[(v) => (v && v.length > 0 ? true : false)]"
            clearable
            label="名称"
            :disabled="btnLoading"
          >
          </v-text-field>
          <OAuth2ListInput
            v-model="formData.redirectUris"
            label="允许回调 Url"
            joiner="newline"
            :rows="2"
            :rules="requiredRedirectRules"
            :disabled="btnLoading"
          ></OAuth2ListInput>
          <OAuth2ListInput
            v-model="formData.allowedScopes"
            label="授权范围"
            :items="scopeItems"
            :disabled="btnLoading"
          ></OAuth2ListInput>
          <v-row :no-gutters="xs">
            <v-col cols="12">
              <v-switch
                v-model="formData.requirePkce"
                color="primary"
                label="要求 PKCE S256"
                :disabled="btnLoading"
              >
              </v-switch>
            </v-col>
          </v-row>
          <v-text-field
            v-model="formData.logoUri"
            clearable
            label="Logo Url"
            :disabled="btnLoading"
          >
          </v-text-field>
          <v-text-field
            v-model="formData.clientUri"
            clearable
            label="应用主页"
            :disabled="btnLoading"
          >
          </v-text-field>
          <v-row :no-gutters="xs" v-if="isEditMode">
            <v-col cols="12" xs="12" sm="6">
              <v-text-field
                :model-value="new Date(formData.createdAt).toLocaleString()"
                readonly
                label="创建日期"
              ></v-text-field>
            </v-col>
            <v-col cols="12" xs="12" sm="6">
              <v-text-field
                :model-value="new Date(formData.updatedAt).toLocaleString()"
                readonly
                label="最后更新"
              ></v-text-field>
            </v-col>
          </v-row>
        </v-form>
      </v-card-text>
      <v-card-actions>
        <v-spacer></v-spacer>
        <v-btn @click="handleCancel"> 取消 </v-btn>

        <v-btn @click="handleOk" color="primary" :loading="btnLoading"> 确定 </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
