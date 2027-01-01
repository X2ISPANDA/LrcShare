#!/usr/bin/env node
// 阿里云 OSS 单对象上传/校验（运维独立脚本，供 backup-db.sh 每日异地副本使用）。
//
// 为什么不用 ossutil：服务器上不额外装 CLI；签名规则直接沿用
// netlify/functions/_lib/oss.mjs 的 V1 实现（VERB\nContent-MD5\nContent-Type\nDate\n/ bucket / key）。
// 只用 PUT + HEAD：既有 RAM 策略只授了写对象，**不依赖 ListBucket**（列目录会 403）。
//
// 用法：node oss-put.mjs <key> <本地文件> [content-type] [期望md5]
// 环境：OSS_REGION OSS_BUCKET OSS_ACCESS_KEY_ID OSS_ACCESS_KEY_SECRET [OSS_HOST]
// 退出码：0=上传且 HEAD 校验成功；1=失败（含内容与期望 md5 不一致）；2=参数/配置错误
import crypto from 'node:crypto'
import { readFile } from 'node:fs/promises'

const [key, file, contentType = 'application/octet-stream', expectMd5 = ''] = process.argv.slice(2)
if (!key || !file) {
  console.error('用法: node oss-put.mjs <key> <文件> [content-type]')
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

const body = await readFile(file)

let putOk = false
for (let attempt = 1; attempt <= 3 && !putOk; attempt += 1) {
  const date = new Date().toUTCString()
  const res = await fetch(objectPath, {
    method: 'PUT',
    headers: { 'Content-Type': contentType, Date: date, Authorization: authHeader('PUT', contentType, date) },
    body,
  })
  if (res.ok) {
    console.log(`PUT_OK key=${key} bytes=${body.byteLength} attempt=${attempt}`)
    putOk = true
  } else {
    const text = await res.text().catch(() => '')
    console.error(`PUT_FAIL HTTP ${res.status} attempt=${attempt} ${text.slice(0, 200)}`)
    if (attempt < 3) await new Promise(r => setTimeout(r, 3000))
  }
}
if (!putOk) process.exit(1)

// HEAD 回读校验：证明对象真的在桶里（同 key 覆盖写入，幂等）
const headDate = new Date().toUTCString()
const head = await fetch(objectPath, {
  method: 'HEAD',
  headers: { Date: headDate, Authorization: authHeader('HEAD', '', headDate) },
})
if (head.status !== 200) {
  console.error(`HEAD_FAIL HTTP ${head.status}`)
  process.exit(1)
}
// ETag 对单次 PUT 的对象就是内容 MD5；与本地算出的 md5 比对，能立刻发现
// 「传上来的不是这个文件」这类静默偏差（曾经出现过一次，无法用长度区分）。
const etag = (head.headers.get('etag') || '').replace(/"/g, '').toLowerCase()
const localMd5 = crypto.createHash('md5').update(body).digest('hex')
console.log(`HEAD_OK key=${key} content-length=${head.headers.get('content-length')} etag=${etag} local_md5=${localMd5}`)
if (expectMd5) {
  const expect = expectMd5.replace(/"/g, '').toLowerCase()
  if (etag !== expect || localMd5 !== expect) {
    console.error(`MD5_MISMATCH 期望 ${expect} 远端 ${etag} 本地 ${localMd5}`)
    process.exit(1)
  }
}
