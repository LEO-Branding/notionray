import { t } from '../i18n/dich';

export type ChartType = 'bar' | 'line' | 'pie';

const CHART_TYPES: readonly ChartType[] = ['bar', 'line', 'pie'];

export interface ChartDataset {
  label: string;
  data: number[];
}

export interface ChartSpec {
  type: ChartType;
  labels: string[];
  datasets: ChartDataset[];
}

export type ParseChartSpecResult = { ok: true; spec: ChartSpec } | { ok: false; error: string };

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'number');
}

function parseDataset(value: unknown): ChartDataset | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const ds = value as Record<string, unknown>;
  if (typeof ds.label !== 'string' || !isNumberArray(ds.data)) {
    return null;
  }
  return { label: ds.label, data: ds.data };
}

export function parseChartSpec(json: string): ParseChartSpecResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: t('editor.bieuDo.jsonKhongHopLe') };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: t('editor.bieuDo.canObject') };
  }

  const obj = parsed as Record<string, unknown>;

  if (typeof obj.type !== 'string' || !CHART_TYPES.includes(obj.type as ChartType)) {
    return { ok: false, error: t('editor.bieuDo.thieuType') };
  }

  if (!isStringArray(obj.labels)) {
    return { ok: false, error: t('editor.bieuDo.thieuLabels') };
  }

  if (!Array.isArray(obj.datasets) || obj.datasets.length === 0) {
    return { ok: false, error: t('editor.bieuDo.thieuDatasets') };
  }

  const datasets: ChartDataset[] = [];
  for (const rawDataset of obj.datasets) {
    const dataset = parseDataset(rawDataset);
    if (!dataset) {
      return {
        ok: false,
        error: t('editor.bieuDo.datasetSai'),
      };
    }
    datasets.push(dataset);
  }

  return {
    ok: true,
    spec: { type: obj.type as ChartType, labels: obj.labels, datasets },
  };
}
