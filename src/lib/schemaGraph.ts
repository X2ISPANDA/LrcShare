/**
 * 数据结构页（/schema）的数据装配 —— 唯一实现位置
 *
 * 把两份构建期产物拼成「拓扑 + 时间线」双视图所需的数据：
 *   src/data/schema-graph.json    sql/schema-graph.sql 从生产库直读的结构快照
 *                                 （每次部署前由 deploy/server/ops/gen-schema-graph.sh 刷新）
 *   src/data/schema-history.json  scripts/gen-schema-history.mjs 从 sql/*.sql 头部注释
 *                                 + git 历史提取的变更时间线
 *
 * 页面不发起任何请求，全部数据随产物内联。
 *
 * 为什么用 `?raw` + JSON.parse 而不是直接 import JSON：
 * 仓库 tsconfig 没有开 resolveJsonModule（import 会报 TS2732），而开它会让 TS 为
 * 70KB 字面量生成巨型推断类型、拖慢 type-check；`?raw` 由 Vite 内联成字符串，
 * 形状由下面的 interface 与运行时兜底保证。
 *
 * 复用红线：其它地方要画结构拓扑，必须复用本文件，不得再写一份 JSON → 节点 的转换。
 */

import graphText from '@/data/schema-graph.json?raw'
import historyText from '@/data/schema-history.json?raw'

export interface SchemaColumn {
  name: string
  type: string
  notnull: boolean
  default: string | null
}

export interface SchemaIndex {
  name: string
  unique: boolean
  def: string
}

export interface SchemaRef {
  name: string
  table: string
}

export interface SchemaTable {
  name: string
  schema: string
  columns: SchemaColumn[]
  primaryKey: string | null
  indexes: SchemaIndex[]
  references: SchemaRef[]
  referencedBy: SchemaRef[]
}

export interface SchemaFunction {
  name: string
  args: string
  returns: string
  kind: string
  tables: string[]
}

export interface SchemaGraphSnapshot {
  generatedAt: string
  database: string
  tables: SchemaTable[]
  functions: SchemaFunction[]
}

export interface HistorySection {
  label: string
  text: string
}

export interface HistoryEntry {
  id: string
  file: string
  slug: string
  title: string
  date: string
  commit: string
  subject: string
  sections: HistorySection[]
  tables: string[]
  functions: string[]
}

export interface SchemaHistorySnapshot {
  generatedAt: string
  entries: HistoryEntry[]
}

/**
 * 解析构建期产物；失败时降级为空数据而不是抛错。
 * 失败隔离：拓扑或时间线任一损坏，页面另一侧仍可用，整页不会白屏。
 */
function parseSnapshot<T>(text: string, fallback: T, label: string): T {
  try {
    return JSON.parse(text) as T
  } catch (error) {
    console.warn(`[schema] ${label} 解析失败，已降级为空数据：`, error)
    return fallback
  }
}

export const schemaGraph = parseSnapshot<SchemaGraphSnapshot>(
  graphText,
  { generatedAt: '', database: '', tables: [], functions: [] },
  'schema-graph.json',
)

export const schemaHistory = parseSnapshot<SchemaHistorySnapshot>(
  historyText,
  { generatedAt: '', entries: [] },
  'schema-history.json',
)

export const historyEntries: HistoryEntry[] = schemaHistory.entries

// ---------------------------------------------------------------------------
// 域分组
// ---------------------------------------------------------------------------

export interface SchemaDomain {
  id: string
  label: string
  hint: string
  /** 表名，public 与 identity 重名时用 `schema.name` 消歧 */
  tables: string[]
}

/**
 * 数据库里没有「业务域」这个概念，分组只能在此显式声明。
 * 未列入任何域的表会落到「其它」域——新增表不会从拓扑里凭空消失。
 */
export const SCHEMA_DOMAINS: SchemaDomain[] = [
  {
    id: 'account',
    label: '账号体系',
    hint: 'Better Auth 表 + 贡献者账号映射',
    tables: [
      'auth_user',
      'auth_account',
      'auth_session',
      'auth_two_factor',
      'auth_verification',
      'auth_rate_limit',
      'auth_email_send_log',
      'auth_email_verification_link',
      'auth_invite_token',
      'auth_invite_email_code',
      'contributor_account_map_archived_20261222',
    ],
  },
  {
    id: 'lyric',
    label: '歌词内容',
    hint: '歌曲 / 专辑 / 艺术家 / 歌词版本与行',
    tables: [
      'songs',
      'albums',
      'artists',
      'lyric_versions',
      'song_lyric_lines',
      'song_contributors',
      'album_contributors',
      'song_lyric_doubts',
      'song_secrets',
    ],
  },
  {
    id: 'submit',
    label: '投稿与分享',
    hint: '投稿审核流水 + 歌曲分享投稿',
    tables: ['submissions', 'music_shares', 'contributors_retired_20261222'],
  },
  {
    id: 'community',
    label: '评论互动',
    hint: '评论与点赞',
    tables: ['comments', 'comment_likes'],
  },
  {
    id: 'content',
    label: '站务内容',
    hint: '文章 / 赞助 / 友链',
    tables: ['articles', 'sponsors', 'friends', 'friend_categories'],
  },
  {
    id: 'api',
    label: '开放 API',
    hint: 'Key 管理与用量计量',
    tables: ['api_keys', 'api_usage_counters', 'api_usage_log'],
  },
  {
    id: 'ops',
    label: '运维配置',
    hint: '站点设置 / 邮件日志 / IP 封禁',
    tables: ['settings', 'mail_logs', 'banned_ips'],
  },
]

export const FALLBACK_DOMAIN: SchemaDomain = {
  id: 'other',
  label: '其它',
  hint: '尚未归入任何业务域的新表',
  tables: [],
}

/** 表 → 域 的索引，按「不重名优先、重名再按 schema 前缀」解析 */
const domainOfTable = new Map<string, string>()
{
  const byName = new Map<string, number>()
  for (const domain of SCHEMA_DOMAINS) {
    for (const entry of domain.tables) {
      const name = entry.includes('.') ? entry.split('.').pop()! : entry
      byName.set(name, (byName.get(name) ?? 0) + 1)
    }
  }
  for (const domain of SCHEMA_DOMAINS) {
    for (const entry of domain.tables) {
      const qualified = entry.includes('.')
      const name = qualified ? entry.split('.').pop()! : entry
      // 同名表出现在多个域时只认带 schema 前缀的写法，避免误归
      if (!qualified && (byName.get(name) ?? 0) > 1) continue
      domainOfTable.set(qualified ? entry : name, domain.id)
    }
  }
}

function resolveDomain(table: SchemaTable): SchemaDomain {
  const id = domainOfTable.get(`${table.schema}.${table.name}`) ?? domainOfTable.get(table.name)
  if (!id) return FALLBACK_DOMAIN
  return SCHEMA_DOMAINS.find(domain => domain.id === id) ?? FALLBACK_DOMAIN
}

// ---------------------------------------------------------------------------
// 节点 / 边
// ---------------------------------------------------------------------------

export const NODE_WIDTH = 152
export const NODE_HEIGHT = 46

const COL_WIDTH = 170
const ROW_HEIGHT = 60
/** 每列最多容纳的表行数：按域纵向装箱，小域共用一列，避免「一域一列」把图拉成超宽条 */
const MAX_ROWS = 11
const FUNCTION_COLUMNS = 8
const FUNCTION_ROW = 58
const FUNCTION_BAND_GAP = 150

export interface GraphNode {
  id: string
  type: 'domain' | 'table' | 'function'
  position: { x: number; y: number }
  data: Record<string, unknown>
  draggable: boolean
  selectable: boolean
}

export interface GraphEdge {
  id: string
  source: string
  target: string
  type: string
  markerEnd?: string
  style?: Record<string, string>
}

export interface SchemaTopology {
  nodes: GraphNode[]
  edges: GraphEdge[]
  width: number
  height: number
}

export function tableNodeId(schema: string, name: string): string {
  return `table:${schema}.${name}`
}

/** 按裸表名查表：外键里的被引用表只存 relname，两个 schema 内没有重名表 */
const tablesByName = new Map<string, SchemaTable>()
for (const table of schemaGraph.tables) {
  if (!tablesByName.has(table.name)) tablesByName.set(table.name, table)
}

export function findTable(name: string): SchemaTable | undefined {
  return tablesByName.get(name)
}

function chunk<T>(items: T[], size: number): T[][] {
  const result: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size))
  }
  return result
}

/**
 * 生成拓扑。
 * 布局是确定性的（域列 × 行），不做力导向——力导向每次刷新位置都变，读图反而更难。
 */
export function buildSchemaTopology(options: { includeFunctions: boolean }): SchemaTopology {
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []

  const buckets = new Map<string, SchemaTable[]>()
  for (const domain of [...SCHEMA_DOMAINS, FALLBACK_DOMAIN]) buckets.set(domain.id, [])
  for (const table of schemaGraph.tables) {
    buckets.get(resolveDomain(table).id)!.push(table)
  }

  let cursorX = 0
  let rowCursor = 0
  let maxY = 0

  for (const domain of [...SCHEMA_DOMAINS, FALLBACK_DOMAIN]) {
    const tables = buckets.get(domain.id) ?? []
    if (tables.length === 0) continue

    const blocks = chunk(tables, MAX_ROWS)
    blocks.forEach((block, blockIndex) => {
      // 换列：单个域被切成多块，或当前列剩余行放不下这一块（+1 行给域名标签留白）
      if (blockIndex > 0 || (rowCursor > 0 && rowCursor + 1 + block.length > MAX_ROWS)) {
        cursorX += COL_WIDTH
        rowCursor = 0
      }
      // 同一列里的第二个域起，先空一行放域名标签，否则标签会压在上一个域的最后一张表上
      if (rowCursor > 0) rowCursor += 1

      nodes.push({
        id: blockIndex === 0 ? `domain:${domain.id}` : `domain:${domain.id}:${blockIndex}`,
        type: 'domain',
        position: { x: cursorX, y: rowCursor * ROW_HEIGHT - 46 },
        data: { label: domain.label, hint: blockIndex === 0 ? domain.hint : '' },
        draggable: false,
        selectable: false,
      })

      block.forEach((table, rowIndex) => {
        const y = (rowCursor + rowIndex) * ROW_HEIGHT
        maxY = Math.max(maxY, y)
        nodes.push({
          id: tableNodeId(table.schema, table.name),
          type: 'table',
          position: { x: cursorX, y },
          data: {
            label: table.name,
            schema: table.schema,
            domain: domain.id,
            columns: table.columns.length,
            references: table.references.length,
            referencedBy: table.referencedBy.length,
          },
          draggable: false,
          selectable: true,
        })
      })

      rowCursor += block.length
    })
  }

  // 外键边：方向为「引用方 → 被引用方」
  const seenEdges = new Set<string>()
  for (const table of schemaGraph.tables) {
    const source = tableNodeId(table.schema, table.name)
    for (const reference of table.references) {
      const targetTable = tablesByName.get(reference.table)
      if (!targetTable) continue
      const target = tableNodeId(targetTable.schema, targetTable.name)
      if (target === source) continue
      const id = `fk:${reference.name}`
      if (seenEdges.has(id)) continue
      seenEdges.add(id)
      edges.push({ id, source, target, type: 'smoothstep', markerEnd: 'arrowclosed' })
    }
  }

  if (options.includeFunctions) {
    const bandTop = maxY + FUNCTION_BAND_GAP
    nodes.push({
      id: 'domain:functions',
      type: 'domain',
      position: { x: 0, y: bandTop - 46 },
      data: {
        label: '函数 / RPC / 触发器',
        hint: '连线按 prosrc 中出现的表名近似识别，动态拼接 SQL 的函数可能漏判',
      },
      draggable: false,
      selectable: false,
    })

    schemaGraph.functions.forEach((fn, index) => {
      const id = `fn:${index}:${fn.name}`
      const column = index % FUNCTION_COLUMNS
      const row = Math.floor(index / FUNCTION_COLUMNS)
      const signature = `${fn.name}(${fn.args})`
      nodes.push({
        id,
        type: 'function',
        position: { x: column * COL_WIDTH, y: bandTop + row * FUNCTION_ROW },
        data: {
          label: fn.name,
          signature,
          kind: fn.kind === 'trigger' ? '触发器' : fn.kind === 'function' ? '函数' : fn.kind,
          tables: fn.tables.length,
        },
        draggable: false,
        selectable: true,
      })
      for (const tableName of fn.tables) {
        const table = tablesByName.get(tableName)
        if (!table) continue
        const target = tableNodeId(table.schema, table.name)
        edges.push({
          id: `fn-edge:${id}:${target}`,
          source: id,
          target,
          type: 'smoothstep',
          style: { strokeDasharray: '4 3' },
        })
      }
    })
  }

  let width = 0
  let height = 0
  for (const node of nodes) {
    width = Math.max(width, node.position.x + NODE_WIDTH)
    height = Math.max(height, node.position.y + NODE_HEIGHT)
  }

  return { nodes, edges, width, height }
}

/** 选中节点的直接邻居（含自身）；供「点节点 → 高亮一圈」使用 */
export function collectRelatedNodeIds(activeId: string, edges: GraphEdge[]): Set<string> {
  const related = new Set<string>([activeId])
  for (const edge of edges) {
    if (edge.source === activeId) related.add(edge.target)
    if (edge.target === activeId) related.add(edge.source)
  }
  return related
}

/** 一条变更记录涉及的表节点 id（忽略快照里已不存在的表） */
export function entryTableNodeIds(entry: HistoryEntry): string[] {
  const ids: string[] = []
  for (const name of entry.tables) {
    const table = tablesByName.get(name)
    if (table) ids.push(tableNodeId(table.schema, table.name))
  }
  return ids
}

export const schemaStats = {
  tableCount: schemaGraph.tables.length,
  functionCount: schemaGraph.functions.length,
  historyCount: historyEntries.length,
  database: schemaGraph.database,
  generatedAt: schemaGraph.generatedAt,
  historyGeneratedAt: schemaHistory.generatedAt,
}
