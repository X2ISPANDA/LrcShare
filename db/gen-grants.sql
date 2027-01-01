-- ============================================================================
-- 权限基线生成器：从**当前库**导出 public schema 的 GRANT/REVOKE 语句，
-- 输出即 `db/grants.sql` 的主体（不含头部注释）。
--
-- 用法（只读生产库，不会改任何东西）：
--   sudo -n docker exec -i lrcshare-postgres psql -U postgres -d lrcshare_prod \
--     -f /dev/stdin < db/gen-grants.sql > /tmp/grants-body.sql
--   然后把输出追加到 db/grants.sql 的头部注释之后（或整份替换后补回头部）。
--
-- 什么时候要重新生成：新增/删除表、序列、函数，或故意调整了某角色权限。
-- 判断是否漂移：对比 db/grants.sql 与本次输出，有差异就是基线过期。
-- ============================================================================

-- 从生产库导出 public schema 的权限快照（供 db/grants.sql 生成，不在库内保存）
-- 注意：不要在本文件里用 \pset —— 它的确认信息（"Output format is unaligned."）
-- 会被一起重定向进输出文件，混进 db/grants.sql 变成非法 SQL。格式由命令行的 -t -A 控制。

-- 关于 export_schema 的排除（2027-01-01 复核，结论：现在不会造成恢复漂移）：
--   生产实测（lrcshare_prod）proacl 为
--     {=X/postgres, postgres=X/postgres, anon=X/postgres, authenticated=X/postgres, service_role=X/postgres}
--   其中开头的 `=X/postgres` 就是 PUBLIC，等于「CREATE FUNCTION 时不写 ACL」的默认状态；
--   所以基线不写它，恢复后函数重建回默认（PUBLIC 可执行），与生产实际权限仍然相等。
--   排除只为少生成一条无意义的 REVOKE，不是特权豁免：
--   一旦将来在生产收回 export_schema 的 PUBLIC / anon / authenticated 执行权，
--   必须同时删掉下面两处 `proname <> 'export_schema'`，否则基线会与生产漂移。

\echo -- ===== SCHEMA =====
select format('GRANT %s ON SCHEMA public TO %I;', string_agg(p, ', ' order by p), r)
  from unnest(array['anon','authenticated','service_role']) r,
       unnest(array['USAGE','CREATE']) p
 where has_schema_privilege(r, 'public', p)
 group by r
 order by r;

\echo -- ===== TABLES =====
select format('GRANT %s ON TABLE public.%I TO %I;', string_agg(p, ', ' order by p), c.relname, r)
  from pg_class c
  cross join unnest(array['anon','authenticated','service_role']) r
  cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
 where c.relnamespace = 'public'::regnamespace
   and c.relkind = 'r'
   and has_table_privilege(r, c.oid, p)
 group by c.relname, r
 order by c.relname, r;

\echo -- ===== SEQUENCES =====
select format('GRANT %s ON SEQUENCE public.%I TO %I;', string_agg(p, ', ' order by p), c.relname, r)
  from pg_class c
  cross join unnest(array['anon','authenticated','service_role']) r
  cross join unnest(array['USAGE','SELECT','UPDATE']) p
 where c.relnamespace = 'public'::regnamespace
   and c.relkind = 'S'
   and has_sequence_privilege(r, c.oid, p)
 group by c.relname, r
 order by c.relname, r;

\echo -- ===== FUNCTIONS_WITH_EXPLICIT_ACL_REVOKE_PUBLIC =====
select format('REVOKE ALL ON FUNCTION public.%I(%s) FROM PUBLIC;', p.proname, pg_get_function_identity_arguments(p.oid))
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proacl is not null
   and p.proname <> 'export_schema'
 order by p.proname;

\echo -- ===== FUNCTIONS_GRANTS =====
select format('GRANT %s ON FUNCTION public.%I(%s) TO %I;', a.privilege_type, p.proname, pg_get_function_identity_arguments(p.oid), r.rolname)
  from pg_proc p
  cross join lateral aclexplode(p.proacl) a
  join pg_roles r on r.oid = a.grantee
 where p.pronamespace = 'public'::regnamespace
   and p.proacl is not null
   and p.proname <> 'export_schema'
   and r.rolname in ('anon','authenticated','service_role')
 order by p.proname, a.privilege_type;
