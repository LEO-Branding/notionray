export interface BuocWorkflow {
  ten: string;
  viTri: number;
  khoi: string;
}

const TIEN_TO_BUOC = "      - ";

function boNhay(giaTri: string): string {
  const v = giaTri.trim();
  return /^(".*"|'.*')$/.test(v) && v.length >= 2 ? v.slice(1, -1) : v;
}

/** Tên hiển thị của bước: name, rồi dòng run/uses đầu tiên; run dạng khối lấy dòng nội dung đầu. */
function tenBuoc(dong: string[]): string {
  const khoa = [dong[0].slice(TIEN_TO_BUOC.length), ...dong.slice(1).filter((l) => /^ {8}\S/.test(l)).map((l) => l.slice(8))];
  const name = khoa.find((l) => l.startsWith("name:"));
  if (name) return boNhay(name.slice("name:".length));
  const dongKhoa = khoa.find((l) => l.startsWith("run:") || l.startsWith("uses:"));
  if (!dongKhoa) return khoa[0].trim();
  const giaTri = dongKhoa.slice(dongKhoa.indexOf(":") + 1).trim();
  if (dongKhoa.startsWith("run:") && /^[|>][+-]?$/.test(giaTri)) {
    const sau = dong.slice(dong.findIndex((l) => l.trim() === dongKhoa.trim() || l.endsWith(dongKhoa)) + 1);
    const dauTien = sau.find((l) => l.trim() !== "");
    return "run: " + (dauTien ?? "").trim();
  }
  return dongKhoa.trim();
}

/** Các bước của một job theo bố cục YAML của repo (job thụt 2, bước thụt 6); không phải bộ phân tích YAML đầy đủ. */
export function buocCuaJob(yml: string, job: string): BuocWorkflow[] {
  const dong = yml.split("\n");
  const dau = dong.findIndex((l) => l === `  ${job}:`);
  if (dau < 0) throw new Error(`verify.yml: không thấy job "${job}"`);
  let cuoi = dong.findIndex((l, i) => i > dau && /^ {2}\S/.test(l));
  if (cuoi < 0) cuoi = dong.length;
  const buoc: BuocWorkflow[] = [];
  let hienTai: string[] | null = null;
  const them = (xong: string[]) => buoc.push({ ten: tenBuoc(xong), viTri: buoc.length, khoi: xong.join("\n") });
  for (const l of dong.slice(dau + 1, cuoi)) {
    if (l.startsWith(TIEN_TO_BUOC)) {
      if (hienTai) them(hienTai);
      hienTai = [l];
    } else if (hienTai) {
      hienTai.push(l);
    }
  }
  if (hienTai) them(hienTai);
  return buoc;
}
