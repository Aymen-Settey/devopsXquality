import React, { useState } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ReferenceLine, ReferenceArea,
} from 'recharts';
import type { VIDataPoint } from '../../types';

interface VITimeSeriesChartProps {
  data: VIDataPoint[];
}

const INDEX_OPTIONS = [
  { key: 'ndvi', label: 'NDVI', color: '#4d8558' },
  { key: 'ndre', label: 'NDRE', color: '#3b82f6' },
  { key: 'evi',  label: 'EVI',  color: '#a855f7' },
  { key: 'ndmi', label: 'NDMI', color: '#06b6d4' },
] as const;

type IndexKey = typeof INDEX_OPTIONS[number]['key'];

export const VITimeSeriesChart: React.FC<VITimeSeriesChartProps> = ({ data }) => {
  const [activeIndex, setActiveIndex] = useState<IndexKey>('ndvi');
  const activeOption = INDEX_OPTIONS.find((o) => o.key === activeIndex)!;

  // Transform data for recharts — use mean values
  const chartData = data
    .filter((d) => d.cloudCoverage < 80) // Skip very cloudy readings
    .map((d) => ({
      date: d.date,
      value: d[activeIndex]?.mean ?? 0,
      cloud: d.cloudCoverage,
    }));

  return (
    <div>
      {/* Index selector tabs */}
      <div className="flex gap-1 mb-3">
        {INDEX_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            onClick={() => setActiveIndex(opt.key)}
            className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${
              activeIndex === opt.key
                ? 'text-white'
                : 'text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600'
            }`}
            style={activeIndex === opt.key ? { backgroundColor: opt.color } : undefined}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Chart */}
      {chartData.length === 0 ? (
        <div className="h-48 flex items-center justify-center text-sm text-slate-400">
          No data available
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={chartData} margin={{ top: 5, right: 5, left: -20, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
            {/* Health zone background bands */}
            <ReferenceArea y1={0.6} y2={1} fill="#4d8558" fillOpacity={0.06} />
            <ReferenceArea y1={0.3} y2={0.6} fill="#eab308" fillOpacity={0.06} />
            <ReferenceArea y1={0} y2={0.3} fill="#ef4444" fillOpacity={0.06} />

            <XAxis
              dataKey="date"
              tick={{ fontSize: 10 }}
              tickFormatter={(d: string) => {
                const parts = d.split('-');
                return `${parts[1]}/${parts[2]}`;
              }}
              interval="preserveStartEnd"
            />
            <YAxis domain={[0, 1]} tick={{ fontSize: 10 }} />
            <Tooltip
              contentStyle={{
                fontSize: 12,
                backgroundColor: 'rgba(255,255,255,0.95)',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
              }}
              formatter={(value: number) => [value.toFixed(4), activeOption.label]}
              labelFormatter={(label: string) => `Date: ${label}`}
            />
            <ReferenceLine y={0.6} stroke="#4d8558" strokeDasharray="3 3" strokeOpacity={0.5} />
            <ReferenceLine y={0.3} stroke="#ef4444" strokeDasharray="3 3" strokeOpacity={0.5} />
            <Line
              type="monotone"
              dataKey="value"
              stroke={activeOption.color}
              strokeWidth={2}
              dot={{ r: 2 }}
              activeDot={{ r: 4 }}
            />
          </LineChart>
        </ResponsiveContainer>
      )}

      {/* Legend */}
      <div className="flex gap-4 mt-2 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-green-600"></span> Healthy (&gt;0.6)
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-yellow-500"></span> Stressed (0.3-0.6)
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-red-500"></span> Severe (&lt;0.3)
        </div>
      </div>
    </div>
  );
};
