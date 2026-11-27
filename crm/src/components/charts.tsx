"use client";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";

const axis = { stroke: "var(--faint)", fontSize: 11, tickLine: false, axisLine: false } as const;
const grid = <CartesianGrid stroke="var(--line)" strokeDasharray="0" vertical={false} />;
const tip = {
  contentStyle: { background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12, color: "var(--fg)" },
  labelStyle: { color: "var(--muted)", marginBottom: 2 },
  itemStyle: { color: "var(--fg)", padding: 0 },
  cursor: { fill: "var(--sunken)" },
};

export function HBar({ data, height = 220, format }: { data: { name: string; value: number }[]; height?: number; format?: "usd" }) {
  if (!data.length || data.every((d) => !d.value)) return <Empty />;
  const fmt = (v: number) => (format === "usd" ? `$${Math.round(v).toLocaleString("es-CO")}` : String(v));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }} barCategoryGap={4}>
        {grid}
        <XAxis type="number" {...axis} allowDecimals={false} tickFormatter={fmt} />
        <YAxis type="category" dataKey="name" {...axis} width={140} tick={{ fill: "var(--muted)", fontSize: 11 }} />
        <Tooltip {...tip} formatter={(v) => [fmt(Number(v)), ""]} separator="" />
        <Bar dataKey="value" fill="var(--chart-1)" radius={[0, 4, 4, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TrendLines({ data, series }: { data: Record<string, string | number>[]; series: { key: string; label: string; color: string }[] }) {
  if (!data.length) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ left: -16, right: 12, top: 8, bottom: 0 }}>
        {grid}
        <XAxis dataKey="week" {...axis} tick={{ fill: "var(--muted)", fontSize: 11 }} />
        <YAxis {...axis} allowDecimals={false} tick={{ fill: "var(--muted)", fontSize: 11 }} />
        <Tooltip {...tip} cursor={{ stroke: "var(--line-strong)" }} />
        <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: "var(--muted)" }} />
        {series.map((s) => (
          <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--panel)" }} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function VBar({ data, height = 220 }: { data: { name: string; value: number }[]; height?: number }) {
  if (!data.length || data.every((d) => !d.value)) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ left: -16, right: 8, top: 8, bottom: 0 }} barCategoryGap="18%">
        {grid}
        <XAxis dataKey="name" {...axis} interval={0} tick={{ fill: "var(--muted)", fontSize: 10 }} />
        <YAxis {...axis} allowDecimals={false} tick={{ fill: "var(--muted)", fontSize: 11 }} />
        <Tooltip {...tip} formatter={(v) => [String(v), ""]} separator="" />
        <Bar dataKey="value" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={36} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function Empty() {
  return <div className="grid h-40 place-items-center text-xs text-faint">Sin datos todavía</div>;
}
