<template>
  <div v-if="detail" class="schema-detail">
    <div class="schema-detail__head">
      <div class="min-w-0">
        <div class="schema-detail__kind">{{ detail.kindLabel }}</div>
        <h2 class="schema-detail__title" :title="detail.title">{{ detail.title }}</h2>
      </div>
      <button type="button" class="schema-detail__close" title="取消选中" @click="emit('clear')">✕</button>
    </div>

    <p v-if="detail.description" class="schema-detail__desc">{{ detail.description }}</p>

    <div class="schema-detail__stats">
      <span v-for="stat in detail.stats" :key="stat" class="schema-detail__stat">{{ stat }}</span>
    </div>

    <div v-for="group in detail.groups" :key="group.label" class="schema-detail__group">
      <div class="schema-detail__group-label">{{ group.label }}</div>
      <div class="schema-detail__chips">
        <button
          v-for="chip in group.items"
          :key="chip.id"
          type="button"
          class="schema-chip"
          :class="`schema-chip--${chip.tone}`"
          :title="chip.hint"
          @click="emit('select', chip.id)"
        >
          {{ chip.label }}
        </button>
        <span v-if="group.items.length === 0" class="schema-detail__none">{{ group.empty }}</span>
      </div>
    </div>

    <div v-if="detail.columns.length > 0" class="schema-detail__group">
      <button type="button" class="schema-detail__toggle" @click="showColumns = !showColumns">
        {{ showColumns ? '收起' : '展开' }}列清单（{{ detail.columns.length }}）
      </button>
      <ul v-if="showColumns" class="schema-detail__columns">
        <li v-for="column in detail.columns" :key="column.name">
          <span class="schema-detail__col-name">{{ column.name }}</span>
          <span class="schema-detail__col-type">{{ column.type }}{{ column.notnull ? ' NOT NULL' : '' }}</span>
        </li>
      </ul>
    </div>

    <div v-if="detail.history.length > 0" class="schema-detail__group">
      <div class="schema-detail__group-label">相关变更（{{ detail.history.length }}）</div>
      <ul class="schema-detail__history">
        <li v-for="entry in detail.history.slice(0, 6)" :key="entry.id">
          <span class="schema-detail__history-id">#{{ entry.id }}</span>
          <span>{{ entry.title }}</span>
        </li>
      </ul>
    </div>
    <p v-else class="schema-detail__none">这个对象还没有出现在任何变更记录里。</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  describeFunction,
  findFunction,
  findFunctionNodeId,
  findTable,
  functionsOfTable,
  functionRole,
  historyOfFunction,
  historyOfTable,
  tableDomain,
  tableNameFromNodeId,
  tableNodeId,
  type HistoryEntry,
} from '@/lib/schemaGraph'

const props = defineProps<{ selectedId: string | null }>()
const emit = defineEmits<{
  (e: 'select', id: string): void
  (e: 'clear'): void
}>()

const showColumns = ref(false)
watch(() => props.selectedId, () => {
  showColumns.value = false
})

interface Chip {
  id: string
  label: string
  tone: 'table' | 'function'
  hint: string
}

interface Detail {
  kindLabel: string
  title: string
  description: string
  stats: string[]
  groups: { label: string, items: Chip[], empty: string }[]
  columns: { name: string, type: string, notnull: boolean }[]
  history: HistoryEntry[]
}

const detail = computed<Detail | null>(() => {
  const id = props.selectedId
  if (!id) return null

  if (id.startsWith('table:')) {
    const name = tableNameFromNodeId(id)
    const table = findTable(name)
    if (!table) return null
    const domain = tableDomain(name)
    const relatedFunctions = functionsOfTable(name)
    const chip = (ref: { table: string }): Chip => {
      const target = findTable(ref.table)
      return {
        id: target ? tableNodeId(target.schema, target.name) : '',
        label: ref.table,
        tone: 'table',
        hint: `跳到 ${ref.table}`,
      }
    }
    return {
      kindLabel: `表 · ${domain?.label ?? table.schema}`,
      title: table.name,
      description: domain ? domain.hint : '',
      stats: [
        `${table.columns.length} 列`,
        `${table.references.length} 条外键`,
        `被 ${table.referencedBy.length} 张表引用`,
        `${relatedFunctions.length} 个函数操作它`,
      ],
      groups: [
        { label: '主键', items: [], empty: table.primaryKey ?? '未声明' },
        { label: '外键（→ 被引用方）', items: table.references.map(chip).filter(item => item.id), empty: '没有外键' },
        { label: '被引用（← 引用方）', items: table.referencedBy.map(chip).filter(item => item.id), empty: '没有表引用它' },
        {
          label: '相关函数',
          items: relatedFunctions
            .map((fn): Chip | null => {
              const nodeId = findFunctionNodeId(fn.name)
              return nodeId
                ? { id: nodeId, label: fn.name, tone: 'function', hint: describeFunction(fn) }
                : null
            })
            .filter((item): item is Chip => item !== null),
          empty: '没有函数直接操作它',
        },
      ],
      columns: table.columns.map(column => ({ name: column.name, type: column.type, notnull: column.notnull })),
      history: historyOfTable(name),
    }
  }

  const fn = findFunction(id)
  if (!fn) return null
  return {
    kindLabel: `函数 · ${functionRole(fn)}`,
    title: fn.name,
    description: describeFunction(fn),
    stats: [`${fn.tables.length} 张表`, fn.returns === 'trigger' ? '触发器' : `返回 ${fn.returns.split('(')[0]}`],
    groups: [
      {
        label: '签名',
        items: [],
        empty: `${fn.name}(${fn.args || '无参数'})`,
      },
      {
        label: '操作的表',
        items: fn.tables
          .map((name): Chip | null => {
            const table = findTable(name)
            return table
              ? { id: tableNodeId(table.schema, table.name), label: name, tone: 'table', hint: `跳到 ${name}` }
              : null
          })
          .filter((item): item is Chip => item !== null),
        empty: '没有直接读写业务表',
      },
      {
        label: '被引用于',
        items: [],
        empty: fn.returns === 'trigger' ? '由表上的触发器自动调用' : '由后台接口或前端直接调用',
      },
    ],
    columns: [],
    history: historyOfFunction(fn.name),
  }
})
</script>

<style scoped>
.schema-detail {
  border: 1px solid #f1e6f7;
  border-radius: 12px;
  background: linear-gradient(180deg, #fdfaff 0%, #ffffff 60%);
  padding: 12px;
  margin-bottom: 12px;
}

.schema-detail__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.schema-detail__kind {
  font-size: 10px;
  font-weight: 700;
  color: #a855f7;
  letter-spacing: 0.4px;
}

.schema-detail__title {
  font-size: 14px;
  font-weight: 700;
  color: #1f2937;
  word-break: break-all;
  margin-top: 1px;
}

.schema-detail__close {
  flex: none;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  border: 1px solid #eef0f4;
  background: #fff;
  color: #9ca3af;
  font-size: 11px;
  cursor: pointer;
}

.schema-detail__close:hover {
  color: #ec4899;
  border-color: #fbcfe8;
}

.schema-detail__desc {
  margin-top: 6px;
  font-size: 11.5px;
  line-height: 1.7;
  color: #6b7280;
}

.schema-detail__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 8px;
}

.schema-detail__stat {
  font-size: 10px;
  color: #7c3aed;
  background: #f5f3ff;
  border-radius: 999px;
  padding: 1px 8px;
}

.schema-detail__group {
  margin-top: 10px;
}

.schema-detail__group-label {
  font-size: 10px;
  font-weight: 700;
  color: #9ca3af;
  margin-bottom: 4px;
}

.schema-detail__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.schema-chip {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  line-height: 1.7;
  border-radius: 5px;
  padding: 0 6px;
  border: 1px solid transparent;
  cursor: pointer;
}

.schema-chip--table {
  color: #2563eb;
  background: #eff6ff;
  border-color: #dbeafe;
}

.schema-chip--table:hover {
  background: #dbeafe;
}

.schema-chip--function {
  color: #a855f7;
  background: #faf5ff;
  border-color: #f3e8ff;
}

.schema-chip--function:hover {
  background: #f3e8ff;
}

.schema-detail__none {
  font-size: 11px;
  color: #b0b7c3;
  line-height: 1.7;
  word-break: break-all;
}

.schema-detail__toggle {
  font-size: 11px;
  color: #ec4899;
  background: #fdf2f8;
  border: 1px solid #fbcfe8;
  border-radius: 6px;
  padding: 2px 8px;
  cursor: pointer;
}

.schema-detail__columns {
  margin-top: 6px;
  max-height: 220px;
  overflow-y: auto;
  border-top: 1px dashed #f1f5f9;
}

.schema-detail__columns li {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 3px 0;
  border-bottom: 1px solid #fafafa;
  font-size: 10.5px;
}

.schema-detail__col-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #374151;
}

.schema-detail__col-type {
  color: #9ca3af;
  text-align: right;
  word-break: break-all;
}

.schema-detail__history {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.schema-detail__history li {
  display: flex;
  gap: 6px;
  font-size: 11px;
  line-height: 1.6;
  color: #6b7280;
}

.schema-detail__history-id {
  flex: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  color: #ec4899;
}
</style>
