<template>
  <section class="mb-8">
    <StatusPanel :data="data" :loading="loading" :error="error" :source="source" @refresh="load" />
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import StatusPanel from '@/components/monitor/StatusPanel.vue'
import type { StatusData } from '@/components/monitor/types'

const data = ref<StatusData | null>(null)
const loading = ref(false)
const error = ref(false)
/** live = 函数实时探测；cached = 函数不可用时的巡检快照（/status.json） */
const source = ref<'live' | 'cached'>('live')

/** 读取并校验状态数据：/api/status 外层是 { success, data }，静态快照是裸对象 */
async function fetchStatus(url: string): Promise<StatusData> {
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  const payload = await res.json().catch(() => null)
  if (!res.ok) throw new Error('http')
  const body = payload?.success && payload.data ? payload.data : payload
  if (!body || !Array.isArray(body.services)) throw new Error('shape')
  return body as StatusData
}

async function load() {
  loading.value = true
  error.value = false
  // 先走函数实时探测；函数挂了退到巡检快照（5 分钟粒度），并在标题旁标注「巡检快照」
  try {
    data.value = await fetchStatus('/api/status')
    source.value = 'live'
  } catch {
    try {
      data.value = await fetchStatus('/status.json')
      source.value = 'cached'
    } catch {
      // 两条都失败：首次显示不可用；已有数据时保留上一次结果（刷新失败不清空）
      if (!data.value) error.value = true
    }
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>
