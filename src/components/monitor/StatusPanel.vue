<template>
  <section class="relative overflow-hidden rounded-2xl bg-[#0b1220] p-5 text-slate-200 ring-1 ring-white/10 shadow-[0_18px_60px_-30px_rgba(2,6,23,0.9)]">
    <!-- 背景：细网格 + 角落辉光（纯装饰，不承载信息） -->
    <div
      class="pointer-events-none absolute inset-0 opacity-[0.35]"
      style="background-image: linear-gradient(to right, rgba(148,163,184,0.10) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.10) 1px, transparent 1px); background-size: 28px 28px;"
    ></div>
    <div class="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-emerald-500/10 blur-3xl"></div>
    <div class="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-sky-500/10 blur-3xl"></div>

    <div class="relative">
      <!-- 头部：整体状态 + 版本 + 更新时间 + 刷新 -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2">
          <span class="relative flex h-2.5 w-2.5">
            <span class="absolute inline-flex h-full w-full animate-ping rounded-full" :class="overallOk ? 'bg-emerald-400/60' : 'bg-rose-500/60'"></span>
            <span class="relative inline-flex h-2.5 w-2.5 rounded-full" :class="overallOk ? 'bg-emerald-400' : 'bg-rose-500'"></span>
          </span>
          <h2 class="text-sm font-semibold tracking-wide text-slate-100">系统状态</h2>
          <span v-if="data?.version?.label" class="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-400">{{ data.version.label }}</span>
          <span v-if="source === 'cached'" class="rounded-full bg-amber-400/10 px-2 py-0.5 text-[10px] text-amber-300">巡检快照 · {{ updatedText }}</span>
        </div>
        <div class="flex items-center gap-3 text-[11px] text-slate-500">
          <span v-if="source === 'live' && updatedText">更新于 <span class="font-mono text-slate-400">{{ updatedText }}</span></span>
          <button
            class="rounded-md border border-white/10 px-2.5 py-1 text-slate-300 transition-colors hover:border-emerald-400/40 hover:text-emerald-300 disabled:opacity-40"
            :disabled="loading"
            @click="emit('refresh')"
          >{{ loading ? '刷新中…' : '刷新' }}</button>
        </div>
      </div>

      <div v-if="error" class="mt-4 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3 text-xs text-slate-400">
        状态暂时不可用，稍后自动恢复。
      </div>

      <template v-else-if="data">
        <!-- 服务可用性 -->
        <div class="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
          <ServicePill v-for="s in data.services" :key="s.key" :label="s.label" :ok="s.ok" :ms="s.ms" />
        </div>

        <!-- 主机指标 -->
        <div class="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          <MetricTile
            label="磁盘占用"
            :value="data.host?.disk_used_pct ?? null"
            unit="%"
            :pct="data.host?.disk_used_pct ?? null"
            :tone="toneOf(data.host?.disk_used_pct, 85, 95)"
          />
          <MetricTile
            label="内存占用"
            :value="data.host?.mem_used_pct ?? null"
            unit="%"
            :pct="data.host?.mem_used_pct ?? null"
            :tone="toneOf(data.host?.mem_used_pct, 90, 97)"
          />
          <MetricTile label="1 分钟负载" :value="data.host?.load1 ?? null" :tone="'ok'" sub="最近一分钟平均" />
          <MetricTile label="已运行" :value="uptimeText" tone="muted" sub="服务连续在线" />
        </div>

        <!-- 备份 / 证书 / 数据服务 -->
        <div class="mt-3 grid grid-cols-1 gap-2 md:grid-cols-3">
          <MetricTile
            v-if="data.backup"
            label="最近备份"
            :value="backupText"
            :tone="data.backup.ok ? 'ok' : 'bad'"
            :sub="data.backup.ok ? '定时任务正常' : '备份可能中断'"
          />
          <MetricTile
            v-if="data.cert_days_left != null"
            label="证书剩余"
            :value="data.cert_days_left"
            unit="天"
            :tone="data.cert_days_left < 14 ? 'bad' : data.cert_days_left < 30 ? 'warn' : 'ok'"
          />
          <div v-if="data.containers?.length" class="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
            <div class="text-[11px] tracking-wide text-slate-400">数据服务</div>
            <div class="mt-1.5 flex flex-wrap gap-1.5">
              <span
                v-for="c in data.containers"
                :key="c.name"
                class="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 font-mono text-[10px]"
                :class="c.ok ? 'text-slate-300' : 'text-rose-400'"
              >
                <span class="h-1.5 w-1.5 rounded-full" :class="c.ok ? 'bg-emerald-400' : 'bg-rose-500'"></span>
                {{ c.name }}
              </span>
            </div>
          </div>
        </div>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { StatusData, Tone } from './types'
import MetricTile from './MetricTile.vue'
import ServicePill from './ServicePill.vue'

const props = withDefaults(defineProps<{
  data: StatusData | null
  loading?: boolean
  error?: boolean
  /** live = 函数实时探测；cached = 函数不可用时的巡检快照 */
  source?: 'live' | 'cached'
}>(), {
  loading: false,
  error: false,
  source: 'live',
})

const emit = defineEmits<{ (e: 'refresh'): void }>()

const overallOk = computed(() => {
  const services = props.data?.services || []
  if (!services.length) return true
  return services.every(s => s.ok)
})

const updatedText = computed(() => {
  const t = props.data?.checked_at
  if (!t) return ''
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return ''
  if (props.source === 'cached') {
    const minutes = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000))
    return minutes < 1 ? '刚刚' : `${minutes} 分钟前`
  }
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
})

const uptimeText = computed(() => {
  const s = props.data?.host?.uptime_seconds
  if (s == null) return '—'
  const days = Math.floor(s / 86400)
  const hours = Math.floor((s % 86400) / 3600)
  return days > 0 ? `${days}d ${hours}h` : `${hours}h`
})

const backupText = computed(() => {
  const b = props.data?.backup
  if (!b) return '—'
  if (!b.ok) return '异常'
  return b.hours_ago != null ? `${b.hours_ago} 小时前` : '正常'
})

/** 阈值只影响配色：< warn 正常 / warn~bad 警告 / >= bad 异常 */
function toneOf(value: number | null | undefined, warn: number, bad: number): Tone {
  if (value == null) return 'muted'
  if (value >= bad) return 'bad'
  if (value >= warn) return 'warn'
  return 'ok'
}
</script>
