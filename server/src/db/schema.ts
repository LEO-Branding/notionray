export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS documents (
  name text PRIMARY KEY,
  data bytea NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS api_keys (
  username text NOT NULL,
  id text NOT NULL,
  hash text NOT NULL,
  label text NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (username, id)
);
CREATE TABLE IF NOT EXISTS files (
  id text PRIMARY KEY,
  owner text NOT NULL,
  mime text NOT NULL,
  name text NOT NULL,
  size integer NOT NULL,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS files_owner_idx ON files (owner);
ALTER TABLE files ADD COLUMN IF NOT EXISTS sha256 text;
ALTER TABLE files ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS files_owner_sha_idx ON files (owner, sha256);
CREATE TABLE IF NOT EXISTS file_refs (
  file_id    text NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  owner      text NOT NULL,
  page_id    text NOT NULL,
  video_id   text,
  giong      text,
  task_id    text,
  nguon      text NOT NULL CHECK (nguon IN ('xong', 'quet', 'backfill')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (file_id, page_id)
);
CREATE INDEX IF NOT EXISTS file_refs_page_idx ON file_refs (owner, page_id);
CREATE INDEX IF NOT EXISTS file_refs_task_idx ON file_refs (task_id);
-- Shared dub store: fingerprint of the subtitle table a dubtrack was built from.
ALTER TABLE file_refs ADD COLUMN IF NOT EXISTS bang_hash text;
CREATE INDEX IF NOT EXISTS file_refs_kho_idx ON file_refs (owner, video_id, giong, bang_hash) WHERE bang_hash IS NOT NULL;
CREATE TABLE IF NOT EXISTS gc_moc (ten text PRIMARY KEY, moc timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS snapshots (
  id bigserial PRIMARY KEY,
  doc_name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('hourly', 'daily')),
  name text NOT NULL,
  taken_at timestamptz NOT NULL DEFAULT now(),
  data bytea NOT NULL,
  UNIQUE (doc_name, kind, name)
);
CREATE TABLE IF NOT EXISTS public_links (
  slug        text PRIMARY KEY,
  doc_name    text NOT NULL UNIQUE,
  owner       text NOT NULL,
  title       text NOT NULL,
  icon        text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS public_links_owner_idx ON public_links (owner);
CREATE TABLE IF NOT EXISTS ai_su_dung (
  ngay date PRIMARY KEY,
  input_tokens bigint NOT NULL DEFAULT 0,
  output_tokens bigint NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS agent_tasks (
  id text PRIMARY KEY,
  username text NOT NULL,
  loai text NOT NULL,
  page_id text NOT NULL,
  prompt text NOT NULL,
  trang_thai text NOT NULL CHECK (trang_thai IN ('cho', 'dang_chay', 'xong', 'loi')),
  loi text,
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  done_at timestamptz
);
CREATE INDEX IF NOT EXISTS agent_tasks_trang_thai_idx ON agent_tasks (username, trang_thai);
ALTER TABLE agent_tasks ADD COLUMN IF NOT EXISTS du_lieu jsonb;
ALTER TABLE agent_tasks ADD COLUMN IF NOT EXISTS bang_hash text;
ALTER TABLE agent_tasks ADD COLUMN IF NOT EXISTS dung_lai_tu text;
ALTER TABLE agent_tasks ADD COLUMN IF NOT EXISTS webhook_gui_luc timestamptz;
ALTER TABLE agent_tasks ADD COLUMN IF NOT EXISTS webhook_lan_thu int NOT NULL DEFAULT 0;
ALTER TABLE agent_tasks ADD COLUMN IF NOT EXISTS webhook_ky_luc bigint;
ALTER TABLE agent_tasks ADD COLUMN IF NOT EXISTS webhook_loi text;
ALTER TABLE agent_tasks ADD COLUMN IF NOT EXISTS ket_qua_tam jsonb;
CREATE TABLE IF NOT EXISTS nguoi_dung (
  id text PRIMARY KEY,
  email text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'user')),
  tao_luc timestamptz NOT NULL,
  dang_nhap_cuoi timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS sso_jti (
  jti text PRIMARY KEY,
  het_han timestamptz NOT NULL
);
ALTER TABLE public_links ADD COLUMN IF NOT EXISTS che_do text NOT NULL DEFAULT 'trang';
ALTER TABLE public_links ADD COLUMN IF NOT EXISTS yeu_cau_danh_tinh boolean NOT NULL DEFAULT false;
ALTER TABLE public_links ADD COLUMN IF NOT EXISTS dong_nhan boolean NOT NULL DEFAULT false;
-- Không CHECK giá trị che_do ở đây: ALTER TABLE ... ADD CONSTRAINT không idempotent
-- trong Postgres (chạy lại SCHEMA_SQL lần hai sẽ ném lỗi trùng tên ràng buộc).
-- Ràng buộc giá trị nằm ở tầng TS (kiểu CheDoLink) + route chỉ nhận 'trang'|'form'.
CREATE TABLE IF NOT EXISTS form_phan_hoi (
  id text PRIMARY KEY,
  doc_name text NOT NULL,
  owner text NOT NULL,
  ten text,
  email text,
  cau_hoi jsonb NOT NULL,
  tra_loi jsonb NOT NULL,
  nop_luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS form_phan_hoi_owner_doc_idx ON form_phan_hoi (owner, doc_name, nop_luc DESC);
-- F2: user SSO đã nộp (NULL với khách vãng lai / hàng cũ) + phạm vi của link LÚC NỘP (snapshot, như cau_hoi).
ALTER TABLE form_phan_hoi ADD COLUMN IF NOT EXISTS nguoi_dung_id text;
ALTER TABLE form_phan_hoi ADD COLUMN IF NOT EXISTS pham_vi_luc_nop text NOT NULL DEFAULT 'cong_khai';
-- Mỗi người nộp MỘT lần chỉ khi form đích danh — chặn ở DB bằng unique index (trần theo form thì cứng bằng advisory lock trong insertPhanHoi).
CREATE UNIQUE INDEX IF NOT EXISTS form_phan_hoi_mot_lan_idx
  ON form_phan_hoi (doc_name, nguoi_dung_id)
  WHERE nguoi_dung_id IS NOT NULL AND pham_vi_luc_nop = 'dich_danh';
-- F4 thông báo: công tắc theo form + mốc Telegram đã gửi tới.
-- DEFAULT now() cho cả hàng cũ lẫn link mới: không dội phản hồi có trước lúc bật.
ALTER TABLE public_links ADD COLUMN IF NOT EXISTS thong_bao boolean NOT NULL DEFAULT true;
ALTER TABLE public_links ADD COLUMN IF NOT EXISTS thong_bao_gui_luc timestamptz NOT NULL DEFAULT now();
-- F2 chia sẻ đích danh. Không CHECK (cùng lý do che_do), kiểm ở TS; giá trị lạ → coi là dich_danh.
ALTER TABLE public_links ADD COLUMN IF NOT EXISTS pham_vi text NOT NULL DEFAULT 'cong_khai';
-- Danh sách email được mời theo link. email lưu lowercase + trim. Không FK (khuôn hiện tại), xoá link → DELETE cùng transaction.
CREATE TABLE IF NOT EXISTS chia_se_dich_danh (
  doc_name text NOT NULL,
  email text NOT NULL,
  -- Vị trí trong mảng lúc PUT (unnest WITH ORDINALITY). KHÔNG dựa vào moi_luc để
  -- giữ thứ tự: now() = transaction_timestamp() cố định suốt transaction nên mọi
  -- hàng cùng một lượt PUT nhận đúng MỘT mốc.
  thu_tu integer NOT NULL DEFAULT 0,
  moi_luc timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (doc_name, email)
);
CREATE INDEX IF NOT EXISTS chia_se_dich_danh_email_idx ON chia_se_dich_danh (email);
-- chat_id theo USER, bảng riêng: có owner không có hàng nguoi_dung (key cấp trước SSO, tran.ts).
CREATE TABLE IF NOT EXISTS thong_bao_telegram (
  owner text PRIMARY KEY,
  chat_id text NOT NULL,
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);
-- Mốc "đã xem" theo user+form; không có hàng = chưa xem gì.
CREATE TABLE IF NOT EXISTS form_da_xem (
  owner text NOT NULL,
  doc_name text NOT NULL,
  xem_luc timestamptz NOT NULL,
  PRIMARY KEY (owner, doc_name)
);
-- Device-login mailbox: a row lives at most
-- 10 minutes (+ GIA_HAN_DUYET_MS once approved); the issued key is stored only
-- between approve and the first poll. That poll nulls key and sets da_giao in
-- the same statement that returns it — the row stays as a tombstone (label
-- kept) so a re-poll can name the key that already went out instead of 404.
CREATE TABLE IF NOT EXISTS thiet_bi_cho (
  device_hash text PRIMARY KEY,
  user_code text NOT NULL UNIQUE,
  hostname text NOT NULL,
  tao_luc timestamptz NOT NULL,
  het_han timestamptz NOT NULL,
  key text,
  label text,
  da_giao boolean NOT NULL DEFAULT false,
  key_id text,
  key_owner text
);
ALTER TABLE thiet_bi_cho ADD COLUMN IF NOT EXISTS da_giao boolean NOT NULL DEFAULT false;
-- (username, id) needed to delete the matching api_keys row when
-- an approved-but-never-polled mailbox row expires (see donThietBiChoHetHan).
ALTER TABLE thiet_bi_cho ADD COLUMN IF NOT EXISTS key_id text;
ALTER TABLE thiet_bi_cho ADD COLUMN IF NOT EXISTS key_owner text;

-- Bản chép danh sách giọng TTS local do dub-worker đẩy lên; thu_tu giữ thứ tự worker gửi.
CREATE TABLE IF NOT EXISTS giong_local (
  id text PRIMARY KEY,
  ten text NOT NULL,
  mo_ta text NOT NULL DEFAULT '',
  thu_tu int NOT NULL,
  cap_nhat timestamptz NOT NULL DEFAULT now()
);

-- Videos an admin pinned as public demos; id is the public handle (never the page id).
CREATE TABLE IF NOT EXISTS dubbing_demo (
  id text PRIMARY KEY,
  owner text NOT NULL,
  page_id text NOT NULL,
  video_id text NOT NULL,
  thu_tu integer NOT NULL,
  tao_luc timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner, page_id)
);
`
