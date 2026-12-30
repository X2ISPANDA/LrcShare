import { onMounted, ref } from 'vue'

/**
 * 水合安全开关：首帧（服务端渲染 + 客户端水合）恒为 false，挂载后置 true。
 *
 * 用途：凡是「浏览器独有/客户端会提前就绪」的状态（模块级单例的会话态、
 * 只能在高版本浏览器里稳定运行的 Teleport 目标等），都不能参与首帧渲染——
 * 否则服务端 HTML 与客户端首帧结构不一致，生产构建下会补插节点、日志报
 * "Hydration completed but contains mismatches"。
 *
 * 用法：`const hydrated = useHydrated()`，模板里 `<Teleport v-if="hydrated" ...>`。
 */
export function useHydrated() {
  const hydrated = ref(false)
  onMounted(() => {
    hydrated.value = true
  })
  return hydrated
}
