/**
 * 数据结构页（/schema）的数据装配 —— 唯一实现位置
 *
 * 把两份构建期产物拼成「拓扑 + 时间线 + 详情」三视图所需的数据：
 *   src/data/schema-graph.json    sql/schema-graph.sql 从生产库直读的结构快照
 *                                 （每次部署前由 deploy/server/ops/gen-schema-graph.sh 刷新）
 *   src/data/schema-history.json  scripts/gen-schema-history.mjs 从 sql/*.sql 头部注释
 *                                 + git 历史提取的变更时间线与函数说明
 *
 * 页面不发起任何请求，全部数据随产物内联。
 *
 * 为什么用 `?raw` + JSON.parse 而不是直接 import JSON：
 * 仓库 tsconfig 没有开 resolveJsonModule（import 会报 TS2732），而开它会让 TS 为
 * 上百 KB 字面量生成巨型推断类型、拖慢 type-check；`?raw` 由 Vite 内联成字符串，
 * 形状由下面的 interface 与运行时兜底保证。
 *
 * 复用红线：其它地方要画结构拓扑，必须复用本文件，不得再写一份 JSON → 节点 的转换。
 */

import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
} from 'd3-force'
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
  /** 函数名 → 说明（取自脚本里 CREATE FUNCTION 上方的注释 / COMMENT ON FUNCTION） */
  functionDocs?: Record<string, string>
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
export const functionDocs: Record<string, string> = schemaHistory.functionDocs ?? {}

// ---------------------------------------------------------------------------
// 域分组
// ---------------------------------------------------------------------------

export interface SchemaDomain {
  id: string
  label: string
  hint: string
  /** 节点主色（左侧色条 + 边框），用于在力导向图里分辨「这一团属于哪个域」 */
  color: string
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
    color: '#8b5cf6',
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
    color: '#3b82f6',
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
    color: '#ec4899',
    tables: ['submissions', 'music_shares', 'contributors_retired_20261222'],
  },
  {
    id: 'community',
    label: '评论互动',
    hint: '评论与点赞',
    color: '#f59e0b',
    tables: ['comments', 'comment_likes'],
  },
  {
    id: 'content',
    label: '站务内容',
    hint: '文章 / 赞助 / 友链',
    color: '#10b981',
    tables: ['articles', 'sponsors', 'friends', 'friend_categories'],
  },
  {
    id: 'api',
    label: '开放 API',
    hint: 'Key 管理与用量计量',
    color: '#06b6d4',
    tables: ['api_keys', 'api_usage_counters', 'api_usage_log'],
  },
  {
    id: 'ops',
    label: '运维配置',
    hint: '站点设置 / 邮件日志 / IP 封禁',
    color: '#64748b',
    tables: ['settings', 'mail_logs', 'banned_ips'],
  },
]

export const FALLBACK_DOMAIN: SchemaDomain = {
  id: 'other',
  label: '其它',
  hint: '尚未归入任何业务域的新表',
  color: '#9ca3af',
  tables: [],
}

export const FUNCTION_COLOR = '#a855f7'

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

export const TABLE_HEIGHT = 46
/** 表名超长折两行时的节点高度（标题两行 + 一行 meta） */
export const TABLE_TWO_LINE_HEIGHT = 60
export const FUNCTION_HEIGHT = 38

export interface GraphNode {
  id: string
  type: 'table' | 'function'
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

export function tableDomain(name: string): SchemaDomain | undefined {
  const table = tablesByName.get(name)
  return table ? resolveDomain(table) : undefined
}

/** 函数节点 id：同名函数可能有多个重载，带上序号保证唯一 */
const functionNodeIds = new Map<string, string>()
const functionByNodeId = new Map<string, SchemaFunction>()

schemaGraph.functions.forEach((fn, index) => {
  const id = `fn:${index}:${fn.name}`
  functionNodeIds.set(`${fn.name}(${fn.args})`, id)
  if (!functionByNodeId.has(fn.name)) functionByNodeId.set(fn.name, fn)
  functionByNodeId.set(id, fn)
})

export function findFunction(nodeId: string): SchemaFunction | undefined {
  return functionByNodeId.get(nodeId)
}

/** 节点 id → 裸表名 / 裸函数名，供详情面板反查 */
export function tableNameFromNodeId(id: string): string {
  const qualified = id.startsWith('table:') ? id.slice('table:'.length) : id
  const parts = qualified.split('.')
  return parts.length > 1 ? parts.slice(1).join('.') : parts[0]
}

/** 函数名 → 首个函数节点 id（重载取第一个），用于从详情面板跳回画布 */
export function findFunctionNodeId(name: string): string | undefined {
  return functionIdsByName(name)[0]
}

/** 函数名 → 节点 id 集合（重载可能多个） */
function functionIdsByName(name: string): string[] {
  const ids: string[] = []
  for (const fn of schemaGraph.functions) {
    if (fn.name === name) ids.push(functionNodeIds.get(`${fn.name}(${fn.args})`)!)
  }
  return ids
}

/** 函数说明：优先脚本注释，其次按签名拼一句人话（保证每个函数都有可读描述） */
export function describeFunction(fn: SchemaFunction): string {
  const doc = functionDocs[fn.name]
  if (doc) return doc
  const target = fn.tables.length > 0 ? `操作 ${fn.tables.join(' / ')}` : '不直接读写业务表'
  const returns = fn.returns === 'trigger' ? '触发器函数' : `返回 ${fn.returns.split('(')[0]}`
  return `${returns}，${target}。`
}

export function functionRole(fn: SchemaFunction): string {
  if (fn.returns === 'trigger') return '触发器'
  if (fn.name.startsWith('get_public_') || fn.name.startsWith('search_') || fn.name.startsWith('admin_search_')) return '读取 / 查询'
  if (fn.name.startsWith('comment_') || fn.name.startsWith('save_') || fn.name.startsWith('rebuild_')) return '写入'
  if (fn.name.startsWith('recompute_') || fn.name.startsWith('normalize_') || fn.name.startsWith('legacy_')) return '派生 / 维护'
  if (fn.name.startsWith('verify_') || fn.name.startsWith('is_') || fn.name.startsWith('check_')) return '校验'
  if (fn.name.startsWith('api_') || fn.name.startsWith('consume_') || fn.name.startsWith('log_')) return '用量计量'
  return fn.kind === 'trigger' ? '触发器' : '函数'
}

interface SimNode {
  id: string
  kind: 'table' | 'function'
  x: number
  y: number
  /** 域中心（表节点被它吸引，形成一簇） */
  cx: number
  cy: number
  radius: number
  /** 仅函数节点用：按名字长度算出来的尺寸 */
  width?: number
  height?: number
}

interface SimLink {
  source: string | SimNode
  target: string | SimNode
  distance: number
  strength: number
  /** 外键边 / 函数引用边，决定最终连线的样式与箭头 */
  kind: 'fk' | 'fn'
}

/**
 * 力导向布局：位置由「谁跟谁有关系」决定，而不是行号。
 * 用固定初始坐标 + 同步迭代 400 次，结果确定（同一份数据每次渲染位置一致）。
 * 参数经验值：外键边 130px、斥力 -520、碰撞半径按节点宽度给、域心做中等吸引。
 * 调参目标不是「散得开」，而是「默认 fitView 后字还看得清」——图铺得越开，
 * 自适应缩放就越小，最后所有文字都糊成一团。
 */
function layout(nodes: SimNode[], links: SimLink[]) {
  const simulation = forceSimulation<SimNode>(nodes)
    .force(
      'link',
      forceLink<SimNode, SimLink>(links)
        .id(node => node.id)
        .distance(link => link.distance)
        .strength(link => link.strength),
    )
    .force('charge', forceManyBody<SimNode>().strength(node => (node.kind === 'table' ? -520 : -180)))
    .force('collide', forceCollide<SimNode>().radius(node => node.radius).strength(0.9))
    .force('x', forceX<SimNode>(node => node.cx).strength(node => (node.kind === 'table' ? 0.1 : 0.06)))
    .force('y', forceY<SimNode>(node => node.cy).strength(node => (node.kind === 'table' ? 0.1 : 0.06)))
    .stop()

  for (let tick = 0; tick < 400; tick += 1) simulation.tick()
  return nodes
}

/**
 * 生成拓扑。
 * 表按域聚成 7 簇，函数围绕它操作的表；两张图共用一套坐标（函数开关只增减节点）。
 */
export function buildSchemaTopology(options: { includeFunctions: boolean }): SchemaTopology {
  const domains = [...SCHEMA_DOMAINS, FALLBACK_DOMAIN]
  const clusters = domains.filter(domain =>
    schemaGraph.tables.some(table => resolveDomain(table).id === domain.id),
  )
  const clusterIndex = new Map(clusters.map((domain, index) => [domain.id, index]))

  /** 域中心按环形排布，避免全部挤在原点 */
  function centerOf(domainId: string): { cx: number; cy: number } {
    const index = clusterIndex.get(domainId) ?? 0
    const total = Math.max(clusters.length, 1)
    const angle = (index / total) * Math.PI * 2 - Math.PI / 2
    return { cx: Math.cos(angle) * 330, cy: Math.sin(angle) * 250 }
  }

  const simNodes: SimNode[] = []
  const simLinks: SimLink[] = []

  const tableNodes = schemaGraph.tables.map((table, index) => {
    const domain = resolveDomain(table)
    const center = centerOf(domain.id)
    const degree = table.references.length + table.referencedBy.length
    // 宽度取「连接度宽度」与「表名长度所需宽度」的较大值：contributors_retired_20261222
    // 这类长表名此前按固定宽度渲染，标题被省略号截断，只能点开右侧详情才看到全名。
    // 规则与函数节点完全一致：超过上限折两行，高度同步增加（布局按实际高度居中）。
    const degreeWidth = 148 + Math.min(degree, 6) * 8
    const textWidth = table.name.length * 6.4 + 34
    const width = Math.min(220, Math.max(degreeWidth, textWidth))
    const twoLine = textWidth > 220
    const height = twoLine ? TABLE_TWO_LINE_HEIGHT : TABLE_HEIGHT
    // 黄金角错开初始位置，避免同域节点从同一点出发导致重叠
    const jitter = index * 2.399
    const node: SimNode = {
      id: tableNodeId(table.schema, table.name),
      kind: 'table',
      x: center.cx + Math.cos(jitter) * 40,
      y: center.cy + Math.sin(jitter) * 40,
      cx: center.cx,
      cy: center.cy,
      radius: width / 2 + 8,
    }
    simNodes.push(node)
    return { table, domain, width, height, twoLine, node }
  })

  const seenEdge = new Set<string>()
  for (const table of schemaGraph.tables) {
    for (const reference of table.references) {
      const targetTable = tablesByName.get(reference.table)
      if (!targetTable) continue
      const id = `fk:${reference.name}`
      if (seenEdge.has(id)) continue
      seenEdge.add(id)
      simLinks.push({
        source: tableNodeId(table.schema, table.name),
        target: tableNodeId(targetTable.schema, targetTable.name),
        distance: 130,
        strength: 0.7,
        kind: 'fk',
      })
    }
  }

  const functionEntries = options.includeFunctions
    ? schemaGraph.functions.map((fn, index) => {
        const primaryTable = fn.tables.map(name => tablesByName.get(name)).find(Boolean)
        const center = primaryTable ? centerOf(resolveDomain(primaryTable).id) : { cx: 0, cy: 0 }
        // 宽度按名字长度自适应，避免 recompute_song_search_text 这类长名被省略号吃掉；
        // 超过上限就换两行（38 → 52 高），仍保留「角色 · N 表」副标题
        const textWidth = fn.name.length * 6 + 26
        const width = Math.min(220, Math.max(120, textWidth))
        const twoLine = textWidth > 220
        const height = twoLine ? 52 : FUNCTION_HEIGHT
        const jitter = index * 2.399
        const node: SimNode = {
          id: functionNodeIds.get(`${fn.name}(${fn.args})`)!,
          kind: 'function',
          x: center.cx + Math.cos(jitter) * 60,
          y: center.cy + Math.sin(jitter) * 60,
          cx: center.cx,
          cy: center.cy + 40,
          radius: width / 2 + 6,
          width,
          height,
        }
        simNodes.push(node)
        for (const tableName of fn.tables) {
          const table = tablesByName.get(tableName)
          if (!table) continue
          simLinks.push({
            source: node.id,
            target: tableNodeId(table.schema, table.name),
            distance: 85,
            strength: 0.3,
            kind: 'fn',
          })
        }
        return { fn, node, width, height, twoLine }
      })
    : []

  layout(simNodes, simLinks)

  // 归一化到左上角原点（力导向坐标可能为负），再留出边距
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  for (const item of tableNodes) {
    minX = Math.min(minX, item.node.x - item.width / 2)
    minY = Math.min(minY, item.node.y - item.height / 2)
  }
  for (const item of functionEntries) {
    minX = Math.min(minX, item.node.x - item.width / 2)
    minY = Math.min(minY, item.node.y - item.height / 2)
  }
  if (!Number.isFinite(minX)) {
    minX = 0
    minY = 0
  }
  const PADDING = 40
  const offsetX = PADDING - minX
  const offsetY = PADDING - minY

  const nodes: GraphNode[] = []
  for (const item of tableNodes) {
    nodes.push({
      id: item.node.id,
      type: 'table',
      position: { x: item.node.x + offsetX - item.width / 2, y: item.node.y + offsetY - item.height / 2 },
      data: {
        label: item.table.name,
        schema: item.table.schema,
        domain: item.domain.id,
        domainLabel: item.domain.label,
        color: item.domain.color,
        width: item.width,
        height: item.height,
        twoLine: item.twoLine,
        columns: item.table.columns.length,
        references: item.table.references.length,
        referencedBy: item.table.referencedBy.length,
      },
      draggable: true,
      selectable: true,
    })
  }
  for (const item of functionEntries) {
    nodes.push({
      id: item.node.id,
      type: 'function',
      position: { x: item.node.x + offsetX - item.width / 2, y: item.node.y + offsetY - item.height / 2 },
      data: {
        label: item.fn.name,
        signature: `${item.fn.name}(${item.fn.args})`,
        role: functionRole(item.fn),
        tables: item.fn.tables.length,
        width: item.width,
        height: item.height,
        twoLine: item.twoLine,
        description: describeFunction(item.fn),
      },
      draggable: true,
      selectable: true,
    })
  }

  const edges: GraphEdge[] = []
  for (const link of simLinks) {
    const source = typeof link.source === 'string' ? link.source : link.source.id
    const target = typeof link.target === 'string' ? link.target : link.target.id
    const isFunctionEdge = link.kind === 'fn'
    edges.push({
      id: `${isFunctionEdge ? 'fn-edge' : 'fk'}:${source}->${target}`,
      source,
      target,
      type: 'default',
      markerEnd: isFunctionEdge ? undefined : 'arrowclosed',
    })
  }

  let width = 0
  let height = 0
  for (const node of nodes) {
    const nodeWidth = Number(node.data.width) || 148
    const nodeHeight = Number(node.data.height) || (node.type === 'table' ? TABLE_HEIGHT : FUNCTION_HEIGHT)
    width = Math.max(width, node.position.x + nodeWidth + PADDING)
    height = Math.max(height, node.position.y + nodeHeight + PADDING)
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

/**
 * 一条变更记录涉及的节点 id。
 * 表可能已被删改（旧脚本），函数也可能不属于当前快照——都只保留真实存在的，
 * 但两者取并集，避免「脚本只改函数不改表」时点了没反应。
 */
export function entryFocusNodeIds(entry: HistoryEntry): string[] {
  const ids = new Set<string>()
  for (const name of entry.tables) {
    const table = tablesByName.get(name)
    if (table) ids.add(tableNodeId(table.schema, table.name))
  }
  for (const name of entry.functions) {
    for (const id of functionIdsByName(name)) ids.add(id)
  }
  return [...ids]
}

/** 某张表相关的函数（快照里的「函数 → 表」反向索引） */
export function functionsOfTable(name: string): SchemaFunction[] {
  return schemaGraph.functions.filter(fn => fn.tables.includes(name))
}

/** 某张表 / 某个函数出现在哪些变更记录里 */
export function historyOfTable(name: string): HistoryEntry[] {
  return historyEntries.filter(entry => entry.tables.includes(name))
}

export function historyOfFunction(name: string): HistoryEntry[] {
  return historyEntries.filter(entry => entry.functions.includes(name))
}

export const schemaStats = {
  tableCount: schemaGraph.tables.length,
  functionCount: schemaGraph.functions.length,
  historyCount: historyEntries.length,
  database: schemaGraph.database,
  generatedAt: schemaGraph.generatedAt,
  historyGeneratedAt: schemaHistory.generatedAt,
}
