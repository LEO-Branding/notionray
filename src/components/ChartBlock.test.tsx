import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import ChartBlock from './ChartBlock';

function createMockCanvasContext(): CanvasRenderingContext2D {
  const target: Record<string, unknown> = {};
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop as string];
      if (prop === 'measureText') return () => ({ width: 0 });
      if (
        prop === 'createLinearGradient' ||
        prop === 'createRadialGradient' ||
        prop === 'createPattern'
      ) {
        return () => ({ addColorStop: () => {} });
      }
      return () => {};
    },
  }) as unknown as CanvasRenderingContext2D;
}

let originalGetContext: typeof HTMLCanvasElement.prototype.getContext;

beforeAll(() => {
  originalGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() =>
    createMockCanvasContext()) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

afterAll(() => {
  HTMLCanvasElement.prototype.getContext = originalGetContext;
});

function validJson(type: 'bar' | 'line' | 'pie' = 'bar') {
  return JSON.stringify({
    type,
    labels: ['A', 'B'],
    datasets: [{ label: 'x', data: [1, 2] }],
  });
}

describe('ChartBlock', () => {
  it('render spec hợp lệ (bar) xuất hiện canvas trong DOM', () => {
    const { container } = render(<ChartBlock json={validJson('bar')} />);

    expect(container.querySelector('canvas')).not.toBeNull();
  });

  it('render spec hợp lệ (line) xuất hiện canvas trong DOM', () => {
    const { container } = render(<ChartBlock json={validJson('line')} />);

    expect(container.querySelector('canvas')).not.toBeNull();
  });

  it('render spec hợp lệ (pie) xuất hiện canvas trong DOM', () => {
    const { container } = render(<ChartBlock json={validJson('pie')} />);

    expect(container.querySelector('canvas')).not.toBeNull();
  });

  it('JSON invalid hiển thị thông báo lỗi thân thiện tại chỗ, không render canvas', () => {
    const { container } = render(<ChartBlock json="{not valid json" />);

    expect(screen.getByTestId('chart-error')).toBeInTheDocument();
    expect(screen.getByTestId('chart-error').textContent).not.toBe('');
    expect(container.querySelector('canvas')).toBeNull();
  });

  it('chart spec thiếu field bắt buộc hiển thị thông báo lỗi, không throw', () => {
    expect(() =>
      render(<ChartBlock json={JSON.stringify({ type: 'bar' })} />),
    ).not.toThrow();

    expect(screen.getByTestId('chart-error')).toBeInTheDocument();
  });
});
