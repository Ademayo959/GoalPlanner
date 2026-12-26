"use client";

import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Point = { date: string; pct: number; total: number; done: number };

const ACCENT = "#a3e635";
const MISS = "#3f3f4a";

export function DailyChart({ data, threshold }: { data: Point[]; threshold: number }) {
  return (
    <div className="h-48 w-full">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 0, left: -28, bottom: 0 }}>
          <XAxis
            dataKey="date"
            tickFormatter={(d: string) => String(Number(d.slice(8)))}
            tick={{ fill: "#8b8b9a", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
          />
          <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={{ fill: "#8b8b9a", fontSize: 10 }} axisLine={false} tickLine={false} />
          <ReferenceLine y={threshold} stroke="#8b8b9a" strokeDasharray="3 3" />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            contentStyle={{ background: "#1d1d26", border: "1px solid #2a2a35", borderRadius: 12, fontSize: 12 }}
            labelStyle={{ color: "#ededf2" }}
            formatter={(_v, _n, item) => {
              const p = item.payload as Point;
              return [p.total ? `${p.done}/${p.total} (${p.pct}%)` : "No tasks", "Done"];
            }}
          />
          <Bar dataKey="pct" radius={[4, 4, 0, 0]}>
            {data.map((d) => (
              <Cell key={d.date} fill={d.pct >= threshold ? ACCENT : MISS} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** GitHub-style grid: one column per week, Monday at the top. */
export function YearHeatmap({ days }: { days: { date: string; pct: number; total: number }[] }) {
  if (!days.length) return null;
  const first = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();
  const offset = (first + 6) % 7; // Monday = 0
  const cells: ({ date: string; pct: number; total: number } | null)[] = [...Array(offset).fill(null), ...days];

  const color = (d: { pct: number; total: number }) => {
    if (!d.total) return "#1d1d26";
    if (d.pct >= 0.9) return ACCENT;
    if (d.pct >= 0.7) return "#7cb32a";
    if (d.pct >= 0.4) return "#4d6b1f";
    if (d.pct > 0) return "#33421a";
    return "#2a2a35";
  };

  return (
    <div className="grid w-max grid-flow-col grid-rows-7 gap-[3px]">
      {cells.map((d, i) =>
        d ? (
          <div
            key={d.date}
            title={`${d.date}: ${d.total ? `${Math.round(d.pct * 100)}%` : "no tasks"}`}
            className="h-3 w-3 rounded-[3px]"
            style={{ background: color(d) }}
          />
        ) : (
          <div key={`pad-${i}`} className="h-3 w-3" />
        ),
      )}
    </div>
  );
}
