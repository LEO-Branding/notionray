import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar, Line, Pie } from 'react-chartjs-2';
import { parseChartSpec, type ChartSpec } from '../utils/parseChartSpec';

ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, ArcElement, Tooltip, Legend);

interface ChartBlockProps {
  json: string;
}

function toChartData(spec: ChartSpec) {
  return {
    labels: spec.labels,
    datasets: spec.datasets,
  };
}

function ChartBlock({ json }: ChartBlockProps) {
  const result = parseChartSpec(json);

  if (!result.ok) {
    return <div data-testid="chart-error">{result.error}</div>;
  }

  const data = toChartData(result.spec);

  return (
    <div data-testid="chart-block">
      {result.spec.type === 'bar' && <Bar data={data} />}
      {result.spec.type === 'line' && <Line data={data} />}
      {result.spec.type === 'pie' && <Pie data={data} />}
    </div>
  );
}

export default ChartBlock;
