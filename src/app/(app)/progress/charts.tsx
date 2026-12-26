"use client";

import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Point = { date: string; pct: number; total: number; done: number };

const TICK = { fill: "var(--muted)", fontSize: 10 };

export function DailyChart({ data, threshold }: { data: Point[]; threshold: number }) {
  return (
    <div className="h-48 w-full">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 0, left: -28, bottom: 0 }}>
          <XAxis
            dataKey="date"
            tickFormatter={(d: string) => String(Number(d.slice(8)))}
            tick={TICK}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
          />
          <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={TICK} axisLine={false} tickLine={false} />
          <ReferenceLine y={threshold} stroke="var(--line)" strokeDasharray="4 4" />
          <Tooltip
            cursor={{ fill: "var(--surface-2)", opacity: 0.6 }}
            contentStyle={{
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 12,
              fontSize: 12,
              boxShadow: "var(--shadow-lg)",
            }}
            labelStyle={{ color: "var(--fg)" }}
            itemStyle={{ color: "var(--muted)" }}
            formatter={(_v, _n, item) => {
              const p = item.payload as Point;
              return [p.total ? `${p.done}/${p.total} (${p.pct}%)` : "No tasks", "Done"];
            }}
          />
          <Bar dataKey="pct" radius={[5, 5, 5, 5]} maxBarSize={14}>
            {data.map((d) => (
              <Cell key={d.date} fill={d.pct >= threshold ? "var(--accent)" : "var(--line)"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

type HeatDay = { date: string; pct: number; total: number; future: boolean };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** GitHub-style grid for the whole year: one column per week, Monday at the top. */
export function YearHeatmap({ days }: { days: HeatDay[] }) {
  if (!days.length) return null;
  const first = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();
  const offset = (first + 6) % 7; // Monday = 0
  const cells: (HeatDay | null)[] = [...Array(offset).fill(null), ...days];
  const weeks = Math.ceil(cells.length / 7);

  // Month label goes on the first week column that contains the 1st of that month.
  const monthCols = new Map<number, string>();
  cells.forEach((d, i) => {
    if (d && d.date.endsWith("-01")) monthCols.set(Math.floor(i / 7), MONTHS[Number(d.date.slice(5, 7)) - 1]);
  });

  const color = (d: HeatDay) => {
    if (d.future) return "var(--surface-2)";
    if (!d.total) return "color-mix(in srgb, var(--line) 70%, transparent)";
    const level = d.pct >= 0.9 ? 100 : d.pct >= 0.7 ? 75 : d.pct >= 0.4 ? 50 : d.pct > 0 ? 28 : 0;
    return level ? `color-mix(in srgb, var(--accent) ${level}%, var(--surface-2))` : "var(--line)";
  };

  return (
    <div className="w-max">
      <div className="mb-1.5 grid gap-[3px] text-[10px] text-muted" style={{ gridTemplateColumns: `repeat(${weeks}, 12px)` }}>
        {Array.from({ length: weeks }, (_, w) => (
          <span key={w} className="overflow-visible whitespace-nowrap">
            {monthCols.get(w) ?? ""}
          </span>
        ))}
      </div>
      <div className="grid grid-flow-col grid-rows-7 gap-[3px]">
        {cells.map((d, i) =>
          d ? (
            <div
              key={d.date}
              title={`${d.date}: ${d.future ? "" : d.total ? `${Math.round(d.pct * 100)}%` : "no tasks"}`}
              className="h-3 w-3 rounded-[3px]"
              style={{ background: color(d) }}
            />
          ) : (
            <div key={`pad-${i}`} className="h-3 w-3" />
          ),
        )}
      </div>
      <div className="mt-3 flex items-center justify-end gap-1.5 text-[10px] text-muted">
        Less
        {[0, 28, 50, 75, 100].map((l) => (
          <span
            key={l}
            className="h-2.5 w-2.5 rounded-[3px]"
            style={{ background: l ? `color-mix(in srgb, var(--accent) ${l}%, var(--surface-2))` : "var(--line)" }}
          />
        ))}
        More
      </div>
    </div>
  );
}
