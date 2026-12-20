/**
 * Ví dụ JSON hiển thị trong placeholder của block chart trống.
 *
 * PHẢI parse được bằng `parseChartSpec` — có test khoá điều này, vì phiên bản
 * trước từng hướng dẫn shape Chart.js gốc (`labels` lồng trong `data`) mà
 * validator của app từ chối: người dùng làm đúng hướng dẫn lại gặp lỗi ngay.
 */
export const CHART_PLACEHOLDER_EXAMPLE =
  '{"type":"bar","labels":["A","B"],"datasets":[{"label":"x","data":[1,2]}]}'
