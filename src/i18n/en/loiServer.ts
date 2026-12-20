// Khoá = mã lỗi do server trả; chữ hiển thị luôn lấy từ đây, không lấy message của server.
export default {
  'qua-tran':
    'This form has reached the maximum number of responses allowed — the owner needs to delete some before it can accept more.',
  invalid_body: 'The data sent is not valid.',
  not_found: 'The page or task was not found.',
  da_nhan: 'A worker has already picked up this task.',
  sai_trang_thai: 'The task is no longer waiting.',
  store_failed: 'The worker could not save the result — try again.',
  payload_too_large: 'The data the worker sent back is too large.',
  file_khong_ton_tai: 'A file the worker referenced no longer exists.',
  trang_da_xoa: 'The page was deleted before the worker finished writing.',
  giong_local_khong_con: 'The local voice is no longer available — pick another voice and try again.',
  het_luot_ngay: 'You have used up today\'s dubbing quota — try again in 24 hours.',
  dubbing_tat: 'Dubbing is turned off on this server.',
  giong_chi_admin: 'OpenAI voices are for administrators only.',
  tran_ai_ngay: 'The AI limit for today has been reached — it resets at 07:00 (Vietnam time).',
  ai_chua_cau_hinh: 'AI is not configured on the server.',
  llm_qua_tai: 'The AI provider is overloaded — try again in a few minutes.',
  llm_loi: 'The AI request failed — try again.',
  // Câu theo `loai` của quota-exceeded; số đi qua {n}/{mb} do server gửi kèm.
  'quota-exceeded': {
    link: {
      one: 'You have reached the limit of {n} public link — remove an old link first.',
      other: 'You have reached the limit of {n} public links — remove an old link first.',
    },
    tai_khoan: 'Storage is full ({mb} MB per account) — delete some old files.',
    he_thong: 'The system file storage is full ({mb} MB) — clear out old audio.',
  },
  'too-large': 'The file is larger than 10 MB.',
  'slug-conflict': 'Could not create the public link — try renaming the page.',
  forbidden: 'This feature is for administrators only.',
  'qua-tran-key': {
    one: 'Each account can have at most {n} key. Revoke an old key first.',
    other: 'Each account can have at most {n} keys. Revoke an old key first.',
  },
  'nhan-tu-dong':
    'That label looks like an automatic device label — choose a different one.',
  'sso-khong-lien-lac-duoc': 'Could not reach the sign-in server — try again in a few minutes.',
  'sso-tu-choi': 'The sign-in is invalid or has expired — sign in again.',
  'sso-da-dung': 'This sign-in was already used — sign in again.',
} as const
