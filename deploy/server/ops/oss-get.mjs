#!/usr/bin/env node
// 阿里云 OSS 单对象下载（运维用，配合 oss-put.mjs 做灾备闭环校验）。
//
// 只用 GET：签名规则与 netlify/functions/_lib/oss.mjs 的 V1 实现一致
// （VERB\nContent-MD5\nContent-Type\nDate\n/ bucket / key），GET 不带 Content-Type 故该段为空。
// **不依赖 ListBucket**：key 由调用方指定（本地 daily 文件同名），因此列目录 403 不影响下载。
//
// 用法：node oss-get.mjs <key> <输出文件>
// 环境：OSS_REGION OSS_BUCKET OSS_ACCESS_KEY_ID OSS_ACCESS_KEY_SECRET [OSS_HOST]
// 退出码：0=下载成功并打印 sha256；1=失败；2=参数/配置错误
import crypto from 'node:crypto'
import { writeFile } from 'node:fs/promises'

const [key, out] = process.argv.slice(2)
if (!key || !out) {
  console.error('用法: node oss-get.mjs <key> <输出文件>')
  process.exit(2)
}

const region = process.env.OSS_REGION
const bucket = process.env.OSS_BUCKET
const accessKeyId = process.env.OSS_ACCESS_KEY_ID
const accessKeySecret = process.env.OSS_ACCESS_KEY_SECRET
if (!region || !bucket || !accessKeyId || !accessKeySecret) {
  console.error('缺少 OSS 环境变量：OSS_REGION / OSS_BUCKET / OSS_ACCESS_KEY_ID / OSS_ACCESS_KEY_SECRET')
  process.exit(2)
}
const host = process.env.OSS_HOST || `${bucket}.oss-${region}.aliyuncs.com`
const objectPath = `https://${host}/${encodeURI(key).replace(/%2F/g, '/')}`

function authHeader(method, ct, date) {
  const stringToSign = [method, '', ct || '', date, `/${bucket}/${key}`].join('\n')
  const signature = crypto.createHmac('sha1', accessKeySecret).update(stringToSign, 'utf8').digest('base64')
  return `OSS ${accessKeyId}:${signature}`
}

const date = new Date().toUTCString()
const res = await fetch(objectPath, {
  method: 'GET',
  headers: { Date: date, Authorization: authHeader('GET', '', date) },
})
if (!res.ok) {
  const text = await res.text().catch(() => '')
  console.error(`GET_FAIL HTTP ${res.status} ${text.slice(0, 200)}`)
  process.exit(1)
}
const buf = Buffer.from(await res.arrayBuffer())
await writeFile(out, buf, { mode: 0o600 })
const sha256 = crypto.createHash('sha256').update(buf).digest('hex')
console.log(`GET_OK key=${key} bytes=${buf.length} sha256=${sha256}`)
