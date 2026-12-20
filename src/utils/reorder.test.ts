import { describe, it, expect } from 'vitest';
import { reorder } from './reorder';

describe('reorder', () => {
  it('di chuyển phần tử từ đầu ra cuối', () => {
    expect(reorder([1, 2, 3, 4], 0, 3)).toEqual([2, 3, 4, 1]);
  });

  it('di chuyển phần tử từ cuối ra đầu', () => {
    expect(reorder([1, 2, 3, 4], 3, 0)).toEqual([4, 1, 2, 3]);
  });

  it('di chuyển phần tử ở giữa danh sách sang vị trí giữa khác', () => {
    expect(reorder([1, 2, 3, 4, 5], 1, 3)).toEqual([1, 3, 4, 2, 5]);
  });

  it('fromIndex == toIndex trả về mảng cùng thứ tự', () => {
    expect(reorder([1, 2, 3], 1, 1)).toEqual([1, 2, 3]);
  });

  it('fromIndex ngoài biên (âm) trả về mảng nguyên vẹn', () => {
    expect(reorder([1, 2, 3], -1, 1)).toEqual([1, 2, 3]);
  });

  it('fromIndex ngoài biên (>= length) trả về mảng nguyên vẹn', () => {
    expect(reorder([1, 2, 3], 5, 1)).toEqual([1, 2, 3]);
  });

  it('toIndex ngoài biên (âm) được kẹp về đầu danh sách', () => {
    expect(reorder([1, 2, 3], 2, -1)).toEqual([3, 1, 2]);
  });

  it('toIndex ngoài biên (>= length) được kẹp về cuối danh sách', () => {
    expect(reorder([1, 2, 3], 0, 10)).toEqual([2, 3, 1]);
  });

  it('không mutate mảng input gốc', () => {
    const input = [1, 2, 3, 4];
    const result = reorder(input, 0, 2);
    expect(input).toEqual([1, 2, 3, 4]);
    expect(result).not.toBe(input);
  });

  it('hoạt động đúng với mảng object (dùng chung cho block & page)', () => {
    const a = { id: 'a' };
    const b = { id: 'b' };
    const c = { id: 'c' };
    const result = reorder([a, b, c], 2, 0);
    expect(result).toEqual([c, a, b]);
    expect(result[0]).toBe(c);
  });
});
