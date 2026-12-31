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
 *
 * 关键教训（生产事故）：判定权限**不能**依赖 useUserAuth 的 user ref。
 * 登录刚成功时该 ref 可能还没刷新，曾导致「sign-in 返回 200、会话已建立、
 * 却被判成非管理员并被踢回登录页」。现在一律以 /api/account/profile 的
 * 服务端返回为唯一依据，user 只用于界面展示。
 */
const isOwner = ref(false)
const ready = ref(false)
let initPromise: Promise<void> | null = null
let ownerPromise: Promise<boolean> | null = null

/** 拉服务端资料确认站长身份；请求异常重试一次（覆盖登录后 cookie 生效的毫秒级延迟），失败按非管理员处理 */
async function loadIsOwner(): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await userFetch<{ success: boolean; data?: { is_owner?: boolean } }>('/api/account/profile')
      return res?.data?.is_owner === true
    } catch (e) {
      if (attempt === 1) {
        // 不再静默：下次出问题可直接在控制台看到原因
        console.warn('[admin-auth] 读取 /api/account/profile 失败，按非管理员处理：', e)
        return false
      }
      await new Promise(resolve => setTimeout(resolve, 150))
    }
  }
  return false
}

/** 刷新站长身份（服务端唯一依据）；force=false 时复用同一轮请求，避免重复打接口 */
async function refreshOwner(force = false): Promise<boolean> {
  if (ownerPromise && !force) return ownerPromise
  ownerPromise = (async () => {
    isOwner.value = await loadIsOwner()
    ready.value = true
    return isOwner.value
  })()
  return ownerPromise
}

export function useAdminAuth() {
  const { user, init: initAccount, logout: logoutAccount } = useUserAuth()

  /** 恢复会话 + 判定站长；守卫与 Layout 各自调用，仅首个真正执行 */
  async function init(force = false) {
    if (initPromise && !force) return initPromise
    initPromise = (async () => {
      // user 仅供界面展示（邮箱等），不参与权限判定，读取失败可忽略
      await initAccount(force).catch(() => {})
      await refreshOwner(true)
    })()
    return initPromise
  }

  async function login(email: string, password: string) {
    const { error } = await authClient.signIn.email({ email, password })
    if (error) throw new Error(authErrorMessage(error, '邮箱或密码错误'))
    await initAccount(true).catch(() => {})
    await refreshOwner(true)
    if (!isOwner.value) {
      // 普通用户误入后台：清掉会话，避免带着登录态停在登录页反复重试
      await logoutAccount()
      initPromise = null
      ownerPromise = null
      throw new Error('该账号没有管理员权限')
    }
  }

  async function logout() {
    await logoutAccount()
    isOwner.value = false
    initPromise = null
    ownerPromise = null
  }

  return { user, ready, isOwner, init, login, logout }
}
