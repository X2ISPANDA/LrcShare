<template>
  <!--
    DurationInput · 歌曲时长输入组件（全项目唯一时长入口）
    - 分、秒、毫秒三个数字输入框：分钟 0–999，秒 0–59 硬限制（秒超 59 直接夹回 59，不进位）
    - 毫秒可选：分、秒都为空时毫秒框禁用，因此不存在「只填毫秒」的状态；清空分秒会连带清空毫秒
    - 只能输入数字；v-model 对外只输出三种值：''（空）/ mm:ss（无毫秒）/ mm:ss.xxx（毫秒三位）
    - 毫秒填 0 或 000 视为没填，输出仍是 mm:ss（「有就显、没有就省」）
    - 回填接受 mm:ss 与 mm:ss.x / .xx / .xxx（小数按数值解释：.5 = 500ms），历史 mm:ss 照旧
    - tone：plain = 投稿页原生样式；el（默认）= 仿 Element Plus 输入框，用于后台
    - size：default / small（后台表格内使用）
  -->
  <div class="duration-input" :class="[`is-${tone}`, `is-${size}`]">
    <input
      ref="minInput"
      v-model="minuteVal"
      class="di-field"
      type="text"
      inputmode="numeric"
      aria-label="分钟"
      maxlength="3"
      placeholder="00"
      @input="onMinuteInput"
      @focus="onFocusSel"
    />
    <span class="di-sep">:</span>
    <input
      ref="secInput"
      v-model="secondVal"
      class="di-field"
      type="text"
      inputmode="numeric"
      aria-label="秒"
      maxlength="2"
      placeholder="00"
      @input="onSecondInput"
      @focus="onFocusSel"
    />
    <span class="di-sep di-sep-ms">.</span>
    <input
      ref="milliInput"
      v-model="milliVal"
      class="di-field di-ms"
      type="text"
      inputmode="numeric"
      aria-label="毫秒（选填）"
      maxlength="3"
      placeholder="000"
      :disabled="msDisabled"
      @input="onMilliInput"
      @focus="onFocusSel"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = withDefaults(defineProps<{
  /** 绑定值：'' 表示空；否则为 mm:ss 或 mm:ss.xxx */
  modelValue?: string | null
  /** 外观：plain 投稿页原生风格 / el 仿 Element Plus（默认） */
  tone?: 'plain' | 'el'
  /** 尺寸：后台默认 / 表格 small */
  size?: 'default' | 'small'
}>(), {
  modelValue: '',
  tone: 'el',
  size: 'default',
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

/** 分、秒、毫秒输入框内部显示值（只允许数字串，显示层不强制补零；对外值始终标准） */
const minuteVal = ref('')
const secondVal = ref('')
const milliVal = ref('')
const milliInput = ref<HTMLInputElement | null>(null)

/** 毫秒框禁用条件：分、秒都空时毫秒没有基座，物理上禁止「只填毫秒」 */
const msDisabled = computed(() => !minuteVal.value && !secondVal.value)

/** 数字补零到指定宽度（分钟 3 位数时不截断） */
function pad(v: string, width: number): string {
  return v.length >= width ? v : '0'.repeat(width - v.length) + v
}

/** 小数位（1–3 位）→ 毫秒数值：.5 = 500ms、.05 = 50ms、.500 = 500ms */
function fracToMs(frac: string): number {
  return parseInt(frac, 10) * (frac.length === 1 ? 100 : frac.length === 2 ? 10 : 1)
}

/** 将当前内部分秒毫合成为对外标准值；分秒都空输出 ''，毫秒为空或 0 输出 mm:ss */
function compose(): string {
  if (!minuteVal.value && !secondVal.value) return ''
  const head = `${pad(minuteVal.value || '0', 2)}:${pad(secondVal.value || '0', 2)}`
  const ms = milliVal.value ? parseInt(milliVal.value, 10) : 0
  return ms ? `${head}.${pad(String(ms), 3)}` : head
}

/** 同步对外值（每次按键后调用）；分秒都空时连带清掉毫秒，保证状态只有「空 / mm:ss / mm:ss.xxx」 */
function syncOut() {
  if (!minuteVal.value && !secondVal.value && milliVal.value) {
    milliVal.value = ''
    if (milliInput.value) milliInput.value.value = ''
  }
  emit('update:modelValue', compose())
}

/** 分钟输入：剥离非数字，最多 3 位（上限 999，不做任何进位） */
function onMinuteInput(e: Event) {
  const el = e.target as HTMLInputElement
  el.value = el.value.replace(/\D/g, '').slice(0, 3)
  minuteVal.value = el.value
  syncOut()
}

/** 秒输入：剥离非数字，最多 2 位；超 59 夹回 59（硬限制，不进位到分） */
function onSecondInput(e: Event) {
  const el = e.target as HTMLInputElement
  let v = el.value.replace(/\D/g, '').slice(0, 2)
  if (v !== '' && Number(v) > 59) v = '59'
  el.value = v
  secondVal.value = v
  syncOut()
}

/** 毫秒输入：剥离非数字，最多 3 位（0–999 天然由位数限制） */
function onMilliInput(e: Event) {
  const el = e.target as HTMLInputElement
  el.value = el.value.replace(/\D/g, '').slice(0, 3)
  milliVal.value = el.value
  syncOut()
}

/** 聚焦时全选已有内容，方便直接改数 */
function onFocusSel(e: FocusEvent) {
  ;(e.target as HTMLInputElement).select()
}

/**
 * 外部值回填：接受 mm:ss 与 mm:ss.x/.xx/.xxx（分 1–3 位、秒 2 位、小数 1–3 位）；
 * 其余一切写法（含 null/空串/历史脏值/秒超 59）一律按「空」处理，不猜测不归一化。
 * 与当前内部合成值一致时跳过，避免输入过程中被打断。
 */
function syncFromOutside(val: string | null | undefined) {
  const composed = compose()
  if (val === composed) return
  const m = String(val ?? '').match(/^(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?$/)
  if (m && Number(m[2]) <= 59) {
    minuteVal.value = m[1]
    secondVal.value = m[2]
    const ms = m[3] ? fracToMs(m[3]) : 0
    milliVal.value = ms ? String(ms).padStart(3, '0') : ''
  } else {
    minuteVal.value = ''
    secondVal.value = ''
    milliVal.value = ''
  }
}

watch(() => props.modelValue, v => syncFromOutside(v), { immediate: true })
</script>

<style scoped>
.duration-input {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
}

.di-field {
  flex: 1 1 0;
  min-width: 0;
  width: 100%;
  margin: 0;
  text-align: center;
  font-variant-numeric: tabular-nums;
  background: #fff;
  outline: none;
}

.di-sep {
  flex: 0 0 auto;
  color: #909399;
  font-variant-numeric: tabular-nums;
}

/* 毫秒框：固定窄宽（不抢分秒的弹性空间），分秒为空时禁用置灰 */
.di-ms {
  flex: 0 0 46px;
}

/* ===== 仿 Element Plus 输入框（后台，default 尺寸：高 32px / 14px） ===== */
.is-el .di-field {
  height: 32px;
  padding: 0 4px;
  border: 1px solid #dcdfe6;
  border-radius: 4px;
  color: #606266;
  font-size: 14px;
  transition: border-color 0.2s;
}
.is-el .di-field:hover {
  border-color: #c0c4cc;
}
.is-el .di-field:focus {
  border-color: #409eff;
}
.is-el .di-field::placeholder {
  color: #c0c4cc;
}
.is-el .di-field:disabled {
  background: #f5f7fa;
  border-color: #e4e7ed;
  color: #c0c4cc;
  cursor: not-allowed;
}
.is-el .di-sep {
  font-size: 14px;
}

/* ===== small 尺寸（后台表格：高 24px / 12px，与 el-input small 对齐） ===== */
/* 表格列宽有限，三框必须比 default 更紧凑：间距 2px、毫秒框 32px、分隔符压窄，
   否则分/秒会被毫秒框挤成两三个像素、数字互相贴住 */
.is-el.is-small.duration-input {
  gap: 2px;
  /* 最小宽度兜底：容器再窄也不把分/秒压没（超出时由表格横向滚动承接） */
  min-width: 100px;
}
.is-el.is-small .di-field {
  height: 24px;
  padding: 0 2px;
  font-size: 12px;
  border-radius: 4px;
}
.is-el.is-small .di-sep {
  font-size: 11px;
  margin: 0 -1px;
}
.is-el.is-small .di-ms {
  flex: 0 0 32px;
}

/* ===== 投稿页原生样式（与 SubmitView 输入框同款：灰边圆角、粉色 focus ring） ===== */
.is-plain .di-field {
  padding: 8px 4px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  color: #111827;
  font-size: 14px;
}
.is-plain .di-field:focus {
  border-color: #e5e7eb;
  box-shadow: 0 0 0 2px rgba(242, 93, 142, 0.35);
}
.is-plain .di-field::placeholder {
  color: #d1d5db;
}
.is-plain .di-field:disabled {
  background: #f9fafb;
  color: #d1d5db;
  cursor: not-allowed;
}
.is-plain .di-sep {
  font-size: 14px;
}
</style>
