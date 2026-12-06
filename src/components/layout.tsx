import { useId, useRef, useState, type ReactNode } from "react";
import type { Registry } from "../engine/registry";
import { contracts } from "./contracts";

function Tabs({ labels, children }: { labels: string[]; children: ReactNode[] }) {
  const id = useId();
  const [selected, setSelected] = useState(0);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  if (!children.length || labels.length !== children.length) return <p role="alert">Tabs need one label per child.</p>;
  const active = Math.min(selected, labels.length - 1);
  return <>
    <div className="tablist" role="tablist" aria-label="Lesson sections">
      {labels.map((name, i) => <button key={i} type="button" role="tab" id={`${id}-tab-${i}`}
        ref={(element) => { buttons.current[i] = element; }} aria-selected={i === active}
        aria-controls={`${id}-panel-${i}`} tabIndex={i === active ? 0 : -1} onClick={() => setSelected(i)}
        onKeyDown={(event) => {
          const indices: Record<string, number> = {
            ArrowLeft: (i + labels.length - 1) % labels.length, ArrowRight: (i + 1) % labels.length,
            Home: 0, End: labels.length - 1,
          };
          if (!Object.hasOwn(indices, event.key)) return;
          event.preventDefault();
          setSelected(indices[event.key]);
          buttons.current[indices[event.key]]?.focus();
        }}>{name}</button>)}
    </div>
    {children.map((child, i) => <div key={i} role="tabpanel" id={`${id}-panel-${i}`}
      aria-labelledby={`${id}-tab-${i}`} hidden={i !== active} tabIndex={0}>{child}</div>)}
  </>;
}

export function registerLayout(registry: Registry) {
  registry
    .register("container", { ...contracts.container, render: ({ children }) => <div className="stack">{children}</div> })
    .register("column", { ...contracts.column, render: ({ children }) => <div className="stack">{children}</div> })
    .register("row", { ...contracts.row, render: ({ children }) => <div className="lesson-row">{children}</div> })
    .register("grid", {
      ...contracts.grid, render: ({ props, children }) => <div className="lesson-grid" style={{ "--columns": props.columns } as React.CSSProperties}>{children}</div>,
    })
    .register("card", {
      ...contracts.card, render: ({ props, children }) => <section className="lesson-card stack">{props.title && <h2>{props.title}</h2>}{children}</section>,
    })
    .register("tabs", {
      ...contracts.tabs, render: ({ props, children }) => <Tabs labels={props.labels}>{children}</Tabs>,
    })
    .register("accordion", {
      ...contracts.accordion, render: ({ props, children }) => props.labels.length === children.length
        ? <div className="stack">{children.map((child, i) => <details key={i}><summary>{props.labels[i]}</summary>{child}</details>)}</div>
        : <p role="alert">Accordion needs one label per child.</p>,
    });
}
