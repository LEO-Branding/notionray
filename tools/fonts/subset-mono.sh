#!/usr/bin/env bash
# Tỉa JetBrains Mono còn đúng phần chữ mà PDF của app cần.
#
# CHẠY MỘT LẦN, KHÔNG phải bước build: kết quả (.ttf đã tỉa) được commit thẳng
# vào `src/blocknote/fonts/`. Cố ý như vậy để repo và CI không phải có Python +
# fonttools mới build được — thứ duy nhất cần Python là lần tái tạo font, việc
# hiếm khi xảy ra (nâng version font, hoặc cần thêm khoảng Unicode).
#
# Yêu cầu: python + `pip install fonttools brotli`.
# Dùng: tools/fonts/subset-mono.sh <thư-mục-chứa-ttf-gốc>
#   vd: tools/fonts/subset-mono.sh ~/Downloads/JetBrainsMono-2.304/fonts/ttf
#
# Nguồn font gốc: https://github.com/JetBrains/JetBrainsMono/releases (v2.304),
# giấy phép SIL OFL 1.1 — bản gốc giữ tại `src/blocknote/fonts/OFL.txt`.
set -euo pipefail

NGUON="${1:?thiếu đường dẫn thư mục chứa JetBrainsMono-*.ttf gốc}"
DICH="$(dirname "$0")/../../src/blocknote/fonts"

# Đúng ba khoảng của Google Fonts: latin + latin-ext + vietnamese.
#
# `latin` PHẢI có vì nó chứa U+00A0 (NBSP) — `codeFenceElement` dùng ký tự này
# để giữ chiều cao dòng rỗng trong code block; tỉa mất là dòng rỗng in ra ô
# vuông .notdef.
#
# `vietnamese` chứa cả khối precomposed U+1EA0-1EF9 lẫn các dấu combining
# (U+0300-0301, U+0303-0304, U+0308-0309, U+0323) — chính những ô mà GeistMono
# thủng và là lý do phải thay font.
#
# `latin-ext` giữ lại cho code có ký tự châu Âu (tên biến tiếng Đức/Ba Lan,
# chuỗi dữ liệu) — rẻ so với việc một ngày nào đó lại thủng glyph.
UNICODES=$(cat <<'EOF'
U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD,
U+0100-02AF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF,
U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB
EOF
)
UNICODES=$(echo "$UNICODES" | tr -d '\n ')

for BIEN_THE in Regular Italic; do
  python -m fontTools.subset \
    "$NGUON/JetBrainsMono-$BIEN_THE.ttf" \
    --output-file="$DICH/JetBrainsMono-$BIEN_THE.ttf" \
    --unicodes="$UNICODES" \
    --layout-features='*' \
    --name-IDs='*'
  echo "→ $DICH/JetBrainsMono-$BIEN_THE.ttf  ($(wc -c < "$DICH/JetBrainsMono-$BIEN_THE.ttf") bytes)"
done

echo
echo "Xong. Chạy \`npx vitest run --project app src/blocknote/pdfFonts.test.ts\` để"
echo "khoá lại bất biến 'đủ glyph tiếng Việt' trên đúng font vừa tỉa."
