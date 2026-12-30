<template>
  <div class="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 backdrop-blur-sm transition-colors hover:border-white/20">
    <div class="flex items-center justify-between gap-3">
      <div class="min-w-0">
        <div class="text-[11px] tracking-wide text-slate-400">{{ label }}</div>
        <div class="mt-1.5 flex items-baseline gap-1">
          <span class="font-mono text-2xl leading-none" :class="valueClass">{{ display }}</span>
          <span v-if="unit && display !== '—'" class="text-[11px] text-slate-500">{{ unit }}</span>
        </div>
        <div v-if="sub" class="mt-1.5 text-[11px] text-slate-500">{{ sub }}</div>
      </div>

      <!-- 有百分比时右侧给一圈细环（纯装饰性进度，不做假曲线） -->
      <svg v-if="pct != null" class="h-12 w-12 shrink-0 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="3" />
        <circle
          cx="18" cy="18" r="15" fill="none"
          :stroke="ringColor"
          stroke-width="3"
          stroke-linecap="round"
          :stroke-dasharray="`${clampedPct} ${100 - clampedPct}`"
          class="transition-all duration-700"
        />
      </svg>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Tone } from './types'

const props = withDefaults(defineProps<{
  label: string
  value: string | number | null
  unit?: string
  /** 0-100，给了就画右侧细环 */
  pct?: number | null
  tone?: Tone
  sub?: string
}>(), {
  value: null,
  unit: '',
  pct: null,
  tone: 'muted',
  sub: '',
})

const display = computed(() => {
  const v = props.value
  if (v == null || v === '') return '—'
  return String(v)
})

const valueClass = computed(() => ({
  ok: 'text-emerald-300',
  warn: 'text-amber-300',
  bad: 'text-rose-400',
  muted: 'text-slate-200',
}[props.tone]))

const ringColor = computed(() => ({
  ok: '#6ee7b7',
  warn: '#fcd34d',
  bad: '#fb7185',
  muted: '#64748b',
}[props.tone]))

const clampedPct = computed(() => Math.min(99.5, Math.max(0, props.pct ?? 0)))
</script>
