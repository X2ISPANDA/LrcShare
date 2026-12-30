<template>
  <div class="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
    <div class="flex min-w-0 items-center gap-2">
      <span class="relative flex h-2 w-2 shrink-0">
        <span v-if="ok" class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400/60"></span>
        <span class="relative inline-flex h-2 w-2 rounded-full" :class="ok ? 'bg-emerald-400' : 'bg-rose-500'"></span>
      </span>
      <span class="truncate text-xs text-slate-300">{{ label }}</span>
    </div>
    <span class="shrink-0 font-mono text-[11px]" :class="ok ? 'text-slate-400' : 'text-rose-400'">{{ text }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ label: string; ok: boolean; ms?: number | null }>()

const text = computed(() => {
  if (!props.ok) return '异常'
  return props.ms != null ? `${props.ms} ms` : '正常'
})
</script>
