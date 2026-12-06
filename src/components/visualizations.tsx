import { useId } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { z } from "zod";
import type { Registry } from "../engine/registry";
import { chart, contracts, edge, memory, shape } from "./contracts";

const colors = ["#6655d6", "#148475", "#dd8a56", "#476cae", "#a34d85"];
type ChartProps = z.infer<typeof chart> & { kind: "line" | "bar" | "pie" };

function Chart({ title, data, unit, kind }: ChartProps) {
  const chartId = useId();
  const axes = <>
    <CartesianGrid stroke="#e9e6f3" vertical={false} />
    <XAxis dataKey="label" fontSize={11} tickMargin={8} />
    <YAxis fontSize={11} width={44} />
    <Tooltip formatter={(value) => `${value}${unit ?? ""}`} />
  </>;
  return <figure className="chart">
    <figcaption id={chartId}>{title}</figcaption>
    <div aria-hidden="true" className="chart-visual">
      <ResponsiveContainer width="100%" height={240} minWidth={0} initialDimension={{ width: 500, height: 240 }}>
        {kind === "line" ? <LineChart data={data} accessibilityLayer={false}>{axes}
          <Line type="monotone" dataKey="value" stroke={colors[0]} strokeWidth={2} isAnimationActive={false} />
        </LineChart> : kind === "bar" ? <BarChart data={data} accessibilityLayer={false}>{axes}
          <Bar dataKey="value" fill={colors[0]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart> : <PieChart accessibilityLayer={false}>
          <Pie data={data} nameKey="label" dataKey="value" outerRadius={90} isAnimationActive={false}>
            {data.map((_, i) => <Cell key={i} fill={colors[i % colors.length]} />)}
          </Pie>
        </PieChart>}
      </ResponsiveContainer>
    </div>
    {kind === "pie" && <ul className="chart-legend">{data.map((point, i) => <li key={i}>
      <span aria-hidden="true" style={{ background: colors[i % colors.length] }} />{point.label} · {point.value}{unit}
    </li>)}</ul>}
    <details><summary>Chart data</summary><div className="table-wrap"><table aria-labelledby={chartId}>
      <thead><tr><th scope="col">Label</th><th scope="col">{unit ? `Value (${unit})` : "Value"}</th></tr></thead>
      <tbody>{data.map((row, i) => <tr key={i}><th scope="row">{row.label}</th><td>{row.value}</td></tr>)}</tbody>
    </table></div></details>
  </figure>;
}

type Edge = z.infer<typeof edge>;
type Shape = z.infer<typeof shape>;

function Diagram({ title, description, width, height, shapes = [], arrows = [] }: {
  title: string; description: string; width: number; height: number; shapes?: Shape[]; arrows?: Edge[];
}) {
  const id = useId();
  return <figure className="diagram">
    <figcaption>{title}</figcaption>
    <svg role="img" aria-labelledby={`${id}-title ${id}-desc`} viewBox={`0 0 ${width} ${height}`}>
      <title id={`${id}-title`}>{title}</title><desc id={`${id}-desc`}>{description}</desc>
      <defs><marker id={`${id}-arrow`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7"
        markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor" /></marker></defs>
      {arrows.map((arrow, i) => <g key={i} className="diagram-edge">
        <line x1={arrow.x1} y1={arrow.y1} x2={arrow.x2} y2={arrow.y2} stroke="currentColor" strokeWidth="1.6"
          markerEnd={`url(#${id}-arrow)`} />
        {arrow.label && <text x={(arrow.x1 + arrow.x2) / 2} y={(arrow.y1 + arrow.y2) / 2 - 6} textAnchor="middle">{arrow.label}</text>}
      </g>)}
      {shapes.map((item, i) => <g key={i} className={`diagram-shape tone-${item.tone}`}>
        {item.kind === "rect" ? <rect x={item.x} y={item.y} width={item.width} height={item.height} rx="8" /> :
          <ellipse cx={item.x + item.width / 2} cy={item.y + item.height / 2} rx={item.width / 2} ry={item.height / 2} />}
        {item.label && <text x={item.x + item.width / 2} y={item.y + item.height / 2} dominantBaseline="middle"
          textAnchor="middle">{item.label}</text>}
      </g>)}
    </svg>
  </figure>;
}

function Memory({ title, min, max, pointer, segments }: z.infer<typeof memory>) {
  const id = useId();
  const position = (value: number) => 56 + (value - min) / (max - min) * 490;
  const inRange = pointer !== undefined && pointer >= min && pointer < max;
  return <figure className="diagram memory">
    <figcaption>{title}</figcaption>
    <svg viewBox="0 0 602 84" role="img" aria-labelledby={`${id}-title ${id}-description`}>
      <title id={`${id}-title`}>{title}</title>
      <desc id={`${id}-description`}>{`Address range ${min} to ${max} exclusive. ${segments.map((part) =>
        `${part.label}: ${part.start} to ${part.end} exclusive.`).join(" ")} ${inRange ? `Pointer at ${pointer}.` : ""}`}</desc>
      <rect x="56" y="30" width="490" height="24" rx="5" fill="#eeedf4" />
      {segments.map(({ start, end, tone }, i) => <rect key={i} className={`memory-segment tone-${tone}`}
        x={position(start)} y="30" width={position(end) - position(start)} height="24" rx="3" />)}
      {inRange && <g className="memory-pointer"><path d={`M${position(pointer)} 29v29`} />
        <text x={position(pointer)} y="20" textAnchor="middle">{pointer}</text></g>}
      <text x="56" y="73">{min}</text><text x="546" y="73" textAnchor="end">{max}</text>
    </svg>
    <ul className="chart-legend">{segments.map((part, i) => <li key={i}>
      <span className={`tone-${part.tone}`} aria-hidden="true" />{part.label} [{part.start}, {part.end})
    </li>)}</ul>
  </figure>;
}

export function registerVisualizations(registry: Registry) {
  registry
    .register("lineChart", { ...contracts.lineChart, render: ({ props }) => <Chart {...props} kind="line" /> })
    .register("barChart", { ...contracts.barChart, render: ({ props }) => <Chart {...props} kind="bar" /> })
    .register("pieChart", { ...contracts.pieChart, render: ({ props }) => <Chart {...props} kind="pie" /> })
    .register("flowchart", { ...contracts.flowchart, render: ({ props }) => <Diagram {...props} /> })
    .register("svg", { ...contracts.svg, render: ({ props }) => <Diagram {...props} /> })
    .register("memory", { ...contracts.memory, render: ({ props }) => <Memory {...props} /> })
    .register("metric", {
      ...contracts.metric, render: ({ props }) => <div className={`metric tone-${props.tone}`}>
        <span>{props.label}</span><strong>{props.value}{props.unit && <small> {props.unit}</small>}</strong>
      </div>,
    })
    .register("timeline", {
      ...contracts.timeline, render: ({ props }) => <figure><figcaption>{props.title}</figcaption><ol className="timeline">
        {props.entries.map((entry, i) => <li key={i}><span>{entry.time}</span><strong>{entry.title}</strong>
          {entry.text && <p>{entry.text}</p>}</li>)}
      </ol></figure>,
    });
}
