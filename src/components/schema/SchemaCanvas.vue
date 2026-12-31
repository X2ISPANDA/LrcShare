<template>
  <div class="schema-canvas" :style="{ height: `${canvasHeight}px` }">
    <!-- SSR / SSG 阶段不渲染画布：VueFlow 依赖 ResizeObserver 与真实 DOM 测量，
         服务端渲染只会产出空壳并可能水合不一致。挂载后再渲染，SSR 输出保持稳定。 -->
    <div v-if="!hydrated" class="schema-canvas__loading">正在渲染拓扑…</div>
    <VueFlow
      v-else
      :nodes="flowNodes"
      :edges="flowEdges"
      :nodes-connectable="false"
      :elements-selectable="true"
      :zoom-on-double-click="false"
      :min-zoom="0.15"
      :max-zoom="2"
      :default-viewport="{ x: 24, y: 64, zoom: 0.6 }"
      @node-click="onNodeClick"
      @pane-click="emit('clear')"
      @nodes-initialized="onNodesInitialized"
    >
      <template #node-table="{ data }">
        <div
          class="schema-node schema-node--table"
          :class="{ 'schema-node--two-line': data.twoLine }"
          :style="{ width: `${data.width}px`, height: `${data.height}px`, borderLeftColor: data.color }"
        >
          <span class="schema-node__title" :title="data.label">{{ data.label }}</span>
          <span class="schema-node__meta">
            <span class="schema-node__badge" :style="{ color: data.color }">{{ data.domainLabel }}</span>
            {{ data.columns }} 列 · FK {{ data.references }}↗ {{ data.referencedBy }}↘
          </span>
        </div>
      </template>

      <template #node-function="{ data }">
        <div
          class="schema-node schema-node--function"
          :class="{ 'schema-node--two-line': data.twoLine }"
          :style="{ width: `${data.width}px`, height: `${data.height}px` }"
          :title="data.description"
        >
          <span class="schema-node__title">{{ data.label }}</span>
          <span class="schema-node__meta">{{ data.role }} · {{ data.tables }} 表</span>
        </div>
      </template>
    </VueFlow>

    <div v-if="hydrated" class="schema-canvas__tools">
      <button type="button" title="放大" @click="zoomIn()">+</button>
      <button type="button" title="缩小" @click="zoomOut()">−</button>
      <button type="button" title="适应画布" @click="fitView({ padding: 0.08 })">⤢</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { VueFlow, useVueFlow } from '@vue-flow/core'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import { useHydrated } from '@/composables/useHydrated'
import type { GraphEdge, GraphNode } from '@/lib/schemaGraph'

const props = defineProps<{
  nodes: GraphNode[]
  edges: GraphEdge[]
  /** 需要高亮的节点 id；为空集表示不做高亮（全部正常显示） */
  focusIds: Set<string>
  selectedId: string | null
  canvasHeight: number
}>()

const emit = defineEmits<{
  (e: 'select', id: string, type: string): void
  (e: 'clear'): void
}>()

const hydrated = useHydrated()
const { fitView, zoomIn, zoomOut } = useVueFlow()

function nodeClass(id: string): string {
  const classes: string[] = []
  if (props.selectedId === id) classes.push('is-active')
  if (props.focusIds.size > 0 && !props.focusIds.has(id)) classes.push('is-dim')
  return classes.join(' ')
}

const flowNodes = computed(() =>
  props.nodes.map(node => {
    const classes = [nodeClass(node.id)]
    // 函数节点默认弱化：不选中任何东西时，让表的骨架先浮出来
    if (node.type === 'function' && props.focusIds.size === 0) classes.push('is-quiet')
    return { ...node, class: classes.filter(Boolean).join(' ') }
  }),
)

const flowEdges = computed(() =>
  props.edges.map(edge => {
    const classes: string[] = []
    if (edge.id.startsWith('fn-edge')) classes.push('is-fn-edge')
    if (props.focusIds.size > 0) {
      const focused = props.focusIds.has(edge.source) && props.focusIds.has(edge.target)
      if (!focused) classes.push('is-dim')
    }
    return { ...edge, class: classes.join(' ') }
  }),
)

function onNodeClick(payload: { node: { id: string } }) {
  const node = payload?.node
  if (!node) return
  emit('select', node.id, node.id.startsWith('fn:') ? 'function' : 'table')
}

/**
 * 首帧节点尺寸测量完成后才 fitView：容器尺寸为 0 时 fitView 会算出 NaN 视图。
 * 延后一帧等 VueFlow 写完节点宽高。
 *
 * minZoom 0.72：90 个节点（35 表 + 55 函数）铺开约 1700×1780，硬 fit 会把缩放压到 0.35，
 * 字全糊掉。这里宁可让图超出一屏（可拖动平移），也保证一进来就能读。
 * 要看全貌点右下角「适应画布」（那个按钮不带 minZoom）。
 */
function onNodesInitialized() {
  requestAnimationFrame(() => fitView({ padding: 0.08, minZoom: 0.72 }))
}
</script>

<style scoped>
.schema-canvas {
  position: relative;
  width: 100%;
  border-radius: 12px;
  overflow: hidden;
  background: radial-gradient(circle at 30% 20%, #fdfbff 0%, #fbfbfd 60%);
}

.schema-canvas__loading {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: #9ca3af;
  font-size: 13px;
}

.schema-canvas__tools {
  position: absolute;
  right: 12px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  z-index: 5;
}

.schema-canvas__tools button {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid #e5e7eb;
  background: #fff;
  color: #4b5563;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  transition: all 0.15s;
}

.schema-canvas__tools button:hover {
  border-color: #f9a8d4;
  color: #ec4899;
}

/* ===== 节点 ===== */
.schema-node {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 3px;
  height: 46px;
  padding: 0 9px;
  border-radius: 9px;
  border: 1px solid #e5e7eb;
  border-left-width: 4px;
  background: #fff;
  box-shadow: 0 1px 3px rgb(15 23 42 / 0.05);
  text-align: left;
  transition: box-shadow 0.15s, transform 0.15s;
}

.schema-node:hover {
  box-shadow: 0 4px 14px rgb(15 23 42 / 0.1);
}

.schema-node__title {
  font-size: 11.5px;
  font-weight: 600;
  color: #1f2937;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.schema-node__meta {
  font-size: 9.5px;
  color: #9ca3af;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.schema-node__badge {
  font-weight: 700;
}

.schema-node--function {
  gap: 2px;
  min-height: 38px;
  padding: 0 8px;
  border-left-color: #d8b4fe;
  background: linear-gradient(180deg, #ffffff 0%, #fdf8ff 100%);
}

.schema-node--function .schema-node__title {
  font-size: 10.5px;
}

.schema-node--function .schema-node__meta {
  font-size: 9px;
}

/* 超长函数名：允许折两行，不再从中间截断 */
.schema-node--two-line {
  justify-content: center;
}

.schema-node--two-line .schema-node__title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  white-space: normal;
  line-height: 1.25;
  word-break: break-all;
}

/* ===== 选中 / 淡化 ===== */
.schema-canvas :deep(.vue-flow__node) {
  transition: opacity 0.2s;
}

.schema-canvas :deep(.vue-flow__node.is-dim) {
  opacity: 0.12;
}

.schema-canvas :deep(.vue-flow__node.is-quiet) {
  opacity: 0.62;
}

.schema-canvas :deep(.vue-flow__node.is-active .schema-node) {
  border-color: #ec4899;
  box-shadow: 0 0 0 2px rgb(236 72 153 / 0.28), 0 6px 18px rgb(236 72 153 / 0.16);
}

.schema-canvas :deep(.vue-flow__edge-path) {
  stroke: #f9a8d4;
  stroke-width: 1.3;
}

.schema-canvas :deep(.vue-flow__edge.is-fn-edge .vue-flow__edge-path) {
  stroke: #d8b4fe;
  stroke-dasharray: 4 3;
  stroke-width: 1;
}

.schema-canvas :deep(.vue-flow__edge.is-dim) {
  opacity: 0.07;
}

.schema-canvas :deep(.vue-flow__edge.is-fn-edge:not(.is-dim)) {
  opacity: 0.55;
}
</style>
