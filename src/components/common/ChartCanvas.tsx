import { useEffect, useRef } from 'react';
import {
  Chart,
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  DoughnutController,
  PieController,
  ArcElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler,
  type ChartConfiguration,
  type ChartType,
} from 'chart.js';

Chart.register(
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  DoughnutController,
  PieController,
  ArcElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler
);

interface ChartCanvasProps {
  type: ChartType;
  data: ChartConfiguration['data'];
  options?: ChartConfiguration['options'];
  height?: number;
  ariaLabel: string;
}

export function ChartCanvas({ type, data, options, height = 220, ariaLabel }: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const defaultOptions: ChartConfiguration['options'] = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: {
            color: '#9CA3AF',
            font: { family: "'DM Sans', sans-serif", size: 12 },
            boxWidth: 10,
            usePointStyle: true,
          },
        },
        tooltip: {
          backgroundColor: '#0F172A',
          borderColor: '#1E293B',
          borderWidth: 1,
          titleColor: '#F9FAFB',
          bodyColor: '#D1D5DB',
          padding: 10,
        },
      },
      scales:
        type === 'doughnut' || type === 'pie'
          ? undefined
          : {
              x: {
                grid: { color: 'rgba(148, 163, 184, 0.08)' },
                ticks: { color: '#9CA3AF', font: { family: "'JetBrains Mono', monospace", size: 11 } },
              },
              y: {
                grid: { color: 'rgba(148, 163, 184, 0.08)' },
                ticks: { color: '#9CA3AF', font: { family: "'JetBrains Mono', monospace", size: 11 } },
              },
            },
      ...options,
    };

    chartRef.current = new Chart(canvas, {
      type,
      data,
      options: defaultOptions,
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [type, data, options]);

  return (
    <div style={{ height }} className="relative w-full">
      <canvas ref={canvasRef} aria-label={ariaLabel} role="img" />
    </div>
  );
}
