import { ref } from 'vue'
import { authClient, authErrorMessage } from '@/lib/authClient'
import { userFetch } from '@/lib/userApi'
import { useUserAuth } from './useUserAuth'

/**
 * 管理后台登录态（模块级单例）。
 *
 * 2026-12-31 起与前台共用同一套 Better Auth 账号：登录态即普通用户会话，
 * 管理员资格由 identity.auth_user.is_owner 决定，与服务端
 * netlify/functions/_lib/admin-guard.mjs 同口径（一处判定，两处使用）。
 * 不再使用 Supabase GoTrue 邮箱密码登录。
 *
 * 会话读取复用 useUserAuth，不另写一份 authClient.getSession()。
 */
const isOwner = ref(false)
const ready = ref(false)
let initPromise: Promise<void> | null = null

/** 拉当前账号资料确认站长身份；接口失败按「不是管理员」处理（不放行） */
async function loadIsOwner(): Promise<boolean> {
  try {
    const res = await userFetch<{ success: boolean; data?: { is_owner?: boolean } }>('/api/account/profile')
    return res?.data?.is_owner === true
  } catch {
    return false
  }
}

export function useAdminAuth() {
  const { user, init: initAccount, logout: logoutAccount } = useUserAuth()

  /** 恢复会话 + 判定站长；守卫与 Layout 各自调用，仅首个真正执行 */
  async function init(force = false) {
    if (initPromise && !force) return initPromise
    initPromise = (async () => {
      try {
        await initAccount(force)
        isOwner.value = user.value ? await loadIsOwner() : false
      } finally {
        ready.value = true
      }
    })()
    return initPromise
  }

  async function login(email: string, password: string) {
    const { error } = await authClient.signIn.email({ email, password })
    if (error) throw new Error(authErrorMessage(error, '邮箱或密码错误'))
    await initAccount(true)
    isOwner.value = await loadIsOwner()
    if (!isOwner.value) {
      // 普通用户误入后台：立刻清掉会话，避免带着登录态停在后台登录页反复重试
      await logoutAccount()
      initPromise = null
      throw new Error('该账号没有管理员权限')
    }
  }

  async function logout() {
    await logoutAccount()
    isOwner.value = false
    initPromise = null
  }

  return { user, ready, isOwner, init, login, logout }
}
