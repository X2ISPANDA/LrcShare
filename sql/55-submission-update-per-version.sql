-- 55. 修改申请按「歌词版本」维度排队
--
-- 背景：已发布内容的修改申请现在复用投稿页整包表单（歌名/歌手/专辑/时长/曲目/视频/歌词），
-- 一条申请只覆盖它自己那个歌词版本。同一首歌通常有多个版本（LRC 多语言、TTML 多版本），
-- 作者可能同时申请修改不同版本——原索引 (submitter_account_id, target_song_id) 会把它们
-- 互相挡成 409，与「按版本审批」的业务口径冲突。
--
-- 改为 (submitter_account_id, target_song_id, song_data->>'version_id')：
--   * 同一账号对同一首歌的不同歌词版本，可各有一条待审修改申请；
--   * 同一个歌词版本仍只允许一条待审（并发重复提交照旧返回 409 DUPLICATE_PENDING）。
--   * 历史 content_update 行同样带 song_data.version_id；缺该键的老行在唯一索引里按 NULL 处理，
--     相互不冲突（Postgres 唯一索引默认 NULLS DISTINCT），不会误伤存量数据。

BEGIN;

DROP INDEX IF EXISTS public.uq_submissions_pending_update;

CREATE UNIQUE INDEX uq_submissions_pending_update
  ON public.submissions USING btree (
    submitter_account_id,
    target_song_id,
    ((song_data ->> 'version_id'::text))
  )
  WHERE ((type = 'update'::text) AND (status = 'pending'::text) AND (deleted_at IS NULL));

COMMENT ON INDEX public.uq_submissions_pending_update IS
  '修改申请唯一性：账号 + 目标歌曲 + 歌词版本（song_data.version_id）；同一版本只允许一条待审核申请';

COMMIT;
