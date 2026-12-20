/** Bốn thanh equalizer — nhận diện của chế độ lồng tiếng; trang trí nên ẩn khỏi trình đọc màn hình. */
export default function LogoDub() {
  return (
    <svg className="dub-logo" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="2" y="9" width="4" height="9" rx="2" fill="var(--dub-accent)" />
      <rect x="8" y="3" width="4" height="18" rx="2" fill="var(--dub-accent)" />
      <rect x="14" y="6" width="4" height="13" rx="2" fill="var(--dub-accent)" />
      <rect x="20" y="10" width="3" height="6" rx="1.5" fill="var(--dub-accent)" />
    </svg>
  )
}
