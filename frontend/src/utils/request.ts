import axios_, { AxiosError, AxiosResponse } from 'axios'
import { indexStore } from '@/stores'

const { showMsg } = indexStore()

const baseURL = '/api'
const REQUEST_TIMEOUT_MS = 15000
const SILENT_ERROR_PREFIX = baseURL + '/user/info'

const axios = axios_.create({
  baseURL: baseURL,
  timeout: REQUEST_TIMEOUT_MS
})

axios.interceptors.response.use(
  (response: AxiosResponse) => response,
  (err: AxiosError<{ msg?: string }>) => {
    const requestUrl = `${err.config?.baseURL ?? ''}${err.config?.url ?? ''}`
    if (!requestUrl.startsWith(SILENT_ERROR_PREFIX)) {
      const message = err.response?.data?.msg || err.message || '请求失败'
      showMsg(message, 'red')
    }
    return Promise.reject(err)
  }
)

export { axios, baseURL }
