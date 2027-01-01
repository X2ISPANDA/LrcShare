// 生成预览环境使用的长期 anon / service_role JWT（10 年）。
// 仅作为 Phase 4 预览地址的密钥；正式切换时重新生成并轮换。
const crypto = require('node:crypto')

const secret = process.env.JWT_SECRET
if (!secret) throw new Error('JWT_SECRET is required')

const now = Math.floor(Date.now() / 1000)
const exp = now + 10 * 365 * 24 * 3600

for (const role of ['anon', 'service_role']) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(
    JSON.stringify({ iss: 'lrcshare-preview', ref: 'lrcshare', role, iat: now, exp }),
  ).toString('base64url')
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${payload}`)
    .digest('base64url')
  console.log(`PREVIEW_${role.toUpperCase()}_JWT=${header}.${payload}.${signature}`)
}
