<template>
  <div class="schema-timeline">
    <div class="schema-timeline__head">
      <div class="flex items-baseline gap-2">
        <h2 class="text-sm font-bold text-gray-800">变更时间线</h2>
        <span class="text-xs text-gray-400">
          {{ entries.length }}<template v-if="tableFilter"> / {{ totalCount }}</template> 条
        </span>
      </div>
      <button
        v-if="tableFilter"
        type="button"
        class="schema-timeline__filter"
        title="清除筛选"
        @click="emit('clearFilter')"
      >
        只看 {{ tableFilter }} ✕
      </button>
    </div>

    <p class="schema-timeline__tip">
      点条目在左侧高亮它改过的表；点左侧的表只看这张表的历史。
    </p>

    <el-timeline v-if="entries.length > 0" class="schema-timeline__list">
      <el-timeline-item
        v-for="entry in entries"
        :key="entry.id"
        :timestamp="entry.date"
        placement="top"
        :color="entry.id === selectedId ? '#ec4899' : '#cbd5e1'"
      >
        <div
          class="timeline-card"
          :class="{ 'is-open': entry.id === selectedId }"
          role="button"
          tabindex="0"
          @click="emit('select', entry)"
          @keydown.enter.prevent="emit('select', entry)"
          @keydown.space.prevent="emit('select', entry)"
        >
          <div class="timeline-card__head">
            <span class="timeline-card__id">#{{ entry.id }}</span>
            <span class="timeline-card__title">{{ entry.title }}</span>
          </div>

          <div v-if="entry.tables.length > 0 || entry.functions.length > 0" class="timeline-card__tags">
            <button
              v-for="name in entry.tables"
              :key="`t-${name}`"
              type="button"
              class="timeline-tag timeline-tag--table"
              :class="{ 'is-active': name === tableFilter }"
              @click.stop="emit('focusTable', name)"
            >
              {{ name }}
            </button>
            <span v-for="name in entry.functions" :key="`f-${name}`" class="timeline-tag timeline-tag--fn">
              {{ name }}()
            </span>
          </div>

          <div v-if="entry.id === selectedId && entry.sections.length > 0" class="timeline-card__body">
            <p v-for="section in entry.sections" :key="section.label">
              <b>{{ section.label }}</b>
              {{ section.text }}
            </p>
          </div>

          <p
            v-if="entry.id === selectedId && entry.tables.length === 0 && entry.functions.length === 0"
            class="timeline-card__hint"
          >
            该脚本正文里没有直接出现表或函数（多为数据修复 / 权限 / 配置类脚本），因此左侧没有可高亮的对象。
          </p>

          <div v-if="entry.id === selectedId" class="timeline-card__foot">
            <span>{{ entry.file }}</span>
            <span v-if="entry.commit">@{{ entry.commit }}</span>
          </div>
        </div>
      </el-timeline-item>
    </el-timeline>

    <p v-else class="schema-timeline__empty">
      没有匹配的变更记录。
    </p>
  </div>
</template>

<script setup lang="ts">
import type { HistoryEntry } from '@/lib/schemaGraph'

defineProps<{
  entries: HistoryEntry[]
  selectedId: string | null
  tableFilter: string | null
  totalCount: number
}>()

const emit = defineEmits<{
  (e: 'select', entry: HistoryEntry): void
  (e: 'focusTable', name: string): void
  (e: 'clearFilter'): void
}>()
</script>

<style scoped>
.schema-timeline__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.schema-timeline__filter {
  flex: none;
  font-size: 11px;
  color: #ec4899;
  background: #fdf2f8;
  border: 1px solid #fbcfe8;
  border-radius: 999px;
  padding: 2px 8px;
  cursor: pointer;
}

.schema-timeline__tip {
  margin-top: 4px;
  font-size: 11px;
  line-height: 1.6;
  color: #9ca3af;
}

.schema-timeline__list {
  margin-top: 12px;
  padding-left: 2px;
}

.schema-timeline__empty {
  margin-top: 16px;
  font-size: 12px;
  color: #9ca3af;
}

.timeline-card {
  border: 1px solid #eef0f4;
  border-radius: 10px;
  padding: 8px 10px;
  background: #fff;
  cursor: pointer;
  transition: all 0.15s;
}

.timeline-card:hover {
  border-color: #fbcfe8;
  background: #fffafc;
}

.timeline-card.is-open {
  border-color: #f9a8d4;
  background: #fffafc;
  box-shadow: 0 2px 10px rgb(236 72 153 / 0.08);
}

.timeline-card__head {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.timeline-card__id {
  flex: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  font-weight: 700;
  color: #ec4899;
  background: #fdf2f8;
  border-radius: 5px;
  padding: 1px 4px;
  margin-top: 1px;
}

.timeline-card__title {
  font-size: 12px;
  line-height: 1.5;
  font-weight: 600;
  color: #374151;
  word-break: break-word;
}

.timeline-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}

.timeline-tag {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  line-height: 1.6;
  border-radius: 5px;
  padding: 0 5px;
  border: 1px solid transparent;
}

.timeline-tag--table {
  color: #2563eb;
  background: #eff6ff;
  border-color: #dbeafe;
  cursor: pointer;
}

.timeline-tag--table:hover,
.timeline-tag--table.is-active {
  background: #dbeafe;
  border-color: #93c5fd;
}

.timeline-tag--fn {
  color: #a855f7;
  background: #faf5ff;
  border-color: #f3e8ff;
}

.timeline-card__body {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed #f1f5f9;
  max-height: 240px;
  overflow-y: auto;
}

.timeline-card__hint {
  margin-top: 8px;
  font-size: 11px;
  line-height: 1.7;
  color: #b0b7c3;
}

.timeline-card__body p {
  font-size: 11.5px;
  line-height: 1.7;
  color: #6b7280;
  white-space: pre-wrap;
  word-break: break-word;
}

.timeline-card__body p + p {
  margin-top: 6px;
}

.timeline-card__body b {
  color: #4b5563;
  margin-right: 4px;
}

.timeline-card__foot {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  color: #b0b7c3;
}

/* Element Plus 时间轴：压缩默认间距，侧栏里更紧凑 */
.schema-timeline :deep(.el-timeline-item) {
  padding-bottom: 10px;
}

.schema-timeline :deep(.el-timeline-item__timestamp) {
  font-size: 10.5px;
  color: #b0b7c3;
  margin-bottom: 4px;
}

.schema-timeline :deep(.el-timeline-item__tail) {
  border-left-color: #eef0f4;
}
</style>
