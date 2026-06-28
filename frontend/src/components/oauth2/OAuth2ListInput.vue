<script lang="ts" setup>
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    modelValue?: string
    label: string
    items?: string[]
    disabled?: boolean
    density?: 'default' | 'comfortable' | 'compact'
    rows?: number
    joiner?: 'space' | 'newline'
    separators?: RegExp
    rules?: ((value: string[]) => boolean | string)[]
  }>(),
  {
    modelValue: '',
    items: () => [],
    disabled: false,
    density: 'default',
    rows: 1,
    joiner: 'space',
    separators: () => /[\s,]+/,
    rules: () => []
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const items = computed<string[]>({
  get() {
    try {
      const parsed = JSON.parse(props.modelValue)
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean)
    } catch (e) {
      // 使用空格、换行或逗号分隔的旧格式。
    }

    return props.modelValue
      .split(props.separators)
      .map((item) => item.trim())
      .filter(Boolean)
  },
  set(value) {
    const nextValue = Array.from(new Set(value.map((item) => item.trim()).filter(Boolean))).join(
      props.joiner === 'newline' ? '\n' : ' '
    )

    emit('update:modelValue', nextValue)
  }
})
</script>

<template>
  <v-combobox
    v-model="items"
    :items="props.items"
    :label="label"
    :disabled="disabled"
    :density="density"
    :rows="rows"
    :rules="props.rules"
    chips
    closable-chips
    clearable
    multiple
    hide-selected
    auto-select-first
    variant="outlined"
  ></v-combobox>
</template>
