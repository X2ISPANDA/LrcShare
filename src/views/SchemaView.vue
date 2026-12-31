<template>
  <main class="max-w-7xl mx-auto px-4 py-8">
    <div class="bg-white rounded-2xl shadow-sm p-6 mb-4">
      <div class="text-sm text-pink-500 mb-2">Data Topology</div>
      <h1 class="text-3xl font-bold text-gray-800 mb-2">数据结构</h1>
      <p class="text-gray-500 text-sm leading-relaxed max-w-3xl">
        左侧是生产库的<b>当前结构</b>——表、字段、外键、函数，每次部署前从库里直读导出，不会与库漂移；
        右侧是<b>变更历史</b>——每份 <code class="bg-gray-100 rounded px-1.5 py-0.5 text-gray-600">sql/*.sql</code>
        脚本头部的「背景 / 为什么改 / 改了什么」由脚本注释与 git 历史自动提取。
        点任一节点看它的外键邻居、相关函数与列清单；点时间线条目在图上点亮那次改动碰过的表与函数。
      </p>

      <div class="flex flex-wrap items-center gap-2 mt-4 text-xs">
        <span class="schema-stat">{{ schemaStats.tableCount }} 张表</span>
        <span class="schema-stat">{{ schemaStats.functionCount }} 个函数</span>
        <span class="schema-stat">{{ schemaStats.historyCount }} 条变更</span>
        <span class="text-gray-400">快照 {{ generatedAtText }}</span>
        <button
          type="button"
          class="schema-toggle"
          :class="{ 'is-on': showFunctions }"
          @click="showFunctions = !showFunctions"
        >
          {{ showFunctions ? '隐藏函数节点' : '显示函数节点' }}
        </button>
        <button v-if="hasSelection" type="button" class="schema-toggle" @click="clearAll">清除选中</button>
      </div>

      <div class="flex flex-wrap items-center gap-3 mt-3 text-[11px] text-gray-400">
        <span v-for="domain in SCHEMA_DOMAINS" :key="domain.id" class="inline-flex items-center gap-1">
          <i class="legend-dot" :style="{ background: domain.color }" />{{ domain.label }}
        </span>
        <span class="inline-flex items-center gap-1">
          <i class="legend-dot" :style="{ background: FUNCTION_COLOR }" />函数
        </span>
        <span class="inline-flex items-center gap-1">
          <i class="legend-line" />外键
        </span>
        <span class="inline-flex items-center gap-1">
          <i class="legend-line legend-line--dashed" />函数引用表
        </span>
      </div>
    </div>

    <div v-if="schemaStats.tableCount === 0" class="bg-white rounded-2xl shadow-sm p-8 text-sm text-gray-500">
      没有读到结构快照。执行 <code class="bg-gray-100 rounded px-1.5 py-0.5">deploy/server/ops/gen-schema-graph.sh</code>
      重新导出后再构建。
    </div>

    <div v-else class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_352px] gap-4 items-start">
      <section class="bg-white rounded-2xl shadow-sm p-3">
        <SchemaCanvas
          :nodes="topology.nodes"
          :edges="topology.edges"
          :focus-ids="focusIds"
          :selected-id="selectedNodeId"
          :canvas-height="canvasHeight"
          @select="onSelectNode"
          @clear="clearAll"
        />
      </section>

      <aside
        class="bg-white rounded-2xl shadow-sm p-4 lg:sticky lg:top-20 lg:overflow-y-auto"
        :style="asideMaxHeight ? { maxHeight: `${asideMaxHeight}px` } : undefined"
      >
        <SchemaDetail :selected-id="selectedNodeId" @select="onSelectNode" @clear="clearAll" />
        <SchemaTimeline
          :entries="visibleEntries"
          :selected-id="selectedEntryId"
          :table-filter="tableFilter"
          :total-count="schemaStats.historyCount"
          @select="onSelectEntry"
          @focus-table="focusTable"
          @clear-filter="clearTableFilter"
        />
      </aside>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useHead } from '@unhead/vue'
import SchemaCanvas from '@/components/schema/SchemaCanvas.vue'
import SchemaDetail from '@/components/schema/SchemaDetail.vue'
import SchemaTimeline from '@/components/schema/SchemaTimeline.vue'
import {
  buildSchemaTopology,
  collectRelatedNodeIds,
  entryFocusNodeIds,
  findTable,
  FUNCTION_COLOR,
  historyEntries,
  SCHEMA_DOMAINS,
  schemaStats,
  tableNameFromNodeId,
  tableNodeId,
  type HistoryEntry,
} from '@/lib/schemaGraph'

useHead({ title: '数据结构 - LrcShare' })

// 函数默认展示：用户要先看到「有哪些函数、它们连到哪张表」，再看细节
const showFunctions = ref(true)
const selectedNodeId = ref<string | null>(null)
const selectedEntryId = ref<string | null>(null)
/** 时间线筛选：点左侧某张表只保留改过它的变更记录 */
const tableFilter = ref<string | null>(null)

const topology = computed(() => buildSchemaTopology({ includeFunctions: showFunctions.value }))

/**
 * 高亮集合：时间线条目优先（一次高亮该次改动碰过的表 + 函数），
 * 否则按选中的节点取一圈直接邻居（外键 + 函数引用）。
 */
const focusIds = computed<Set<string>>(() => {
  if (selectedEntryId.value) {
    const entry = historyEntries.find(item => item.id === selectedEntryId.value)
    return new Set(entry ? entryFocusNodeIds(entry) : [])
  }
  if (selectedNodeId.value) {
    return collectRelatedNodeIds(selectedNodeId.value, topology.value.edges)
  }
  return new Set<string>()
})

const visibleEntries = computed<HistoryEntry[]>(() => {
  const filter = tableFilter.value
  if (!filter) return historyEntries
  return historyEntries.filter(entry => entry.tables.includes(filter))
})

const hasSelection = computed(
  () => selectedNodeId.value !== null || selectedEntryId.value !== null || tableFilter.value !== null,
)

const generatedAtText = computed(() => {
  const raw = schemaStats.generatedAt
  if (!raw) return '未生成'
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return raw
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
})

const canvasHeight = ref(680)
/**
 * 右栏（详情 + 时间线）的高度上限 = 左栏 section 的实际高度（画布高 + p-3 的上下 padding 24px）。
 * 不绑定时右栏由内容撑开（上限 100vh-6rem），1080p 下能到 984px，底边必然比拓扑卡片长出一截。
 */
const asideMaxHeight = ref<number | null>(null)
function syncCanvasHeight() {
  const desktop = window.innerWidth >= 1024
  // 矮屏也要能把画布放进视口：桌面按 innerHeight 钳制（下限 420 保证还能看出结构），移动端固定 440
  canvasHeight.value = desktop ? Math.min(680, Math.max(420, window.innerHeight - 200)) : 440
  asideMaxHeight.value = desktop ? canvasHeight.value + 24 : null
}
onMounted(() => {
  syncCanvasHeight()
  window.addEventListener('resize', syncCanvasHeight)
})
onUnmounted(() => {
  window.removeEventListener('resize', syncCanvasHeight)
})

function onSelectNode(id: string) {
  const isTable = id.startsWith('table:')
  const isFunction = id.startsWith('fn:')
  if (!isTable && !isFunction) return
  selectedEntryId.value = null
  selectedNodeId.value = id
  // 表节点同时当时间线筛选条件；函数节点不筛（同一张表会被多个函数用到，筛了反而误导）
  tableFilter.value = isTable ? tableNameFromNodeId(id) : null
}

function onSelectEntry(entry: HistoryEntry) {
  selectedNodeId.value = null
  tableFilter.value = null
  selectedEntryId.value = selectedEntryId.value === entry.id ? null : entry.id
}

function focusTable(name: string) {
  const table = findTable(name)
  if (!table) return
  selectedEntryId.value = null
  tableFilter.value = name
  selectedNodeId.value = tableNodeId(table.schema, table.name)
}

function clearTableFilter() {
  tableFilter.value = null
  selectedNodeId.value = null
}

function clearAll() {
  selectedNodeId.value = null
  selectedEntryId.value = null
  tableFilter.value = null
}
</script>

<style scoped>
.schema-stat {
  border-radius: 999px;
  background: #f5f3ff;
  color: #7c3aed;
  padding: 2px 9px;
  font-weight: 600;
}

.schema-toggle {
  border-radius: 999px;
  border: 1px solid #e5e7eb;
  background: #fff;
  color: #4b5563;
  padding: 2px 10px;
  cursor: pointer;
  transition: all 0.15s;
}

.schema-toggle:hover {
  border-color: #f9a8d4;
  color: #ec4899;
}

.schema-toggle.is-on {
  border-color: #f9a8d4;
  background: #fdf2f8;
  color: #ec4899;
}

.legend-dot {
  width: 8px;
  height: 8px;
  border-radius: 3px;
  display: inline-block;
}

.legend-line {
  width: 14px;
  height: 0;
  border-top: 2px solid #f9a8d4;
  display: inline-block;
}

.legend-line--dashed {
  border-top-style: dashed;
  border-top-color: #d8b4fe;
}
</style>
