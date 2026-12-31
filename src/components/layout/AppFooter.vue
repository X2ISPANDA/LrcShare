<template>
  <footer class="bg-gray-800 text-white py-6 mt-12">
    <div class="max-w-6xl mx-auto px-4 text-center">
      <p class="mb-2">&copy; 2023-2026 LrcShare. 全球最小滚动歌词分享网站</p>
      <p class="mb-2 text-sm text-gray-300">本网站中所使用的歌词，其著作权属于原著作权人，仅以交流学习为目的引用。</p>
      <p class="mb-2 text-sm text-gray-400">
        <template v-if="sitePv">
          <span>👁 总访问量 {{ sitePv }} 次</span>
          <span class="mx-2">·</span>
          <span>👥 访客 {{ siteUv }} 人</span>
          <span class="mx-2">·</span>
          <span>📄 本页 {{ pagePv }} 次</span>
          <span class="mx-2">·</span>
        </template>
        <span>🚀 本站已运行 {{ days }} 天</span>
      </p>
      <div class="flex flex-wrap justify-center gap-x-6 gap-y-2 text-gray-400 text-sm">
        <RouterLink to="/posts" class="hover:text-white">逼逼</RouterLink>
        <RouterLink to="/changelog" class="hover:text-white">更新日志</RouterLink>
        <RouterLink to="/about" class="hover:text-white">关于</RouterLink>
        <RouterLink to="/contributors" class="hover:text-white">贡献者</RouterLink>
        <RouterLink to="/links" class="hover:text-white">友链</RouterLink>
        <RouterLink to="/support" class="hover:text-white">赞助</RouterLink>
        <RouterLink to="/schema" class="hover:text-white">数据结构</RouterLink>
        <a href="https://api.lrcshare.com/docs/" target="_blank" rel="noopener" class="hover:text-white">API</a>
        <RouterLink to="/admin" class="hover:text-white">管理后台</RouterLink>
      </div>
      <!-- 技术徽标（shields.io）：只列当前实际运行的技术栈与云服务商 -->
      <div class="flex flex-wrap justify-center items-center gap-1.5 mt-3">
        <a href="https://vuejs.org/" target="_blank" rel="noopener" title="Vue 3.5"><img src="https://img.shields.io/badge/Frame-Vue_3.5-42b883?logo=vuedotjs&logoColor=white" alt="Vue 3.5" loading="lazy" /></a>
        <a href="https://element-plus.org/" target="_blank" rel="noopener" title="Element Plus 2.14"><img src="https://img.shields.io/badge/UI-Element_Plus_2.14-409eff?logo=element&logoColor=white" alt="Element Plus 2.14" loading="lazy" /></a>
        <a href="https://tailwindcss.com/" target="_blank" rel="noopener" title="Tailwind CSS 4"><img src="https://img.shields.io/badge/Style-TailwindCSS_4-06b6d4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" loading="lazy" /></a>
        <a href="https://www.postgresql.org/" target="_blank" rel="noopener" title="PostgreSQL 15"><img src="https://img.shields.io/badge/Data-PostgreSQL_15-4169e1?logo=postgresql&logoColor=white" alt="PostgreSQL 15" loading="lazy" /></a>
        <a href="https://vitepress.dev/" target="_blank" rel="noopener" title="VitePress 1.6"><img src="https://img.shields.io/badge/Docs-VitePress_1.6-green?logo=vitepress&logoColor=white" alt="VitePress 1.6" loading="lazy" /></a>
        <a href="https://github.com/X2ISPANDA/LrcShare" target="_blank" rel="noopener" title="GitHub"><img src="https://img.shields.io/badge/Source-GitHub-181717?logo=github&logoColor=white" alt="GitHub" loading="lazy" /></a>
        <!-- 初七云：与其他徽标同构（类别-名称-配色 + 白色 logo）。
             图标取自官方 logo2.png 左侧图标区：原图 3644×663，实测蓝色内容
             x:0-1179 为图标、1228 起为文字，裁 0-1179 后保留 alpha 并反白成白色剪影，
             以 data URI 作为 shields 的 logo 参数（官方 poweredby.svg 是整张内嵌 PNG 横幅，无法单独取图标） -->
        <a href="https://chuqiyun.com/" target="_blank" rel="noopener" title="初七云 · 云服务器"><img src="https://img.shields.io/badge/Server-初七云-4a6cf7?logo=data%3Aimage%2Fpng%3Bbase64%2CiVBORw0KGgoAAAANSUhEUgAAADoAAAAhCAYAAACIqrhwAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAcISURBVFhHzZkJbFRVFIZHhVKobCXYFCoYliC4RYtR1KRikMQFEKWoKKIEaIGAVhTiRlVUQBRBRcQFkLpR2ZEdrBoFFVxxX6LGfY97jOZ95h%2FO4Mzpnc60aORPXu68l3fe3O%2Fde88957xYrB7qXhZ1BQYClwEzgLuB%2B4C5wBTgIqC4y7ioibdNVpvpUTugNzAMuASYCEwARgNnA8fnL4zae7v%2FVCUlNALOAx4HPgC%2BAD4DPgTeBl4HXgNeAV4GtgIPAyMKKqMDdj8I9gFOAK4BFgKPAg8C84F5wBzgDuB2YBZwEzBG0AWLoryUTv3bAvoCzwC%2FAF8D7wNvAjsNbAfwvME9DdQAW6zVtaXAIOA44GZgFbDEQO%2B1GSFAwc20WTINuNFmiNqpNtq99LJ8H%2FdQ8bc%2FHfgd%2BBH42Ebz3SxANwPrbQasBTZZuwJ4CFhko5gJ9HqgErjaZsF1wNCWy2nle9sgdRxGLrCMXfoK%2BKSBoGtsBJcDj9lUbSjoFbaO9Xts3sqowPe7fqpkX3vz0je2Hj%2Fdi0AvtXZMi8VRvu9%2B1gJuNcjvM4Dq0G8dbwGvAtsaAKpDXlutPLeAb6kDVGtVXlpef2hsB409Q0aZ45HkeEKgckTytLomMHVe3lEdU2e1DjWymUAfMG8rzzwbuAoYB5QDFwOT7YXLeaUD1f2CLfEcdap4FI2BNwxUzseDfmTnuqeiWxkH%2BWd0mkRL4Azz0hvqANX61zQtaT2Nlv45RYujpkB325M1jQUeAh2rNm9D0haWScCFBvkr8JMDlTPStTVdR9PJ2ybLAoAX6hjR1epswYzs9kXgGPO2GlUPqj1WM%2BBUb5dG8a3kpTSgn9tUXlVUETX1lsnqMYb9DeSpAGi1nU%2FwdpkEHGnrdVIAVNO9PLY%2BC8cEHGWQfwZAf5DjOXho1MbbeVlIpxcWWqN6AbNi8xrgPHY9ewBwbQC0zH4f7W1qCbjSQP8IgOraEG8TEnC5hYAhUDmqYm%2BTrfKrohb2fB0eVO0Ab1NL1pkQqNqdCiC8TUjAPbY%2BPajaOXsavgH9bK16UB3nx9bWnUjoAQlv60E1le%2F394dk0dRK4NkAqM7Hepv6qnlV1M22Ig86UglEbFmG5WUOJwQaya37%2B0PqMi5qCzxn0ZJabTFySk9YINHX29RXioRsjSo68qDluZvo4G1SZGsxHWiFvz%2BkwydEebYNaKNXtnFDUmSjazpXqneu5ZvKaHSU5s%2FNLu8sXEUzYHwAdITy2JyNUVdvkyLLLdOBTvb311eFlfEOKkhQECHvm7yvamqf7G1CarMiam7TNgjaZG3U2dukyAL0EKjW6AJ%2Ff33Vbkp0oIFqL%2FWxbpWCAm8TUu4j8ecoQqoITN1RsXVRobdJkTmREOjPwPZYKft5m%2FrIYmiNpg%2FqFR%2FPbzs7w0iYFDJaXuqd0ShFdrENGaItc9kh0G%2Ft%2FERvUx%2FZGpUH9qALFEQUzqOZt6mlanIMTtGRB1WdaaA3qSWVKAw0FBkp%2FNusPNXbZSPgFNteQmmaspfx3iYkreMMkVHm6W%2FFr%2FcM1oNq6%2FlNqZi3yySgh42kHFAIVOe9vJ0XcKhBpot1yzLuoQklhYEeNFHx03qd2aOUHG8bEtDTPOpGc0QeVPno9Fhl3c%2BzgF6Q6bIXgY7cHdRvjJdRi%2BOx75aoc6yGRikP7DEovhmryvdXADSReCvAXwf0Kal0DzB1mRgVWScSlQY5Op%2BPCnRxPJpJI9V0bb%2FVnqy9OJSPJjujIRYiKofVcYHCwngK5zMbc9OSRi8EqgqDRlf5qYJ0lTsSf6aOqP6jUud2G0lVAX0%2BmgCVI9L2oiBD%2F3sW0N%2FgFBQIUJWLxGiGQJV46%2F%2B1j8bDQINLDkrU9ottdSmmdUb6LgCaqBmpRqQ1rbJK4priZRXKVCDzsW4IdPf2YtBqlRTcBdxmxeu6akY6BKlEXy96uP32oGfa78NSQItPj0cxilElTeUQ6P9ZBRSoUrXxudV0UMZin0gEmw5Us6V3Cqh0xDBaAU8a7Jd7GaicZkXukqhjor9yPDaN04Hq6JNKabKR1WcDOSetVxXHGgKqrUXrVZGRPk%2FI2zYEVIBaz%2BXNlqaGejmr4x%2B%2B6gItBY5Ntqkl1U7tA5K2HY2u1mY2oPoMoXM5J5UlByu3NQelkc0WVHBar6oEnhZbECgC7IqazjGH5EE1bQfHtmVR2e82PJ41aA0IQNNYnyk0ld%2Bxl6DyyYsGrZqRWo2gOtgz8ZwOU2lt28Cdtr0IWDXe5OK16sRyRjoUOiq2HdS0KipK7ZXTyqjABkWwavU%2FOgR9iL89g%2BLVQq0HeTx1TtNSI6epqXUor6kKQP%2F2lek71rEyXo1QQU4d0Whr1JSvqtVa1DTUaBS3rq5d902rmngVUuGsCmmqL58Uq%2FmnH38Dt0lh4XY62AwAAAAASUVORK5CYII%3D&logoColor=white" alt="Cloud 初七云" loading="lazy" /></a>
      </div>
    </div>
    <!-- 不蒜子回填目标（隐藏，全站唯一一处；数值经 useBusuanzi 轮询进响应式状态） -->
    <span class="hidden" id="busuanzi_value_site_pv"></span>
    <span class="hidden" id="busuanzi_value_site_uv"></span>
    <span class="hidden" id="busuanzi_value_page_pv"></span>
  </footer>
</template>

<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useBusuanzi } from '@/composables/useBusuanzi'

const { sitePv, siteUv, pagePv, refresh } = useBusuanzi()

// 建站：2023-03-01 00:00 北京时间
const SITE_LAUNCH = Date.parse('2023-03-01T00:00:00+08:00')
const days = computed(() => Math.max(0, Math.floor((Date.now() - SITE_LAUNCH) / 86400000)))

const route = useRoute()
onMounted(() => refresh())
// SPA 路由切换重新拉取：不蒜子按加载时 URL 计数，须重注入脚本才刷新本页数据
watch(() => route.path, () => refresh())
</script>
