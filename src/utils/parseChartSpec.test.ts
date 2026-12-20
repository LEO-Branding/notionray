import { describe, it, expect } from 'vitest';
import { parseChartSpec } from './parseChartSpec';

describe('parseChartSpec', () => {
  it('parse JSON hợp lệ trả về object đúng shape (type/labels/datasets)', () => {
    const json = JSON.stringify({
      type: 'bar',
      labels: ['A', 'B'],
      datasets: [{ label: 'x', data: [1, 2] }],
    });

    const result = parseChartSpec(json);

    expect(result).toEqual({
      ok: true,
      spec: {
        type: 'bar',
        labels: ['A', 'B'],
        datasets: [{ label: 'x', data: [1, 2] }],
      },
    });
  });

  it('chấp nhận đủ 3 loại chart type: bar/line/pie', () => {
    for (const type of ['bar', 'line', 'pie']) {
      const result = parseChartSpec(
        JSON.stringify({ type, labels: ['A'], datasets: [{ label: 'x', data: [1] }] })
      );
      expect(result.ok).toBe(true);
    }
  });

  it('JSON cú pháp sai (không parse được) trả về lỗi có message, không throw', () => {
    expect(() => parseChartSpec('{not valid json')).not.toThrow();

    const result = parseChartSpec('{not valid json');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toEqual(expect.any(String));
      expect(result.error.length).toBeGreaterThan(0);
    }
  });

  it('JSON hợp lệ nhưng không phải object (vd mảng) trả về lỗi', () => {
    const result = parseChartSpec('[1, 2, 3]');

    expect(result.ok).toBe(false);
  });

  it('thiếu field "type" trả về lỗi có message rõ ràng', () => {
    const result = parseChartSpec(JSON.stringify({ labels: ['A'], datasets: [] }));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/type/i);
    }
  });

  it('field "type" sai giá trị (không phải bar/line/pie) trả về lỗi', () => {
    const result = parseChartSpec(
      JSON.stringify({ type: 'scatter', labels: ['A'], datasets: [{ label: 'x', data: [1] }] })
    );

    expect(result.ok).toBe(false);
  });

  it('thiếu field "labels" trả về lỗi có message rõ ràng', () => {
    const result = parseChartSpec(
      JSON.stringify({ type: 'bar', datasets: [{ label: 'x', data: [1] }] })
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/labels/i);
    }
  });

  it('"labels" sai kiểu (không phải mảng string) trả về lỗi', () => {
    const result = parseChartSpec(
      JSON.stringify({ type: 'bar', labels: [1, 2], datasets: [{ label: 'x', data: [1] }] })
    );

    expect(result.ok).toBe(false);
  });

  it('thiếu field "datasets" trả về lỗi có message rõ ràng', () => {
    const result = parseChartSpec(JSON.stringify({ type: 'bar', labels: ['A'] }));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/datasets/i);
    }
  });

  it('"datasets" rỗng trả về lỗi', () => {
    const result = parseChartSpec(JSON.stringify({ type: 'bar', labels: ['A'], datasets: [] }));

    expect(result.ok).toBe(false);
  });

  it('dataset thiếu "label" trả về lỗi', () => {
    const result = parseChartSpec(
      JSON.stringify({ type: 'bar', labels: ['A'], datasets: [{ data: [1] }] })
    );

    expect(result.ok).toBe(false);
  });

  it('dataset "data" sai kiểu (không phải mảng số) trả về lỗi', () => {
    const result = parseChartSpec(
      JSON.stringify({ type: 'bar', labels: ['A'], datasets: [{ label: 'x', data: ['1', '2'] }] })
    );

    expect(result.ok).toBe(false);
  });

  it('chuỗi rỗng trả về lỗi, không throw', () => {
    expect(() => parseChartSpec('')).not.toThrow();
    expect(parseChartSpec('').ok).toBe(false);
  });
});
