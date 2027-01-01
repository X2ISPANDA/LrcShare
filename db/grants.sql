-- ============================================================================
-- LrcShare · 权限基线（public schema）
--
-- 背景：`db/export_schema.sql` 只导出表/约束/索引/函数/RLS/触发器，**不导出任何
--   GRANT/REVOKE**；`scripts/db-restore.mjs` 又是 `DROP SCHEMA public CASCADE` +
--   重放快照。结果是恢复出来的库：
--     · 没有 `GRANT USAGE ON SCHEMA public`（连 schema 都进不去）；
--     · 表对 anon / authenticated / service_role 全部无权限；
--     · 函数回到 PostgreSQL 默认的「PUBLIC 可执行」，等于把 27 号、59 号好不容易
--       收回的权限又放回给所有人。
--   与恢复命令是否带 `--no-privileges` 无关：JSON 链和 pg_dump 链都会丢权限。
--   漏掉这一步的表现是「能连库但读不到数据」，而函数反而对所有人开放。
--
-- 为什么改：灾备闭环的最后一环是「恢复后站点真的能用，且权限不比现在宽」。
--   权限不能靠人脑记（31 表 × 3 角色 × 7 种权限 + 86 个函数），必须落成可重放的基线。
--
-- 改了什么：本文件是 **public schema 权限的生产库快照**，只包含 GRANT / REVOKE，
--   不建对象、不改数据；纯追加式（不做全量 REVOKE 重置），可重复执行。
--   与 `db/schema.sql` 平级：一个管结构，一个管权限。
--
-- 影响面：
--   · `scripts/db-restore.mjs` 在重放 schema 之后自动执行本文件（找不到会告警，不静默）；
--   · 《运维手册》7.3 的 `pg_restore` 流程需在本文件之后手工重放（命令见该章节）；
--   · 新增表 / 序列 / 函数，或故意调整某角色权限后，**必须重新生成本文件**，
--     否则下次恢复会缺新对象的授权。生成命令（在服务器上执行，只读生产）：
--
--       # 1) 导出主体到临时文件（-t -A 必须带，gen-grants.sql 内部不动格式）
--       sudo -n docker exec -i lrcshare-postgres psql -U postgres -d lrcshare_prod \
--         -t -A -f /dev/stdin < db/gen-grants.sql > /tmp/grants-body.sql
--       # 2) 保留本文件开头到第一条 `-- =====` 分隔线之间的注释，其余主体替换为导出结果：
--       #    { 头部注释若干行; cat /tmp/grants-body.sql; } > /tmp/grants.new && mv /tmp/grants.new db/grants.sql
--
--   · 本文件只覆盖 public schema。扩展（pgcrypto / uuid-ossp）在生产的 `extensions`
--     schema 里，而 `export_schema()` 生成的 `CREATE EXTENSION` 没带 `WITH SCHEMA`，
--     恢复后会被装进 public 并对 PUBLIC 可执行——这是**恢复保真度的独立缺陷**
--     （不影响站点可用性，只多出扩展函数面），已在 V4_PROGRESS 记为待修。
--   · 本文件不包含 v4 重建库专用的 `sql/30-v4-restore-grants.sql`（那是测试库授权），
--     两者不冲突：30 是给空库批量授权的脚本，本文件是生产实际状态的快照。
--
-- 校验：恢复后对照生产核对（数量应一致，差异即漂移）：
--   select r, count(*) from (
--     select unnest(array['anon','authenticated','service_role']) r, c.relname,
--            unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
--       from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r'
--   ) t where has_table_privilege(r, ('public.'||relname)::regclass, p) group by r order by r;
-- ============================================================================

-- ===== SCHEMA =====
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;
-- ===== TABLES =====
GRANT SELECT ON TABLE public.album_contributors TO anon;
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE public.album_contributors TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.album_contributors TO service_role;
GRANT SELECT ON TABLE public.albums TO anon;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, UPDATE ON TABLE public.albums TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.albums TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.api_keys TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.api_keys TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.api_usage_counters TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.api_usage_log TO service_role;
GRANT SELECT ON TABLE public.articles TO anon;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, UPDATE ON TABLE public.articles TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.articles TO service_role;
GRANT SELECT ON TABLE public.artists TO anon;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, UPDATE ON TABLE public.artists TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.artists TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.banned_ips TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.banned_ips TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.comment_likes TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.comments TO service_role;
GRANT SELECT ON TABLE public.contributors_retired_20261222 TO anon;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, UPDATE ON TABLE public.contributors_retired_20261222 TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.contributors_retired_20261222 TO service_role;
GRANT SELECT ON TABLE public.friend_categories TO anon;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, UPDATE ON TABLE public.friend_categories TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.friend_categories TO service_role;
GRANT SELECT ON TABLE public.friends TO anon;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, UPDATE ON TABLE public.friends TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.friends TO service_role;
GRANT SELECT ON TABLE public.lyric_versions TO anon;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.lyric_versions TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.lyric_versions TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.mail_logs TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.mail_logs TO service_role;
GRANT SELECT ON TABLE public.music_shares TO anon;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.music_shares TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.music_shares TO service_role;
GRANT SELECT ON TABLE public.settings TO anon;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, UPDATE ON TABLE public.settings TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.settings TO service_role;
GRANT SELECT ON TABLE public.song_contributors TO anon;
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE public.song_contributors TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.song_contributors TO service_role;
GRANT SELECT, UPDATE ON TABLE public.song_lyric_doubts TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.song_lyric_doubts TO service_role;
GRANT SELECT ON TABLE public.song_lyric_lines TO anon;
GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE public.song_lyric_lines TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.song_lyric_lines TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.song_secrets TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.song_secrets TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, UPDATE ON TABLE public.songs TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.songs TO service_role;
GRANT SELECT ON TABLE public.sponsors TO anon;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, UPDATE ON TABLE public.sponsors TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.sponsors TO service_role;
GRANT SELECT ON TABLE public.submissions TO anon;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, UPDATE ON TABLE public.submissions TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE public.submissions TO service_role;
-- ===== SEQUENCES =====
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.album_contributors_id_seq TO anon;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.album_contributors_id_seq TO authenticated;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.album_contributors_id_seq TO service_role;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.song_contributors_id_seq TO anon;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.song_contributors_id_seq TO authenticated;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.song_contributors_id_seq TO service_role;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.song_lyric_doubts_id_seq TO anon;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.song_lyric_doubts_id_seq TO authenticated;
GRANT SELECT, UPDATE, USAGE ON SEQUENCE public.song_lyric_doubts_id_seq TO service_role;
-- ===== FUNCTIONS_WITH_EXPLICIT_ACL_REVOKE_PUBLIC =====
REVOKE ALL ON FUNCTION public.admin_search_songs(p_q text, p_lyric_contributor text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_search_songs_count(p_q text, p_lyric_contributor text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.api_usage_daily(p_start date, p_end date, p_key_hash text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.api_usage_detail(p_day date, p_key_hash text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.audit_contributor_orphans() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.check_music_share_dup(p_platform text, p_platform_id text, p_title text, p_artist text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cleanup_api_usage(p_keep_days integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.comment_create(p_thread_path text, p_account_id text, p_content text, p_parent_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.comment_moderate(p_comment_id uuid, p_action text, p_account_id text, p_is_admin boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.comment_toggle_like(p_comment_id uuid, p_account_id text, p_liked boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.consume_api_quota(p_key_hash text, p_ip text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.contributor_avatar_url(p_image text, p_qq_number text, p_email text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.export_identity_schema() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_active_api_key_hashes() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_artist_songs(p_artist_id text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_banned_ips() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_contributor(p_id text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_contributor_options() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_contributor_profiles(ids text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_contributors(limit_count integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_top_artists(limit_count integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gin_extract_query_trgm(text, internal, smallint, internal, internal, internal, internal) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gin_extract_value_trgm(text, internal) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gin_trgm_consistent(internal, smallint, text, integer, internal, internal, internal, internal) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gin_trgm_triconsistent(internal, smallint, text, integer, internal, internal, internal) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gtrgm_compress(internal) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gtrgm_consistent(internal, text, smallint, oid, internal) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gtrgm_decompress(internal) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gtrgm_distance(internal, text, smallint, oid, internal) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gtrgm_in(cstring) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gtrgm_options(internal) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gtrgm_out(gtrgm) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gtrgm_penalty(internal, internal, internal) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gtrgm_picksplit(internal, internal) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gtrgm_same(gtrgm, gtrgm, internal) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gtrgm_union(internal, internal) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.legacy_version_id(p_song_id text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.log_api_usage(p_key_hash text, p_ip text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.lyric_is_credit(p_text text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.lyric_lang_detect(p_text text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.music_shares_set_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.normalize_duration(raw text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.performer_hit(p_song_id text, p_txt text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rebuild_song_lyric_lines(p_song_id text, p_version_id text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.recompute_artist_types(p_artist_ids text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.recompute_song_search_text(p_song_ids text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.resolve_lyric_doubt(p_doubt_id bigint, p_song_id text, p_mode text, p_lang text, p_kind text, p_src_lang text, p_src_kind text, p_src_seq integer, p_time_ms integer, p_text text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_lyric_lines(p_song_id text, p_version_id text, p_rows jsonb, p_langs text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.search_albums_structured(p_name text, p_artist text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.search_songs(p_q text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.search_songs_structured(p_title text, p_artist text, p_artist_arr text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_limit(real) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_lyric_line_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.show_limit() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.show_trgm(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.similarity(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.similarity_dist(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.similarity_op(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.song_artist_exact(p_song_id text, p_tok text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.song_artist_hit(p_song_id text, p_tok text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.song_artist_ids(p_song_id text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.song_has_own_code(p_song_id text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.song_performer_ids(p_song_id text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.song_title_exact(p_title text, p_aliases text[], p_tok text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.song_title_hit(p_title text, p_aliases text[], p_tok text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.song_tok_strong(p_text text, p_tok text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.song_tok_sub(p_text text, p_tok text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.song_token_weight(p_song_id text, p_title text, p_aliases text[], p_tok text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.strict_word_similarity(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.strict_word_similarity_commutator_op(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.strict_word_similarity_dist_commutator_op(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.strict_word_similarity_dist_op(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.strict_word_similarity_op(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.struct_hit(p_song_id text, p_title text, p_aliases text[], p_tokens text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trg_lyric_versions_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trg_sll_default_version() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trg_song_lyric_rebuild() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trg_song_search_text() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_hidden_unlock_code(p_song_id text, p_code text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.word_similarity(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.word_similarity_commutator_op(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.word_similarity_dist_commutator_op(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.word_similarity_dist_op(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.word_similarity_op(text, text) FROM PUBLIC;
-- ===== FUNCTIONS_GRANTS =====
GRANT EXECUTE ON FUNCTION public.admin_search_songs(p_q text, p_lyric_contributor text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_search_songs(p_q text, p_lyric_contributor text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_search_songs_count(p_q text, p_lyric_contributor text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_search_songs_count(p_q text, p_lyric_contributor text) TO service_role;
GRANT EXECUTE ON FUNCTION public.api_usage_daily(p_start date, p_end date, p_key_hash text) TO service_role;
GRANT EXECUTE ON FUNCTION public.api_usage_detail(p_day date, p_key_hash text) TO service_role;
GRANT EXECUTE ON FUNCTION public.audit_contributor_orphans() TO authenticated;
GRANT EXECUTE ON FUNCTION public.audit_contributor_orphans() TO service_role;
GRANT EXECUTE ON FUNCTION public.check_music_share_dup(p_platform text, p_platform_id text, p_title text, p_artist text) TO service_role;
GRANT EXECUTE ON FUNCTION public.check_music_share_dup(p_platform text, p_platform_id text, p_title text, p_artist text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_music_share_dup(p_platform text, p_platform_id text, p_title text, p_artist text) TO anon;
GRANT EXECUTE ON FUNCTION public.cleanup_api_usage(p_keep_days integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.comment_create(p_thread_path text, p_account_id text, p_content text, p_parent_id uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.comment_moderate(p_comment_id uuid, p_action text, p_account_id text, p_is_admin boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.comment_toggle_like(p_comment_id uuid, p_account_id text, p_liked boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_api_quota(p_key_hash text, p_ip text) TO service_role;
GRANT EXECUTE ON FUNCTION public.contributor_avatar_url(p_image text, p_qq_number text, p_email text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.contributor_avatar_url(p_image text, p_qq_number text, p_email text) TO service_role;
GRANT EXECUTE ON FUNCTION public.contributor_avatar_url(p_image text, p_qq_number text, p_email text) TO anon;
GRANT EXECUTE ON FUNCTION public.export_identity_schema() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_active_api_key_hashes() TO anon;
GRANT EXECUTE ON FUNCTION public.get_active_api_key_hashes() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_active_api_key_hashes() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_artist_songs(p_artist_id text) TO anon;
GRANT EXECUTE ON FUNCTION public.get_artist_songs(p_artist_id text) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_artist_songs(p_artist_id text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_banned_ips() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_banned_ips() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_banned_ips() TO anon;
GRANT EXECUTE ON FUNCTION public.get_public_contributor(p_id text) TO anon;
GRANT EXECUTE ON FUNCTION public.get_public_contributor(p_id text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_contributor(p_id text) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_public_contributor_options() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_contributor_options() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_public_contributor_options() TO anon;
GRANT EXECUTE ON FUNCTION public.get_public_contributor_profiles(ids text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_public_contributor_profiles(ids text[]) TO anon;
GRANT EXECUTE ON FUNCTION public.get_public_contributor_profiles(ids text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_contributors(limit_count integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_contributors(limit_count integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_public_contributors(limit_count integer) TO anon;
GRANT EXECUTE ON FUNCTION public.get_top_artists(limit_count integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_top_artists(limit_count integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_top_artists(limit_count integer) TO anon;
GRANT EXECUTE ON FUNCTION public.gin_extract_query_trgm(text, internal, smallint, internal, internal, internal, internal) TO service_role;
GRANT EXECUTE ON FUNCTION public.gin_extract_query_trgm(text, internal, smallint, internal, internal, internal, internal) TO anon;
GRANT EXECUTE ON FUNCTION public.gin_extract_query_trgm(text, internal, smallint, internal, internal, internal, internal) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gin_extract_value_trgm(text, internal) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gin_extract_value_trgm(text, internal) TO anon;
GRANT EXECUTE ON FUNCTION public.gin_extract_value_trgm(text, internal) TO service_role;
GRANT EXECUTE ON FUNCTION public.gin_trgm_consistent(internal, smallint, text, integer, internal, internal, internal, internal) TO anon;
GRANT EXECUTE ON FUNCTION public.gin_trgm_consistent(internal, smallint, text, integer, internal, internal, internal, internal) TO service_role;
GRANT EXECUTE ON FUNCTION public.gin_trgm_consistent(internal, smallint, text, integer, internal, internal, internal, internal) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gin_trgm_triconsistent(internal, smallint, text, integer, internal, internal, internal) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gin_trgm_triconsistent(internal, smallint, text, integer, internal, internal, internal) TO anon;
GRANT EXECUTE ON FUNCTION public.gin_trgm_triconsistent(internal, smallint, text, integer, internal, internal, internal) TO service_role;
GRANT EXECUTE ON FUNCTION public.gtrgm_compress(internal) TO anon;
GRANT EXECUTE ON FUNCTION public.gtrgm_compress(internal) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gtrgm_compress(internal) TO service_role;
GRANT EXECUTE ON FUNCTION public.gtrgm_consistent(internal, text, smallint, oid, internal) TO anon;
GRANT EXECUTE ON FUNCTION public.gtrgm_consistent(internal, text, smallint, oid, internal) TO service_role;
GRANT EXECUTE ON FUNCTION public.gtrgm_consistent(internal, text, smallint, oid, internal) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gtrgm_decompress(internal) TO service_role;
GRANT EXECUTE ON FUNCTION public.gtrgm_decompress(internal) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gtrgm_decompress(internal) TO anon;
GRANT EXECUTE ON FUNCTION public.gtrgm_distance(internal, text, smallint, oid, internal) TO anon;
GRANT EXECUTE ON FUNCTION public.gtrgm_distance(internal, text, smallint, oid, internal) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gtrgm_distance(internal, text, smallint, oid, internal) TO service_role;
GRANT EXECUTE ON FUNCTION public.gtrgm_in(cstring) TO anon;
GRANT EXECUTE ON FUNCTION public.gtrgm_in(cstring) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gtrgm_in(cstring) TO service_role;
GRANT EXECUTE ON FUNCTION public.gtrgm_options(internal) TO service_role;
GRANT EXECUTE ON FUNCTION public.gtrgm_options(internal) TO anon;
GRANT EXECUTE ON FUNCTION public.gtrgm_options(internal) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gtrgm_out(gtrgm) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gtrgm_out(gtrgm) TO anon;
GRANT EXECUTE ON FUNCTION public.gtrgm_out(gtrgm) TO service_role;
GRANT EXECUTE ON FUNCTION public.gtrgm_penalty(internal, internal, internal) TO service_role;
GRANT EXECUTE ON FUNCTION public.gtrgm_penalty(internal, internal, internal) TO anon;
GRANT EXECUTE ON FUNCTION public.gtrgm_penalty(internal, internal, internal) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gtrgm_picksplit(internal, internal) TO anon;
GRANT EXECUTE ON FUNCTION public.gtrgm_picksplit(internal, internal) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gtrgm_picksplit(internal, internal) TO service_role;
GRANT EXECUTE ON FUNCTION public.gtrgm_same(gtrgm, gtrgm, internal) TO service_role;
GRANT EXECUTE ON FUNCTION public.gtrgm_same(gtrgm, gtrgm, internal) TO anon;
GRANT EXECUTE ON FUNCTION public.gtrgm_same(gtrgm, gtrgm, internal) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gtrgm_union(internal, internal) TO service_role;
GRANT EXECUTE ON FUNCTION public.gtrgm_union(internal, internal) TO anon;
GRANT EXECUTE ON FUNCTION public.gtrgm_union(internal, internal) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.legacy_version_id(p_song_id text) TO anon;
GRANT EXECUTE ON FUNCTION public.legacy_version_id(p_song_id text) TO service_role;
GRANT EXECUTE ON FUNCTION public.legacy_version_id(p_song_id text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_api_usage(p_key_hash text, p_ip text) TO service_role;
GRANT EXECUTE ON FUNCTION public.lyric_is_credit(p_text text) TO anon;
GRANT EXECUTE ON FUNCTION public.lyric_is_credit(p_text text) TO service_role;
GRANT EXECUTE ON FUNCTION public.lyric_is_credit(p_text text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lyric_lang_detect(p_text text) TO service_role;
GRANT EXECUTE ON FUNCTION public.lyric_lang_detect(p_text text) TO anon;
GRANT EXECUTE ON FUNCTION public.lyric_lang_detect(p_text text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.music_shares_set_updated_at() TO service_role;
GRANT EXECUTE ON FUNCTION public.music_shares_set_updated_at() TO authenticated;
GRANT EXECUTE ON FUNCTION public.normalize_duration(raw text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.normalize_duration(raw text) TO anon;
GRANT EXECUTE ON FUNCTION public.normalize_duration(raw text) TO service_role;
GRANT EXECUTE ON FUNCTION public.performer_hit(p_song_id text, p_txt text) TO service_role;
GRANT EXECUTE ON FUNCTION public.performer_hit(p_song_id text, p_txt text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.performer_hit(p_song_id text, p_txt text) TO anon;
GRANT EXECUTE ON FUNCTION public.rebuild_song_lyric_lines(p_song_id text, p_version_id text) TO service_role;
GRANT EXECUTE ON FUNCTION public.recompute_artist_types(p_artist_ids text[]) TO anon;
GRANT EXECUTE ON FUNCTION public.recompute_artist_types(p_artist_ids text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.recompute_artist_types(p_artist_ids text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.recompute_song_search_text(p_song_ids text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.recompute_song_search_text(p_song_ids text[]) TO anon;
GRANT EXECUTE ON FUNCTION public.recompute_song_search_text(p_song_ids text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_lyric_doubt(p_doubt_id bigint, p_song_id text, p_mode text, p_lang text, p_kind text, p_src_lang text, p_src_kind text, p_src_seq integer, p_time_ms integer, p_text text) TO service_role;
GRANT EXECUTE ON FUNCTION public.save_lyric_lines(p_song_id text, p_version_id text, p_rows jsonb, p_langs text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.search_albums_structured(p_name text, p_artist text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_albums_structured(p_name text, p_artist text) TO anon;
GRANT EXECUTE ON FUNCTION public.search_albums_structured(p_name text, p_artist text) TO service_role;
GRANT EXECUTE ON FUNCTION public.search_songs(p_q text) TO anon;
GRANT EXECUTE ON FUNCTION public.search_songs(p_q text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_songs(p_q text) TO service_role;
GRANT EXECUTE ON FUNCTION public.search_songs_structured(p_title text, p_artist text, p_artist_arr text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_songs_structured(p_title text, p_artist text, p_artist_arr text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.search_songs_structured(p_title text, p_artist text, p_artist_arr text[]) TO anon;
GRANT EXECUTE ON FUNCTION public.set_limit(real) TO anon;
GRANT EXECUTE ON FUNCTION public.set_limit(real) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_limit(real) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_lyric_line_updated_at() TO anon;
GRANT EXECUTE ON FUNCTION public.set_lyric_line_updated_at() TO service_role;
GRANT EXECUTE ON FUNCTION public.set_lyric_line_updated_at() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_updated_at() TO service_role;
GRANT EXECUTE ON FUNCTION public.set_updated_at() TO anon;
GRANT EXECUTE ON FUNCTION public.set_updated_at() TO authenticated;
GRANT EXECUTE ON FUNCTION public.show_limit() TO service_role;
GRANT EXECUTE ON FUNCTION public.show_limit() TO anon;
GRANT EXECUTE ON FUNCTION public.show_limit() TO authenticated;
GRANT EXECUTE ON FUNCTION public.show_trgm(text) TO anon;
GRANT EXECUTE ON FUNCTION public.show_trgm(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.show_trgm(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.similarity(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.similarity(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.similarity(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.similarity_dist(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.similarity_dist(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.similarity_dist(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.similarity_op(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.similarity_op(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.similarity_op(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.song_artist_exact(p_song_id text, p_tok text) TO service_role;
GRANT EXECUTE ON FUNCTION public.song_artist_exact(p_song_id text, p_tok text) TO anon;
GRANT EXECUTE ON FUNCTION public.song_artist_exact(p_song_id text, p_tok text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.song_artist_hit(p_song_id text, p_tok text) TO anon;
GRANT EXECUTE ON FUNCTION public.song_artist_hit(p_song_id text, p_tok text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.song_artist_hit(p_song_id text, p_tok text) TO service_role;
GRANT EXECUTE ON FUNCTION public.song_artist_ids(p_song_id text) TO service_role;
GRANT EXECUTE ON FUNCTION public.song_artist_ids(p_song_id text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.song_artist_ids(p_song_id text) TO anon;
GRANT EXECUTE ON FUNCTION public.song_has_own_code(p_song_id text) TO anon;
GRANT EXECUTE ON FUNCTION public.song_has_own_code(p_song_id text) TO service_role;
GRANT EXECUTE ON FUNCTION public.song_has_own_code(p_song_id text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.song_performer_ids(p_song_id text) TO service_role;
GRANT EXECUTE ON FUNCTION public.song_performer_ids(p_song_id text) TO anon;
GRANT EXECUTE ON FUNCTION public.song_performer_ids(p_song_id text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.song_title_exact(p_title text, p_aliases text[], p_tok text) TO service_role;
GRANT EXECUTE ON FUNCTION public.song_title_exact(p_title text, p_aliases text[], p_tok text) TO anon;
GRANT EXECUTE ON FUNCTION public.song_title_exact(p_title text, p_aliases text[], p_tok text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.song_title_hit(p_title text, p_aliases text[], p_tok text) TO anon;
GRANT EXECUTE ON FUNCTION public.song_title_hit(p_title text, p_aliases text[], p_tok text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.song_title_hit(p_title text, p_aliases text[], p_tok text) TO service_role;
GRANT EXECUTE ON FUNCTION public.song_tok_strong(p_text text, p_tok text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.song_tok_strong(p_text text, p_tok text) TO anon;
GRANT EXECUTE ON FUNCTION public.song_tok_strong(p_text text, p_tok text) TO service_role;
GRANT EXECUTE ON FUNCTION public.song_tok_sub(p_text text, p_tok text) TO service_role;
GRANT EXECUTE ON FUNCTION public.song_tok_sub(p_text text, p_tok text) TO anon;
GRANT EXECUTE ON FUNCTION public.song_tok_sub(p_text text, p_tok text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.song_token_weight(p_song_id text, p_title text, p_aliases text[], p_tok text) TO service_role;
GRANT EXECUTE ON FUNCTION public.song_token_weight(p_song_id text, p_title text, p_aliases text[], p_tok text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.song_token_weight(p_song_id text, p_title text, p_aliases text[], p_tok text) TO anon;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity_commutator_op(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity_commutator_op(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity_commutator_op(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity_dist_commutator_op(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity_dist_commutator_op(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity_dist_commutator_op(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity_dist_op(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity_dist_op(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity_dist_op(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity_op(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity_op(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.strict_word_similarity_op(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.struct_hit(p_song_id text, p_title text, p_aliases text[], p_tokens text[]) TO anon;
GRANT EXECUTE ON FUNCTION public.struct_hit(p_song_id text, p_title text, p_aliases text[], p_tokens text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.struct_hit(p_song_id text, p_title text, p_aliases text[], p_tokens text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.trg_lyric_versions_updated_at() TO anon;
GRANT EXECUTE ON FUNCTION public.trg_lyric_versions_updated_at() TO authenticated;
GRANT EXECUTE ON FUNCTION public.trg_lyric_versions_updated_at() TO service_role;
GRANT EXECUTE ON FUNCTION public.trg_sll_default_version() TO service_role;
GRANT EXECUTE ON FUNCTION public.trg_sll_default_version() TO anon;
GRANT EXECUTE ON FUNCTION public.trg_sll_default_version() TO authenticated;
GRANT EXECUTE ON FUNCTION public.trg_song_lyric_rebuild() TO anon;
GRANT EXECUTE ON FUNCTION public.trg_song_lyric_rebuild() TO authenticated;
GRANT EXECUTE ON FUNCTION public.trg_song_lyric_rebuild() TO service_role;
GRANT EXECUTE ON FUNCTION public.trg_song_search_text() TO authenticated;
GRANT EXECUTE ON FUNCTION public.trg_song_search_text() TO anon;
GRANT EXECUTE ON FUNCTION public.trg_song_search_text() TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_hidden_unlock_code(p_song_id text, p_code text) TO anon;
GRANT EXECUTE ON FUNCTION public.verify_hidden_unlock_code(p_song_id text, p_code text) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_hidden_unlock_code(p_song_id text, p_code text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.word_similarity(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.word_similarity(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.word_similarity(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.word_similarity_commutator_op(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.word_similarity_commutator_op(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.word_similarity_commutator_op(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.word_similarity_dist_commutator_op(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.word_similarity_dist_commutator_op(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.word_similarity_dist_commutator_op(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.word_similarity_dist_op(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.word_similarity_dist_op(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.word_similarity_dist_op(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.word_similarity_op(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.word_similarity_op(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.word_similarity_op(text, text) TO service_role;
