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
        <RouterLink to="/docs" class="hover:text-white">开发文档</RouterLink>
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
        <!-- 初七云：与其他徽标同构（用途-名字-配色 + 白色 logo）。
             图标取自官方 logo2.png 左侧图标区（原图 3644×663），裁切后反白，
             以 data URI 作为 shields 的 logo 参数；官方 poweredby.svg 是整张
             内嵌 base64 PNG 横幅，取不出可用图标，直接用会与其余徽标风格割裂 -->
        <a href="https://chuqiyun.com/" target="_blank" rel="noopener" title="Powered by 初七云"><img src="https://img.shields.io/badge/Powered%20by-%E5%88%9D%E4%B8%83%E4%BA%91-4a6cf7?logo=data%3Aimage%2Fpng%3Bbase64%2CiVBORw0KGgoAAAANSUhEUgAAADAAAABCCAYAAAAR6FVNAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAZ1SURBVGhD1ZtpbFRVGIZRicSFCP1hBAZa24ngVNrUGE2QWJcfVq1FlFqDNU1aIGhsSkGhirEaNUaNmmD8gT9cYhSVaERcgiu476LgLm647%2Fvuecw7fNfMnGJ7l5kx901O5s7c03Pe997vnPN95zsdNapCyPa6MdlelwH2B44ETgLmA33AGVZ6gVPs%2FvRMv6vy26kYcj2uCjgCWApcDzwMbATeAt61sgV4B3gTeB14Ddhs9Z4B7gNWmrCDMv1uF7%2BfEoMd7OldYyQ%2BA74AthpREXzF7r0IPA88Z2SfAp4EHgcetfIY8LTV071bgUXAvn7PydDOTsBce8rfAF8D79vTfsOIvwpsAl4OKWAD8Ii1%2BSBwv31XnYeAS4ADfSqRARxrHf4MfAW8Z6bxdhkErDOzUlmvez6f0GjodHsDNwO%2FAN8BH9pTr4SAe4G7gbU%2Br1AAOoGPgD%2BAT%2Bz6%2FxBwl89tWLRvs%2FUVgAO%2BN%2FIfp0JA4yzG2R8LsvXPgU9TIaBhttvTOhG%2BtKkxHQJyc%2FILkjoSND3q6adDQLbFjbFGBM3vKukRAFxn5DVgv02VAOBUI%2F9T6gQA9bZAaZ7%2FsYQCVOS4yZFTPflHqlPozEmc%2FB%2BJiC1ATlTw9EshQN%2B1ZoioOr8CON1c6jbgeKALOBO4Clhjb%2BUlexMPhBYA9Bj5X82%2FiStA5HWtujKPZUBD8yCj%2FT59TBhkV6DR4gWJkd8zsoAZbW6skdFKKxNKIkDrhZ5%2BX3Uf44o6igDgUjOpkQUAA%2Fb0f0sgQEXO3eq6Hpct6iAigJyZs8bB8AJy7exudqqnH1eAAhfVvaCISUwAFwEvhBrEwDx7%2Bpp54ghQ%2BUERUxGLmKhb7CbbTCT7DyXg2YQCVHdpEYsEsAeqNWPkadRGvCDziSpA5FV3pU8iNgbZEbjRBm8oAeebgD9jCNDvG6d2u7E%2Bj7jIDLisrcpaA0IJCMwnjgDVa%2FNJJAHQYbsXI6%2FETW1uohGOI0D31vkEkgK40FbhkQUArQX2H1XA73IHfAKJsM3%2BV5krEUrAOSbg74gCdL1l%2BlzG%2BxySoHZJPvoTaXmloQRotMcRIF%2FpNp9AUshfMhc7nDdqIz2OgL%2BAs3wCSWFbk5r%2Fw8UD5qNHFSBHTfU6fAJJYS62ZqDQAuR8xRGge4f7BJIC6LbILbQAOXBRBajo94N9AklhAuQYyow0lSr0DMJOrcxa4J4wL3WD%2FkC%2BTFwBM30CSTFlgPFAu5nSiXY9x8oJFr2pzAaOkwAFIFEFyIQ0C7X4BCoOGzBxBKhul99exWHJgqgCgmn0PL%2B9iqNg8yqqAJnQar%2B9iqMgDo4qQN83VyDxNjyAo01AVGdOpSxTaSQ0HuMmJXCn5Y1e6bdZcdhiEUeAZqOtTd1uot9mRQFcHlOAVnHVvdpvs6IADjMBGshRBCikVFGdVr%2FdcgM4NH%2BRa2dn4AMTEVWAXBGZkpzCer%2BTcmHycldXlGYFLksgQDtyurcpl3A7MQwmD%2Bbj%2BFvkpf77436tTLPVVWYUVYD2hvQG8yKApqIeS4jqQWoswS5Xe03RTeBOewtxBMgFDrbTlcBoL2q8BJD3qxjAthvXbm93%2BgAToNkojgCNA5GXSWlcrMjOc5miTmJA54aAxQU71fcM2RsNANxkIuIKCPIDSh9JhLzdgex8V%2Bf3NRJqlrjqgiSHNt%2BUqRm6M1eI%2Bln5XWHt72s8JBGgFJNSSrrWuSHF3jcAC2UKU%2FuoyfW7qtpl7KEEyJRFboLl5lrsgJMOOsnOtcgqvFQ4OTSk3B4Kttr1FpIIKEzy6VP3VE%2F3RExbJzIJFZmHspZ6YyrB1srwMfF%2FwXbHBO35l0JAYZq1sAQpV5mIcmnJ06yCZWyUHRFkUqUUUN48cYD6jvx4CGJmkU%2BXAMEGlpw2LXDpOuwRwDI4IikR6TpuE0BHHY2MIPLpEiBMOzk%2FV6sxQW8iPUfOAjQ3M9o8V%2FlLWiNEPj0CAgBHGQn5TRoT8kbTI0Bo6HS72baMyGrVlstQKQEq631OsZDrYi8Tot1krdp6I8GJlVIL0E6idqd1fa7PJRGUK7Yz1Lfbm9C6oUEuIRIRR4A%2B9ZvqiLgisd7MYJkjv30W5CO808ynElmNEYnRp1xtndAKBAV5AH1KXOAnSZyevrY%2F%2B4EZOkvk91V21C7MZx4PARYAFwPXAneYHQd2rWhQsYhObC23f4SYmTnbTfLbK8Q%2FCZW6n%2FnZ810AAAAASUVORK5CYII%3D&logoColor=white" alt="Cloud 初七云" loading="lazy" /></a>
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
