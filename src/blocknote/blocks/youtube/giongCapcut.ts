// CapCut vi-VN voices the dub-worker accepts for `long_tieng` (dub-worker
// `src/longTieng/giongCapcut.ts`). The
// worker picks the TTS provider from the voice name alone, so the app only has
// to send `voiceType` as-is; `ten` is the CapCut display name shown in the picker.
// Deliberately no upstream ids here — the UI must not leak CapCut internals
// beyond the voice name. `server/src/duLieuTask.ts` holds the same voiceType
// list for validation; `server/src/duLieuTask.test.ts` pins the two together.
export interface GiongCapcut {
  readonly voiceType: string
  readonly ten: string
}

export const GIONG_CAPCUT: readonly GiongCapcut[] = [
  { voiceType: 'BV421_vivn_streaming', ten: 'Nhỏ Ngọt Ngào' },
  { voiceType: 'vi_female_huong', ten: 'Giọng Nữ Phổ Thông' },
  { voiceType: 'BV074_streaming_dsp', ten: 'Giọng Bé' },
  { voiceType: 'BV074_streaming', ten: 'Cô Gái Hoạt Ngôn' },
  { voiceType: 'BV075_streaming_vibrato_dsp', ten: 'Việt Méo' },
  { voiceType: 'BV562_streaming', ten: 'Mai' },
  { voiceType: 'multi_female_yangguangnv_uranus_bigtts', ten: 'Ban Mai' },
  { voiceType: 'multi_female_richgirl_uranus_bigtts', ten: 'Review Phim new' },
  { voiceType: 'multi_female_quanweinv_uranus_bigtts', ten: 'Bản Tin 1' },
  { voiceType: 'multi_female_stokie_uranus_bigtts', ten: 'Review Phim 4' },
  { voiceType: 'multi_female_sisi_uranus_bigtts', ten: 'Bản Tin nữ' },
  { voiceType: 'multi_female_daqi_uranus_bigtts', ten: 'Review Phim 3' },
  { voiceType: 'multi_female_xyf04auto_uranus_bigtts', ten: 'Review Phim 2' },
  { voiceType: 'multi_female_kiwi_uranus_bigtts', ten: 'Sunny Idol' },
  { voiceType: 'BV075_streaming_demon_dsp', ten: 'Kenny Đại Đế' },
  { voiceType: 'BV075_streaming_robot_dsp', ten: 'Robot VN' },
  { voiceType: 'multi_male_felipe_uranus_bigtts', ten: 'Giọng Nam Trầm' },
  { voiceType: 'multi_female_peiqi_uranus_bigtts', ten: 'Giọng Gái Mới Lớn' },
  { voiceType: 'multi_female_xinwenjieshuo_uranus_bigtts', ten: 'Nam bản tin' },
  { voiceType: 'multi_female_tianmeijieshuo_uranus_bigtts', ten: 'Quên Tên Tự Test' },
  { voiceType: 'BV075_streaming', ten: 'Thanh Niên Tự Tin' },
  { voiceType: 'BV560_streaming', ten: 'Alex Đại Đế' },
]
