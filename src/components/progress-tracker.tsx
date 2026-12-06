import { useId, useRef, useState } from "react";
import { trackerSummary, type TrackerProps } from "../engine/progress-tracker";
import type { ComponentContext, Registry } from "../engine/registry";
import { contracts } from "./contracts";

function ProgressTracker({ props, tracker }: ComponentContext<TrackerProps>) {
  const { title, description, groups, config, footer } = props;
  const heading = useId();
  const descriptionId = useId();
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [problem, setProblem] = useState("");
  const requests = useRef(new Set<string>());
  const stored = new Map(tracker?.completions.map((item) => [item.itemId, item.completed]));
  const isComplete = (id: string) => Object.hasOwn(pending, id) ? pending[id] :
    tracker ? stored.get(id) ?? false : Object.hasOwn(local, id) && local[id];
  const { total, completed, percentage, counts } = trackerSummary(groups, isComplete);

  async function toggle(itemId: string) {
    const next = !isComplete(itemId);
    if (requests.current.has(itemId) || (!next && !config.allowUncomplete)) return;
    if (!tracker) {
      setLocal((prior) => ({ ...prior, [itemId]: next }));
      return;
    }
    requests.current.add(itemId);
    setProblem("");
    setPending((prior) => ({ ...prior, [itemId]: next }));
    try {
      await tracker.setCompleted(itemId, next);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Completion could not be saved.");
    } finally {
      requests.current.delete(itemId);
      setPending((prior) => {
        const remaining = { ...prior };
        delete remaining[itemId];
        return remaining;
      });
    }
  }

  return <section className="progress-tracker" data-theme={config.theme} aria-labelledby={heading}
    aria-describedby={description ? descriptionId : undefined}>
    <header className="tracker-header">
      <div>
        <h2 id={heading}>{title}</h2>
        {description && <p className="tracker-muted" id={descriptionId}>{description}</p>}
      </div>
      {config.showTotalCount && <output className="tracker-muted tracker-count" aria-label="Overall completed count">
        {completed}/{total} {config.itemUnit}
      </output>}
    </header>
    {config.showPercentage && <p className="tracker-percent">{percentage}%</p>}
    {config.showProgressBar && <progress className="tracker-bar" value={completed} max={total || 1}
      aria-label={`${title} completion`} aria-valuetext={`${completed} of ${total} completed`} />}
    {!groups.length && <p className="tracker-muted">No groups yet.</p>}
    {groups.map((group, index) => <section key={group.id} className="tracker-group" aria-labelledby={`${heading}-${group.id}`}>
      <div className="tracker-group-header">
        <h3 id={`${heading}-${group.id}`}>{group.title}</h3>
        {config.showGroupCounts && <span className="tracker-muted tracker-count">{counts[index].completed}/{counts[index].total}</span>}
      </div>
      {!group.items.length && <p className="tracker-muted">No items yet.</p>}
      <div className="tracker-items">
        {group.items.map((item) => {
          const checked = isComplete(item.id);
          return <button className="tracker-tile" type="button" key={item.id} aria-label={item.label}
            aria-pressed={checked} aria-disabled={Object.hasOwn(pending, item.id) || (checked && !config.allowUncomplete) || undefined}
            aria-describedby={item.description ? `${heading}-item-${item.id}` : undefined}
            onClick={() => void toggle(item.id)}>
            <span className="tracker-tile-label">{checked && <span aria-hidden="true">✓ </span>}{item.label}</span>
            {item.description && <span className="tracker-item-description" id={`${heading}-item-${item.id}`}>{item.description}</span>}
          </button>;
        })}
      </div>
    </section>)}
    {footer && <p className="tracker-muted">{footer}</p>}
    {Object.keys(pending).length > 0 && <p className="tracker-muted" role="status">Saving tracker progress…</p>}
    {problem && <p className="runtime-error" role="alert">{problem}</p>}
  </section>;
}

export function registerProgressTracker(registry: Registry) {
  registry.register("progressTracker", { ...contracts.progressTracker, render: ProgressTracker });
}
