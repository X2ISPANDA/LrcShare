<template>
  <div class="schema-canvas" :style="{ height: `${canvasHeight}px` }">
    <!-- SSR / SSG 阶段不渲染画布：VueFlow 依赖 ResizeObserver 与真实 DOM 测量，
         服务端渲染只会产出空壳并可能水合不一致。挂载后再渲染，SSR 输出保持稳定。 -->
    <div v-if="!hydrated" class="schema-canvas__loading">正在渲染拓扑…</div>
    <VueFlow
      v-else
      :nodes="flowNodes"
      :edges="flowEdges"
      :nodes-draggable="false"
      :nodes-connectable="false"
      :elements-selectable="true"
      :zoom-on-double-click="false"
      :min-zoom="0.2"
      :max-zoom="2"
      :default-viewport="{ x: 24, y: 64, zoom: 0.6 }"
      @node-click="onNodeClick"
      @pane-click="emit('clear')"
      @nodes-initialized="onNodesInitialized"
    >
      <template #node-domain="{ data }">
        <div class="domain-label">
          <span class="domain-label__title">{{ data.label }}</span>
          <span class="domain-label__hint">{{ data.hint }}</span>
        </div>
      </template>

      <template #node-table="{ data }">
        <div class="schema-node schema-node--table">
          <span class="schema-node__title" :title="data.label">{{ data.label }}</span>
          <span class="schema-node__meta">
            <span class="schema-node__schema">{{ data.schema }}</span>
            {{ data.columns }} 列 · FK {{ data.references }}↗ {{ data.referencedBy }}↘
          </span>
        </div>
      </template>

      <template #node-function="{ data }">
        <div class="schema-node schema-node--function">
          <span class="schema-node__title" :title="data.signature">{{ data.label }}</span>
          <span class="schema-node__meta">{{ data.kind }} · 关乎 {{ data.tables }} 表</span>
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

/** 只有「表 / 函数」节点可点，域标签是纯视觉分区 */
function isInteractive(node: GraphNode): boolean {
  return node.type === 'table' || node.type === 'function'
}

function nodeClass(id: string): string {
  const classes: string[] = []
  if (props.selectedId === id) classes.push('is-active')
  if (props.focusIds.size > 0 && !props.focusIds.has(id)) classes.push('is-dim')
  return classes.join(' ')
}

const flowNodes = computed(() =>
  props.nodes.map(node => ({
    ...node,
    class: isInteractive(node) ? nodeClass(node.id) : '',
  })),
)

const flowEdges = computed(() =>
  props.edges.map(edge => {
    const classes: string[] = []
    if (edge.id.startsWith('fn-edge:')) classes.push('is-fn-edge')
    if (props.focusIds.size > 0) {
      const focused = props.focusIds.has(edge.source) && props.focusIds.has(edge.target)
      if (!focused) classes.push('is-dim')
    }
    return { ...edge, class: classes.join(' ') }
  }),
)

function onNodeClick(payload: { node: { id: string, type?: string } }) {
  const node = payload?.node
  if (!node) return
  if (node.type !== 'table' && node.type !== 'function') return
  emit('select', node.id, node.type)
}

/**
 * 首帧节点尺寸测量完成后才 fitView：容器尺寸为 0 时 fitView 会算出 NaN 视图。
 * 延后一帧等 VueFlow 写完节点宽高。
 */
function onNodesInitialized() {
  requestAnimationFrame(() => fitView({ padding: 0.08 }))
}
</script>

<style scoped>
.schema-canvas {
  position: relative;
  width: 100%;
  border-radius: 12px;
  overflow: hidden;
  background: #fbfbfd;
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
  width: 152px;
  height: 46px;
  padding: 0 9px;
  border-radius: 9px;
  border: 1px solid #e5e7eb;
  background: #fff;
  box-shadow: 0 1px 2px rgb(15 23 42 / 0.04);
  text-align: left;
  transition: all 0.15s;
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

.schema-node__schema {
  color: #c084fc;
  font-weight: 600;
}

.schema-node--table {
  border-color: #dbeafe;
  background: linear-gradient(180deg, #ffffff 0%, #f5f9ff 100%);
}

.schema-node--function {
  border-color: #f5e0ef;
  background: linear-gradient(180deg, #ffffff 0%, #fdf6fb 100%);
}

.domain-label {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 152px;
  text-align: left;
  pointer-events: none;
}

.domain-label__title {
  font-size: 12px;
  font-weight: 700;
  color: #374151;
  letter-spacing: 0.5px;
}

.domain-label__hint {
  font-size: 9.5px;
  color: #b0b7c3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ===== 选中 / 淡化（作用在 VueFlow 生成的包裹层上） ===== */
.schema-canvas :deep(.vue-flow__node) {
  transition: opacity 0.2s;
}

.schema-canvas :deep(.vue-flow__node.is-dim) {
  opacity: 0.18;
}

.schema-canvas :deep(.vue-flow__node.is-active .schema-node) {
  border-color: #ec4899;
  box-shadow: 0 0 0 2px rgb(236 72 153 / 0.25);
}

.schema-canvas :deep(.vue-flow__edge-path) {
  stroke: #cbd5e1;
  stroke-width: 1.2;
}

.schema-canvas :deep(.vue-flow__edge.is-fn-edge .vue-flow__edge-path) {
  stroke: #e9d5f5;
  stroke-width: 1;
  opacity: 0.5;
}

.schema-canvas :deep(.vue-flow__edge.is-dim) {
  opacity: 0.08;
}

.schema-canvas :deep(.vue-flow__edge:not(.is-dim) .vue-flow__edge-path) {
  stroke: #f472b6;
  stroke-width: 1.6;
}
</style>
