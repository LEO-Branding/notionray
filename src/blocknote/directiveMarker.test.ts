import { describe, expect, it } from 'vitest';
import {
  CALLOUT_TONES, escapeLabel, parseDirectiveMarker, toneFromAttrs,
} from './directiveMarker';
import { schema } from './schema';

describe('parseDirectiveMarker', () => {
  it('mở callout có thuộc tính', () => {
    expect(parseDirectiveMarker(':::callout{tone=warn}')).toEqual({
      kind: 'open', name: 'callout', label: undefined, attrs: { tone: 'warn' },
    });
  });

  it('mở toggle có nhãn; nhãn giữ ngoặc lồng bên trong (tham lam tới `]` cuối)', () => {
    expect(parseDirectiveMarker(':::toggle[Xem [a] thêm]')).toMatchObject({ name: 'toggle', label: 'Xem [a] thêm' });
    expect(parseDirectiveMarker(':::toggle[]')).toMatchObject({ name: 'toggle', label: '' });
    expect(parseDirectiveMarker(':::toggle')).toMatchObject({ name: 'toggle', label: undefined });
  });

  it('columns bốn dấu, column ba dấu, đóng bất kỳ số dấu ≥ 3', () => {
    expect(parseDirectiveMarker('::::columns')).toMatchObject({ kind: 'open', name: 'columns' });
    expect(parseDirectiveMarker(':::column')).toMatchObject({ kind: 'open', name: 'column' });
    expect(parseDirectiveMarker(':::')).toEqual({ kind: 'close' });
    expect(parseDirectiveMarker('::::  ')).toEqual({ kind: 'close' });
  });

  it('thuộc tính có nháy và nhiều thuộc tính', () => {
    expect(parseDirectiveMarker(':::callout{tone="ok" x=1}')).toMatchObject({ attrs: { tone: 'ok', x: '1' } });
  });

  it('tên lạ, hai dấu, chữ thường sau dấu → null (giữ chữ)', () => {
    expect(parseDirectiveMarker(':::spoiler')).toBeNull();
    expect(parseDirectiveMarker('::callout')).toBeNull();
    expect(parseDirectiveMarker('Đoạn :::callout')).toBeNull();
    expect(parseDirectiveMarker('::: callout')).toBeNull();
  });

  // Dòng bệnh lý này tới được từ `PUT /api/agent/pages/:id/content` (trần thân 1 MB).
  // Bản cũ dùng một regex có hai nhóm tuỳ chọn lồng nhau nên quay lui O(n²): 64 KB đã
  // mất 1,1 s cho MỘT dòng, đủ để treo request. Ngưỡng 50 ms là để bắt hồi quy về
  // dạng bậc hai, không phải để đo tốc độ máy.
  it('dòng 200 KB dạng bệnh lý `:::toggle[` + `]{`× nhiều vẫn phân tích tuyến tính', () => {
    const line = ':::toggle[' + ']{'.repeat(100_000);
    const bd = performance.now();
    const ra = parseDirectiveMarker(line);
    const ms = performance.now() - bd;
    expect(ra).toBeNull();
    expect(ms).toBeLessThan(50);
  });

  it('nhãn gỡ escape \\[ \\] về ngoặc vuông thật', () => {
    expect(parseDirectiveMarker(':::toggle[Ghi chú \\[nháp\\]]')).toMatchObject({ label: 'Ghi chú [nháp]' });
  });

  // Ranh giới của dòng đánh dấu. Bộ ca này khoá ranh giới thay vì `isDirectiveLine` — một
  // vị từ chỉ kiểm `:{3,}` nên nhận cả tên lạ, dựng ra để tiền xử lý tách MỌI dòng
  // như vậy. Hàm đó đã gỡ (nó chính là đường làm vỡ bố cục đoạn của người dùng);
  // `parseDirectiveMarker` giờ là vị từ duy nhất, và nó hẹp hơn ở tên lạ.
  it('từ chối tên ngoài hợp đồng, 2 dấu, và thụt ≥4 khoảng trắng', () => {
    expect(parseDirectiveMarker(':::spoiler')).toBeNull();
    expect(parseDirectiveMarker('::x')).toBeNull();
    expect(parseDirectiveMarker('    :::callout')).toBeNull();
    expect(parseDirectiveMarker('    :::')).toBeNull();
  });

  it('dòng đóng nhận thụt ≤3 khoảng trắng', () => {
    expect(parseDirectiveMarker('   :::')).toEqual({ kind: 'close' });
  });
});

describe('toneFromAttrs / escapeLabel / whitelist', () => {
  it('tone thiếu hoặc lạ → info', () => {
    expect(toneFromAttrs({})).toBe('info');
    expect(toneFromAttrs({ tone: 'danger' })).toBe('info');
    expect(toneFromAttrs({ tone: 'warn' })).toBe('warn');
  });

  it('CALLOUT_TONES khớp propSchema thật của callout trong schema — hai danh sách không được lệch', () => {
    expect([...CALLOUT_TONES]).toEqual([...schema.blockSchema.callout.propSchema.tone.values!]);
  });

  // Ngoặc vuông ĐƯỢC GIỮ, chỉ escape `\[` `\]` — blog nhận dạng
  // escape này. Đổi `[` thành `(` là sửa tiêu đề của người dùng trong im lặng.
  it('escapeLabel: một dòng, ngoặc vuông thành \\[ \\]', () => {
    expect(escapeLabel('  Tiêu\nđề  [a] ')).toBe('Tiêu đề \\[a\\]');
  });

  // Dấu chéo ngược phải được escape TRƯỚC ngoặc vuông. Không escape nó thì nhãn
  // `C:\` ra `[C:\]`, tức `\]` — ngoặc đóng bị escape, nhãn không còn ngoặc đóng.
  it('escapeLabel: dấu chéo ngược được nhân đôi nên không bao giờ escape mất ngoặc đóng', () => {
    const bs = String.fromCharCode(92);
    expect(escapeLabel('C:' + bs)).toBe('C:' + bs + bs);
    expect(escapeLabel('a' + bs + ']b')).toBe('a' + bs + bs + bs + ']b');
  });
});
