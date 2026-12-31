/**
 * Better Auth 的 Postgres 连接。
 *
 * 仅在 Netlify Functions / 本地 Node 服务端使用，禁止导入前端代码。
 * 支持 Neon（默认 public）与 Supabase 业务库（AUTH_DB_SCHEMA=identity）。
 * 使用 Pooler 连接串；函数实例内复用同一个 Pool，避免每次请求重新建连。
 */
import { Pool } from 'pg'

/** @type {Pool | null} */
let pool = null

export function getAuthDatabaseUrl() {
  const url = process.env.AUTH_DATABASE_URL
  if (!url) throw new Error('缺少 AUTH_DATABASE_URL')
  return url
}

/** Better Auth 及项目自定义认证表所在 schema；标识符只允许简单 Postgres 名称。 */
export function getAuthDbSchema() {
  const schema = (process.env.AUTH_DB_SCHEMA || 'public').trim()
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(schema)) {
    throw new Error('AUTH_DB_SCHEMA 必须是单个合法的 Postgres schema 名称')
  }
  return schema
}

export function getAuthPool() {
  if (pool) return pool
  const connectionString = getAuthDatabaseUrl()
  const schema = getAuthDbSchema()
  pool = new Pool({
    connectionString,
    max: Number.parseInt(process.env.AUTH_DB_POOL_MAX || '3', 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    ssl: { rejectUnauthorized: false },
    application_name: 'lrcshare-v4-better-auth',
    // 当前 pg-pool 会在新物理连接建立后等待该异步钩子，再把连接交给查询。
    // 不能用启动包 options=search_path：Neon Pooler 会拒绝该参数。
    onConnect: async client => {
      await client.query(`SET search_path TO ${schema}`)
    },
  })
  pool.on('error', err => {
    // 不打印连接串；池级错误由下一次查询向上抛出。
    console.error('[auth-db] idle client error:', err?.message || 'unknown')
  })
  return pool
}

/** 函数存在性探测结果（按函数名缓存，进程内有效）。 */
const functionProbeCache = new Map()

/** auth 库 public schema 是否已有某函数；探测失败按「没有」处理，调用方必须自带降级。 */
export async function authDbHasFunction(name) {
  if (!functionProbeCache.has(name)) {
    functionProbeCache.set(
      name,
      getAuthPool().query(
        `SELECT 1
           FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public'
            AND p.proname = $1
          LIMIT 1`,
        [name],
      ).then(result => result.rowCount > 0).catch(() => false),
    )
  }
  return functionProbeCache.get(name)
}

let qqColumnProbe = null

/** auth_user.qq_number 列是否存在（Neon 基线的老库没有该列）。 */
async function authUserHasQqNumber() {
  if (!qqColumnProbe) {
    qqColumnProbe = getAuthPool().query(
      `SELECT 1
         FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'auth_user'
          AND column_name = 'qq_number'
        LIMIT 1`,
    ).then(result => result.rowCount > 0).catch(() => false)
  }
  return qqColumnProbe
}

/**
 * 贡献者头像的 SELECT 表达式。
 *
 * 头像推导口径的唯一实现是 SQL 函数 public.contributor_avatar_url（sql/57：
 * 账号自填 image → 数字 QQ 号 → 数字 QQ 邮箱）。评论区、我的资料页等 JS 侧
 * 一律拼这个表达式，禁止再手写 QQ 兜底，否则同一账号在不同页面头像会漂移。
 * 老库 / 独立认证库缺该函数或 qq_number 列时退化为原始 image（不报错）。
 */
export async function contributorAvatarSelectExpr() {
  if (!(await authDbHasFunction('contributor_avatar_url'))) return 'image'
  const qq = (await authUserHasQqNumber()) ? 'qq_number' : 'NULL::text'
  return `public.contributor_avatar_url(image, ${qq}, email)`
}
