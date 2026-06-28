<script lang="ts" setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { brandAssetUrl } from '@/utils'

const route = useRoute()
const router = useRouter()

const option = ref({
  title: '',
  image: ''
})

const update = (type: keyof typeof option.value, arg: string) => (option.value[type] = arg)

const reset = () =>
  (option.value = {
    title: '',
    image: ''
  })

const pageImage = computed(() => option.value.image || route.meta.image)
const pageImageUrl = computed(() => brandAssetUrl(pageImage.value))
const pageTitle = computed(() => option.value.title || route.meta.title)
</script>

<template>
  <v-row class="h-100" justify="center" align="center" no-gutters>
    <v-col xl="4" md="6" sm="8" xs="12" align-self="center">
      <v-card>
        <v-btn
          v-if="route.path === '/auth'"
          prepend-icon="mdi-arrow-left"
          color="primary"
          variant="text"
          to="/"
        >
          返回首页
        </v-btn>
        <v-btn
          v-else
          prepend-icon="mdi-arrow-left"
          color="primary"
          variant="text"
          @click="router.back()"
        >
          上一页
        </v-btn>
        <v-card-title align="center">
          <v-img :width="200" :src="pageImageUrl" />
          <div class="my-4 text-h5 text-primary">{{ pageTitle }}</div>
        </v-card-title>
        <v-card-text>
          <RouterView v-slot="{ Component }">
            <v-slide-x-transition leave-absolute>
              <component :is="Component" @update="update" @reset="reset" />
            </v-slide-x-transition>
          </RouterView>
        </v-card-text>
      </v-card>
    </v-col>
  </v-row>
</template>
