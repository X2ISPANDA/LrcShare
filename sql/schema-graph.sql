-- ============================================================================
-- schema-graph · 导出数据库结构与关系的 JSON（供 /schema 数据结构页渲染）
-- ----------------------------------------------------------------------------
-- 背景：数据库文档此前靠手写 sql/*.md，容易过期且无人维护。/schema 页需要一份
--       与库实时一致的结构快照（表 / 列 / 外键 / 索引 / 函数 / 函数引用表）。
-- 为什么改：手写文档会与库漂移；本脚本从系统表直读，永远不会过期。
-- 改了什么：只读查询，不修改任何对象；输出单行 JSON（json_build_object）。
--           函数清单排除扩展自带成员（pg_depend.deptype='e'），否则 pg_trgm 的
--           gtrgm_* / similarity* / word_similarity* 等 34 个扩展函数会混进拓扑。
-- 影响面：deploy.sh 在构建前调用，产物写入 src/data/schema-graph.json，
--         前端 /schema 路由懒加载消费；不参与线上请求链路。
--
-- 用法（服务器）：
--   docker exec -i lrcshare-postgres psql -U postgres -d lrcshare_prod -t -A \
--     -f /opt/lrcshare/app/src/sql/schema-graph.sql > schema-graph.json
--
-- 说明：函数 → 表的依赖通过 prosrc 正则匹配识别（\m 词首边界），
--       只能识别字面出现的表名；动态拼接 SQL 的函数可能漏判，属已知近似。
-- ============================================================================

WITH tbl AS (
  SELECT c.oid, c.relname AS name, n.nspname AS schema
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname IN ('public', 'identity') AND c.relkind = 'r'
),
cols AS (
  SELECT a.attrelid AS oid,
         json_agg(
           json_build_object(
             'name', a.attname,
             'type', format_type(a.atttypid, a.atttypmod),
             'notnull', a.attnotnull,
             'default', pg_get_expr(d.adbin, d.adrelid)
           ) ORDER BY a.attnum
         ) AS columns
    FROM pg_attribute a
    LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
   WHERE a.attnum > 0 AND NOT a.attisdropped
   GROUP BY a.attrelid
),
pk AS (
  SELECT conrelid AS oid, conname, pg_get_constraintdef(oid) AS def
    FROM pg_constraint
   WHERE contype = 'p'
),
fks AS (
  SELECT con.conrelid AS oid,
         con.conname AS name,
         (SELECT t.relname FROM pg_class t WHERE t.oid = con.confrelid) AS ref_table,
         pg_get_constraintdef(con.oid) AS def
    FROM pg_constraint con
   WHERE con.contype = 'f'
),
idx AS (
  SELECT i.indrelid AS oid,
         ic.relname AS name,
         i.indisunique AS is_unique,
         pg_get_indexdef(i.indexrelid) AS def
    FROM pg_index i
    JOIN pg_class ic ON ic.oid = i.indexrelid
),
fn AS (
  SELECT p.proname AS name,
         pg_get_function_identity_arguments(p.oid) AS args,
         pg_get_function_result(p.oid) AS returns,
         CASE p.prokind WHEN 'f' THEN 'function' WHEN 'p' THEN 'procedure' WHEN 'a' THEN 'aggregate' ELSE p.prokind::text END AS kind,
         p.prosrc AS src
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     -- 排除扩展自带函数：它们不是本站业务逻辑，混进拓扑只会淹没真正的业务函数
     AND NOT EXISTS (
       SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e'
     )
)
SELECT json_build_object(
  'generatedAt', now(),
  'database', current_database(),
  'tables', (
    SELECT json_agg(
             json_build_object(
               'name', t.name,
               'schema', t.schema,
               'columns', COALESCE(c.columns, '[]'::json),
               'primaryKey', (SELECT p.def FROM pk p WHERE p.oid = t.oid LIMIT 1),
               'indexes', COALESCE((
                 SELECT json_agg(json_build_object('name', i.name, 'unique', i.is_unique, 'def', i.def) ORDER BY i.name)
                   FROM idx i WHERE i.oid = t.oid
               ), '[]'::json),
               'references', COALESCE((
                 SELECT json_agg(json_build_object('name', f.name, 'table', f.ref_table, 'def', f.def) ORDER BY f.name)
                   FROM fks f WHERE f.oid = t.oid
               ), '[]'::json),
               'referencedBy', COALESCE((
                 SELECT json_agg(json_build_object('name', f.name, 'table', (SELECT tt.relname FROM pg_class tt WHERE tt.oid = f.oid)) ORDER BY f.name)
                   FROM fks f WHERE f.ref_table = t.name
               ), '[]'::json)
             ) ORDER BY t.name
           )
      FROM tbl t LEFT JOIN cols c ON c.oid = t.oid
  ),
  'functions', (
    SELECT json_agg(
             json_build_object(
               'name', f.name,
               'args', f.args,
               'returns', f.returns,
               'kind', f.kind,
               -- 函数引用到的表：prosrc 里以词首边界出现的表名（近似，动态 SQL 可能漏判）
               'tables', COALESCE((
                 SELECT json_agg(tt.name ORDER BY tt.name)
                   FROM tbl tt
                  WHERE f.src ~* ('\m' || tt.name || '\M')
               ), '[]'::json)
             ) ORDER BY f.name
           )
      FROM fn f
  )
);
