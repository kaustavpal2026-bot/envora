"use client";
import { useId } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis,
  Radar, RadarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

type ChartRow = { label: string; value: number | null; second?: number | null; color?: string; detail?: string };
const green = "#34d399";
const purple = "#a78bfa";
const grid = "#25392f";
const tick = { fill: "#a5b7b0", fontSize: 11 };
const tooltip = { background: "#13231c", border: "1px solid #294334", borderRadius: 8, color: "#ecfdf5" };

export default function Chart({ rows, title, type = "line", second, boundary, pending = false, large = false }: {
  rows: ChartRow[]; title: string; type?: "line" | "bar" | "radar" | "pie"; second?: string; boundary?: string; pending?: boolean; large?: boolean;
}) {
  const id = useId();
  if (pending) return <div className="chart chart-empty skeleton" role="status">Loading time series…</div>;
  if (!rows.some(row => row.value !== null || row.second != null)) return <p className="chart-empty">No series available.</p>;
  if ((type === "radar" || type === "pie") && rows.some(row => row.value === null || (second && row.second == null)))
    return <p className="chart-empty">This chart requires all contributing scores.</p>;
  const columns = <><CartesianGrid vertical={false} stroke={grid} strokeDasharray="3 4"/>
    <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={false} minTickGap={22} interval="preserveStartEnd"/>
    <YAxis tick={tick} tickLine={false} axisLine={false} width={34} allowDecimals={type === "line"} domain={[0, "auto"]}/></>;
  const hover = <Tooltip contentStyle={tooltip} itemStyle={{ color: "#ecfdf5" }} labelStyle={{ color: "#a7f3d0" }}
    labelFormatter={(label, payload) => payload?.[0]?.payload?.detail ?? label}/>;
  const margin = { top: 10, right: 12, bottom: 1, left: 0 };
  return <figure className="chart-figure">
    <div className={`chart ${large ? "chart-large" : ""}`} aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        {type === "radar" ? <RadarChart data={rows} outerRadius="63%">
          <PolarGrid stroke={grid}/><PolarAngleAxis dataKey="label" tick={tick}/><PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false}/>
          <Radar dataKey="value" name={title} stroke={green} fill={green} fillOpacity={0.2} isAnimationActive={false}/>
          {second && <Radar dataKey="second" name={second} stroke={purple} fill={purple} fillOpacity={0.18} isAnimationActive={false}/>}
          {hover}
        </RadarChart> : type === "pie" ? <PieChart>
          <Pie data={rows} dataKey="value" nameKey="label" innerRadius="57%" outerRadius="82%" paddingAngle={3} stroke="none" isAnimationActive={false}>
            {rows.map(row => <Cell key={row.label} fill={row.color ?? green}/>)}
          </Pie>{hover}
        </PieChart> : type === "bar" ? <BarChart data={rows} margin={margin}>{columns}{hover}
          <Bar dataKey="value" name={title} fill={green} radius={[4, 4, 0, 0]} isAnimationActive={false} maxBarSize={38}/>
          {second && <Bar dataKey="second" name={second} fill={purple} radius={[4, 4, 0, 0]} isAnimationActive={false} maxBarSize={38}/>}
        </BarChart> : <LineChart data={rows} margin={margin}>{columns}{hover}
          {boundary && <ReferenceLine x={boundary} stroke="#94a3b8" strokeDasharray="4 4"/>}
          <Line type="linear" dataKey="value" name={title} stroke={green} strokeWidth={2} dot={rows.length < 3} isAnimationActive={false}/>
          {second && <Line type="linear" dataKey="second" name={second} stroke={purple} strokeDasharray="4 3" strokeWidth={2} dot={rows.length < 3} isAnimationActive={false}/>}
        </LineChart>}
      </ResponsiveContainer>
    </div>
    {second && <figcaption className="chart-legend"><span><i/>{title}</span><span><i/>{second}</span></figcaption>}
    <details className="chart-data"><summary>Chart data</summary><table aria-labelledby={id}>
      <caption id={id}>{title}</caption>
      <thead><tr><th scope="col">Period or category</th><th scope="col">{title}</th>{second && <th scope="col">{second}</th>}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={`${row.label}-${index}`}><th scope="row">{row.detail ?? row.label}</th>
        <td>{row.value == null ? "Unavailable" : Number(row.value.toFixed(2))}</td>
        {second && <td>{row.second == null ? "Unavailable" : Number(row.second.toFixed(2))}</td>}</tr>)}</tbody>
    </table></details>
  </figure>;
}
