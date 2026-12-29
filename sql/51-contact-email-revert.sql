-- 撤销 sql/47：站长公开联系邮箱由 service@lrcshare.com 改回 lrcshare@qq.com
--
-- 起因：service@lrcshare.com 由 Cloudflare Email Routing 收信转发（MX = route*.mx.cloudflare.net），
--       只具备收信能力，不具备发信能力。把它作为发件地址需要 Google Workspace 或第三方发信服务，
--       成本不划算，故整体回退到原有 QQ 邮箱。
--
-- 影响面与 sql/47 严格对称（4 处）：
--   public.articles.about.content
--   public.settings(admin_email)
--   identity.auth_user.contact_value
--   public.contributors_retired_20261222.contact_value
--
-- 明确不改：登录邮箱 identity.auth_user.email、SMTP 发信账号 settings(smtp_user) —— 与 sql/47 口径一致。

BEGIN;

-- 1. 关于页文章：全量替换 + 更新时间戳
UPDATE public.articles
SET content = replace(content, 'service@lrcshare.com', 'lrcshare@qq.com'),
    updated_at = now()
WHERE slug = 'about';

-- 2. admin_email：审核邮件底部联系邮箱 + 新投稿通知收件人
UPDATE public.settings
SET value = 'lrcshare@qq.com'
WHERE key = 'admin_email';

-- 3. 账号公开联系方式：JSON 文本整体替换后转回 jsonb
UPDATE identity.auth_user
SET contact_value = replace(contact_value::text, 'service@lrcshare.com', 'lrcshare@qq.com')::jsonb,
    "updatedAt" = now()
WHERE contact_value::text LIKE '%service@lrcshare.com%';

-- 4. 归档表同步（存在才处理，避免目标库无此表时报错）
DO $$
BEGIN
  IF to_regclass('public.contributors_retired_20261222') IS NOT NULL THEN
    UPDATE public.contributors_retired_20261222
    SET contact_value = replace(contact_value::text, 'service@lrcshare.com', 'lrcshare@qq.com')::jsonb
    WHERE contact_value::text LIKE '%service@lrcshare.com%';
  END IF;
END $$;

-- 后置读回校验：生效位置不得残留 service@ 邮箱，否则整体回滚
DO $$
DECLARE
  n int;
BEGIN
  SELECT (length(content) - length(replace(content, 'service@lrcshare.com', ''))) / length('service@lrcshare.com')
    INTO n FROM public.articles WHERE slug = 'about';
  IF n <> 0 THEN
    RAISE EXCEPTION '读回失败：about 文章仍含 % 处 service@ 邮箱', n;
  END IF;

  SELECT count(*) INTO n FROM public.settings
   WHERE key = 'admin_email' AND value = 'service@lrcshare.com';
  IF n <> 0 THEN
    RAISE EXCEPTION '读回失败：admin_email 未改回 lrcshare@qq.com';
  END IF;

  SELECT count(*) INTO n FROM identity.auth_user
   WHERE contact_value::text LIKE '%service@lrcshare.com%';
  IF n <> 0 THEN
    RAISE EXCEPTION '读回失败：账号 contact_value 仍含 % 条 service@ 邮箱', n;
  END IF;
END $$;

COMMIT;
