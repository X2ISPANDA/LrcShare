#!/usr/bin/env node
/**
 * 从 sql/*.sql 的头部注释 + git 历史生成变更时间线（src/data/schema-history.json）
 *
 * 为什么存在：数据库文档不再手写（见 AGENTS.md 5.4/5.5）。每次迭代的事实来源是
 *   脚本头部的四段注释（背景 / 为什么改 / 改了什么 / 影响面）与 git 提交记录，
 *   本脚本把它们结构化成 /schema 页可直接消费的 JSON。
 *
 * 解析策略（宽容优先，历史脚本体例不一，不能强求四段齐全）：
 *   - 头部注释：取文件开头连续的 `--` 行，遇到第一个非注释行即停止
 *   - 分段：识别 `-- 背景：` / `-- 为什么改：` / `-- 改了什么：` / `-- 影响面：` 等
 *     “键：值”形式；识别不到的整段落在 summary
 *   - 标题：优先同名 .md 的一级标题；没有则用 git 提交信息首行
 *   - 日期/commit：git log --follow 取最早一次提交（脚本首次落地的时间）
 *   - 涉及表 / 函数：从 SQL 正文匹配 CREATE/ALTER TABLE、CREATE FUNCTION
 *
 * 用法：node scripts/gen-schema-history.mjs
 * 输出：src/data/schema-history.json（随构建打包，不参与线上请求）
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const SQL_DIR = path.join(ROOT, 'sql')
const OUT = path.join(ROOT, 'src/data/schema-history.json')

/** 头部注释里可能出现的分段标签（顺序即展示顺序） */
const SECTION_LABELS = ['背景', '为什么改', '本次', '改了什么', '具体改动', '行为变化', '影响面', '关联位置', '幂等', '边界']

function gitLog(file) {
  try {
    const out = execFileSync(
      'git',
      ['log', '--follow', '--reverse', '--format=%ad|%h|%s', '--date=short', '--', file],
      { cwd: ROOT, encoding: 'utf8' },
    ).trim()
    if (!out) return null
    const first = out.split('\n')[0].split('|')
    const last = out.split('\n').at(-1).split('|')
    return { date: last[0], commit: last[1], subject: first[2] || '', firstDate: first[0] }
  } catch {
    return null
  }
}

/** 取文件开头连续的注释行 */
function headerComment(content) {
  const lines = []
  for (const line of content.split(/\r?\n/)) {
    if (/^\s*--/.test(line)) lines.push(line.replace(/^\s*--\s?/, ''))
    else if (lines.length) break
    else if (line.trim() === '') continue
    else break
  }
  return lines
}

/** 把注释行按 `标签：` 切段 */
function splitSections(lines) {
  const sections = []
  let cur = null
  for (const line of lines) {
    const m = line.match(/^\s*([\u4e00-\u9fa5A-Za-z ]{2,8})[：:]\s*(.*)$/)
    const label = m && SECTION_LABELS.find(l => m[1].trim().startsWith(l))
    if (label) {
      cur = { label, text: (m[2] || '').trim() }
      sections.push(cur)
    } else if (cur) {
      cur.text += (cur.text ? ' ' : '') + line.trim()
    } else if (line.trim()) {
      cur = { label: '说明', text: line.trim() }
      sections.push(cur)
    }
  }
  return sections.map(s => ({ label: s.label, text: s.text.slice(0, 400) }))
}

function mdTitle(file) {
  const md = file.replace(/\.sql$/, '.md')
  if (!fs.existsSync(md)) return ''
  const first = fs.readFileSync(md, 'utf8').split(/\r?\n/).find(l => /^#\s+/.test(l))
  return first ? first.replace(/^#\s+/, '').trim() : ''
}

const entries = []
for (const name of fs.readdirSync(SQL_DIR).filter(f => f.endsWith('.sql')).sort()) {
  const file = path.join(SQL_DIR, name)
  const rel = `sql/${name}`
  const content = fs.readFileSync(file, 'utf8')
  const idMatch = name.match(/^(\d+)-(.+)\.sql$/)
  if (!idMatch) continue

  const sections = splitSections(headerComment(content))
  const log = gitLog(rel)
  const mdHeading = mdTitle(file)

  // 涉及的表与函数：只认显式 DDL / 函数创建，避免正文里普通 select 造成噪音
  const tables = [...new Set([
    ...[...content.matchAll(/(?:create|alter)\s+table\s+(?:if\s+(?:not\s+)?exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)].map(m => m[1]),
    // 索引 / 触发器同样落在具体表上，54 号这类只改索引的脚本靠这条才能识别出表
    ...[...content.matchAll(/create\s+(?:unique\s+)?index[\s\S]{0,120}?\bon\s+(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)].map(m => m[1]),
    ...[...content.matchAll(/create\s+(?:or\s+replace\s+)?trigger[\s\S]{0,120}?\bon\s+(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)].map(m => m[1]),
  ])].sort()
  const functions = [...new Set(
    [...content.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)]
      .map(m => m[1]),
  )].sort()

  entries.push({
    id: idMatch[1],
    file: rel,
    slug: idMatch[2],
    title: (mdHeading || log?.subject || idMatch[2]).replace(/^\d+\s*·\s*/, ''),
    date: log?.date || '',
    commit: log?.commit || '',
    subject: log?.subject || '',
    sections,
    tables,
    functions,
  })
}

// 序号倒序（最新在前），与 /schema 时间线展示顺序一致
entries.sort((a, b) => Number(b.id) - Number(a.id))

fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), entries }, null, 2) + '\n')
console.log(`[schema-history] ${entries.length} 条 → ${path.relative(ROOT, OUT)}`)
console.log(`  有标题 ${entries.filter(e => e.title).length} / 有日期 ${entries.filter(e => e.date).length} / 涉及表 ${entries.filter(e => e.tables.length).length}`)
