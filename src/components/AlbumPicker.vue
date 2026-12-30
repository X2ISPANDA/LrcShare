<template>
  <div class="relative">
    <input
      :value="modelValue"
      type="text"
      class="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500"
      :placeholder="placeholder"
      @input="onInput"
      @focus="onFocus"
      @blur="onBlur"
    />
    <div
      v-if="openList && options.length"
      class="absolute z-20 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-y-auto"
    >
      <div
        v-for="a in options"
        :key="a.id"
        class="px-4 py-2 hover:bg-pink-50 cursor-pointer border-b border-gray-100"
        @mousedown.prevent="choose(a)"
      >
        <div class="text-sm font-medium text-gray-800">{{ a.name }}</div>
        <div v-if="a.year" class="text-xs text-gray-500">{{ a.year }}</div>
      </div>
    </div>
    <div v-if="linkedId" class="text-xs text-green-600 mt-1">已关联数据库专辑（审核时沿用该专辑信息）</div>
  </div>
</template>

<script setup lang="ts">
/**
 * 专辑选择（投稿页与「修改已发布内容」弹框唯一实现）：
 * 聚焦即列出候选（未输入时列前 10 张），输入后按名称模糊过滤；点选交给父组件填 ID/年份/封面/简介。
 * 选不中（库里没有）就继续手输新名字，提交时 album_id 为空由服务端新建专辑。
 */
import { computed, ref } from 'vue'
import type { AlbumWithArtists } from '@/lib/types'

const props = withDefaults(defineProps<{
  modelValue: string
  albums: AlbumWithArtists[]
  /** 已关联的专辑 id：非空时显示「已关联」提示 */
  linkedId?: string | null
  placeholder?: string
}>(), {
  linkedId: null,
  placeholder: '搜索已有专辑，或直接输入新专辑名',
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  /** 输入变化（含手输新专辑名）：父组件据此决定是否清掉已关联的专辑 id */
  (e: 'input', value: string): void
  /** 选中库内已有专辑 */
  (e: 'select', album: AlbumWithArtists): void
}>()

const openList = ref(false)
const query = ref('')

const options = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = q ? props.albums.filter(a => a.name.toLowerCase().includes(q)) : props.albums
  return list.slice(0, 10)
})

function onInput(event: Event) {
  const value = (event.target as HTMLInputElement).value
  query.value = value
  emit('update:modelValue', value)
  emit('input', value)
  openList.value = true
}

/** 聚焦时按当前值过滤（已有关联专辑时先看到自己那张，清空输入即列前 10 张） */
function onFocus() {
  query.value = props.modelValue || ''
  openList.value = true
}

function onBlur() {
  openList.value = false
}

function choose(album: AlbumWithArtists) {
  emit('update:modelValue', album.name)
  emit('select', album)
  openList.value = false
}
</script>
