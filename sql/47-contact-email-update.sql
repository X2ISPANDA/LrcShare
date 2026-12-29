-- =============================================================================
-- 47-contact-email-update.sql
-- 全站联系邮箱更换：lrcshare@qq.com → service@lrcshare.com（数据层）
--
-- 改动范围（4 处）：
--   1. public.articles                       关于页文章 content（4 处：邮件投稿 / 帮忙制作 / 联系我们 / 侵权投诉）
--   2. public.settings                       admin_email（审核邮件底部联系邮箱 + 新投稿通知收件人）
--   3. identity.auth_user                    contact_value 公开联系方式（实测仅 ct_owner 命中，全表扫描防漏）
--   4. public.contributors_retired_20261222  归档表 contact_value（同步替换，防止将来恢复/回滚时旧邮箱回流）
--
-- 明确不改：
--   - settings.smtp_user / Netlify 环境变量 AUTH_SMTP_USER / AUTH_SMTP_FROM（SMTP 发信账号凭据，改了发不出邮件）
--   - identity.auth_user.email（各账号登录邮箱，账号身份，非联系方式）
--   - submissions（实测 0 处命中）
--
-- 执行方式：单事务，全选一次性执行；内置前置检查与后置读回校验，任一失败抛异常整体回滚。
-- 执行后：主站需重新部署（SSG 预渲染内嵌 DB 数据），API 文档站需重新构建发布。
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 前置检查：确认连接的是正确生产库，且数据处于预期变更前状态
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  n int;
BEGIN
  -- about 文章：恰好 1 行
  SELECT count(*) INTO n FROM public.articles WHERE slug = 'about';
  IF n <> 1 THEN
    RAISE EXCEPTION '前置检查失败：slug=about 的文章应为 1 行，实际 %', n;
  END IF;

  -- about 文章：旧邮箱恰好出现 4 次，新邮箱尚未出现
  SELECT (length(content) - length(replace(content, 'lrcshare@qq.com', ''))) / length('lrcshare@qq.com')
    INTO n FROM public.articles WHERE slug = 'about';
  IF n <> 4 THEN
    RAISE EXCEPTION '前置检查失败：about 文章旧邮箱应出现 4 次，实际 %（可能已执行过本脚本）', n;
  END IF;

  SELECT (length(content) - length(replace(content, 'service@lrcshare.com', ''))) / length('service@lrcshare.com')
    INTO n FROM public.articles WHERE slug = 'about';
  IF n <> 0 THEN
    RAISE EXCEPTION '前置检查失败：about 文章已存在 % 处新邮箱，与预期不符', n;
  END IF;

  -- admin_email：存在且当前为旧邮箱
  IF NOT EXISTS (SELECT 1 FROM public.settings WHERE key = 'admin_email' AND value = 'lrcshare@qq.com') THEN
    RAISE EXCEPTION '前置检查失败：settings.admin_email 缺失或不是 lrcshare@qq.com（可能已执行过本脚本）';
  END IF;

  -- 账号表 / 归档表：至少各有 1 行联系方式含旧邮箱（预期为 ct_owner）
  SELECT count(*) INTO n FROM identity.auth_user WHERE contact_value::text LIKE '%lrcshare@qq.com%';
  IF n = 0 THEN
    RAISE EXCEPTION '前置检查失败：identity.auth_user 未找到含旧邮箱的 contact_value，请确认目标库';
  END IF;

  SELECT count(*) INTO n FROM public.contributors_retired_20261222 WHERE contact_value::text LIKE '%lrcshare@qq.com%';
  IF n = 0 THEN
    RAISE EXCEPTION '前置检查失败：归档表未找到含旧邮箱的 contact_value，请确认目标库';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 1. 关于页文章：全量替换 + 更新时间戳
-- ---------------------------------------------------------------------------
UPDATE public.articles
SET content = replace(content, 'lrcshare@qq.com', 'service@lrcshare.com'),
    updated_at = now()
WHERE slug = 'about';

-- ---------------------------------------------------------------------------
-- 2. admin_email：审核邮件底部联系邮箱 + 新投稿通知收件人
-- ---------------------------------------------------------------------------
UPDATE public.settings
SET value = 'service@lrcshare.com'
WHERE key = 'admin_email';

-- ---------------------------------------------------------------------------
-- 3. 账号公开联系方式：JSON 文本整体替换后转回 jsonb（覆盖任意键，不止 email 键）
--    仅改 contact_value 与 updatedAt，不触碰 email（登录邮箱）及其他任何列
-- ---------------------------------------------------------------------------
UPDATE identity.auth_user
SET contact_value = replace(contact_value::text, 'lrcshare@qq.com', 'service@lrcshare.com')::jsonb,
    "updatedAt" = now()
WHERE contact_value::text LIKE '%lrcshare@qq.com%';

-- ---------------------------------------------------------------------------
-- 4. 归档表同步（前台不读取；防止将来恢复/回滚时旧邮箱回流）
-- ---------------------------------------------------------------------------
UPDATE public.contributors_retired_20261222
SET contact_value = replace(contact_value::text, 'lrcshare@qq.com', 'service@lrcshare.com')::jsonb
WHERE contact_value::text LIKE '%lrcshare@qq.com%';

-- ---------------------------------------------------------------------------
-- 后置读回校验：任一项不达标即抛异常，事务整体回滚
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  n int;
  v text;
BEGIN
  -- about：旧邮箱 0 处、新邮箱 4 处
  SELECT (length(content) - length(replace(content, 'lrcshare@qq.com', ''))) / length('lrcshare@qq.com')
    INTO n FROM public.articles WHERE slug = 'about';
  IF n <> 0 THEN
    RAISE EXCEPTION '读回失败：about 文章仍含旧邮箱 % 处', n;
  END IF;

  SELECT (length(content) - length(replace(content, 'service@lrcshare.com', ''))) / length('service@lrcshare.com')
    INTO n FROM public.articles WHERE slug = 'about';
  IF n <> 4 THEN
    RAISE EXCEPTION '读回失败：about 文章新邮箱应为 4 处，实际 %', n;
  END IF;

  -- admin_email
  SELECT value INTO v FROM public.settings WHERE key = 'admin_email';
  IF v IS DISTINCT FROM 'service@lrcshare.com' THEN
    RAISE EXCEPTION '读回失败：settings.admin_email = %', v;
  END IF;

  -- 账号表：全表旧邮箱 0 行；ct_owner 的 email 键为新邮箱
  SELECT count(*) INTO n FROM identity.auth_user WHERE contact_value::text LIKE '%lrcshare@qq.com%';
  IF n <> 0 THEN
    RAISE EXCEPTION '读回失败：identity.auth_user 仍有 % 行含旧邮箱', n;
  END IF;

  SELECT contact_value->>'email' INTO v FROM identity.auth_user WHERE id = 'ct_owner';
  IF v IS DISTINCT FROM 'service@lrcshare.com' THEN
    RAISE EXCEPTION '读回失败：ct_owner contact_value.email = %', v;
  END IF;

  -- 归档表：全表旧邮箱 0 行
  SELECT count(*) INTO n FROM public.contributors_retired_20261222 WHERE contact_value::text LIKE '%lrcshare@qq.com%';
  IF n <> 0 THEN
    RAISE EXCEPTION '读回失败：归档表仍有 % 行含旧邮箱', n;
  END IF;
END $$;

COMMIT;

-- ---------------------------------------------------------------------------
-- 执行结果摘要（只读，事务外；预期：admin_email 与 owner_contact_email 均为新邮箱，三个 remaining 均为 0）
-- ---------------------------------------------------------------------------
SELECT
  (SELECT value FROM public.settings WHERE key = 'admin_email')                          AS admin_email,
  (SELECT contact_value->>'email' FROM identity.auth_user WHERE id = 'ct_owner')         AS owner_contact_email,
  (SELECT count(*) FROM public.articles WHERE slug = 'about' AND content LIKE '%lrcshare@qq.com%')        AS about_old_remaining,
  (SELECT count(*) FROM identity.auth_user WHERE contact_value::text LIKE '%lrcshare@qq.com%')            AS auth_user_old_remaining,
  (SELECT count(*) FROM public.contributors_retired_20261222 WHERE contact_value::text LIKE '%lrcshare@qq.com%') AS retired_old_remaining;
