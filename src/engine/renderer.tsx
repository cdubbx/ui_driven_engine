"use client";

import { Fragment, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { isBinding, type Document, type Node } from "./document";
import { condition, evaluate, type Json, type Scope } from "./expression";
import { usesQuizAttempts, type QuizAttempt } from "./quiz";
import type { TrackerCompletion } from "./progress-tracker";
import type { Registry } from "./registry";
import { commit, resolveScope, type Session } from "./session";

type ProgressKind = "assessment" | "interaction";
export interface WidgetProgress {
  assessment: Scope;
  interaction: Scope;
  record: (kind: ProgressKind, key: string, value: Json) => void;
}

export interface TrackerProgress {
  completions: TrackerCompletion[];
  setCompleted: (componentId: string, itemId: string, completed: boolean) => Promise<void>;
}

export interface QuizProgress {
  attempts: QuizAttempt[];
  submit: (componentId: string, attemptId: string, answers: number[]) => Promise<QuizAttempt>;
}

export function DocumentRenderer({ document, registry, session, inspect = false, progress, trackers, quizzes }: {
  document: Document; registry: Registry; session: Session; inspect?: boolean; progress?: WidgetProgress; trackers?: TrackerProgress; quizzes?: QuizProgress;
}) {
  const state = useStore(session);
  const { computed, errors } = resolveScope(document, state);
  const [interactionError, setInteractionError] = useState("");
  const budget = { remaining: 15_000 };
  let nodes = 0;

  function render(node: Node, locals: Scope = {}, key = "root", path = "root", repeated = false): ReactNode {
    function instance(scope: Scope, instanceKey: string): ReactNode {
      if (++nodes > 1000) throw new Error("Render limit exceeded");
      const context = { state, computed, local: scope };
      if (node.when && !condition(node.when, context, budget)) return null;
      if (node.type === "use") {
        return render(document.definitions[node.props!.name as string], scope, instanceKey, path + "/use", repeated || !!node.repeat);
      }
      const entry = registry.get(node.type)!;
      const props = Object.fromEntries(Object.entries(node.props ?? {}).map(([name, value]) => [
        name, isBinding(value) ? evaluate(value.$expr, context, budget) : value,
      ]));
      const parsed = entry.schema.safeParse(props);
      if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join(", "));
      const value = node.bind ? state[node.bind] : null;
      if (entry.value && !entry.value.safeParse(value).success) throw new Error("Invalid bound state");
      const Renderer = entry.render;
      const children = node.children?.map((child, index) => {
        const key = child.id ?? String(index);
        return render(child, scope, key, `${path}/${key}`, repeated || !!node.repeat);
      }) ?? [];
      const attemptBased = node.type === "quiz" && usesQuizAttempts(parsed.data.grading);
      const widgetKey = entry.progress && (node.id || node.type === "quiz") && !repeated && !node.repeat
        ? attemptBased ? `quiz:${node.id}` : `${path}/${node.type}:${node.id ?? "anonymous"}`
        : undefined;
      const progressKind = entry.progress;
      const componentId = node.id;
      const tracker = entry.stableInstance && componentId && trackers ? {
        standalone: node === document.root,
        completions: trackers.completions.filter((item) => item.componentId === componentId),
        setCompleted: (itemId: string, completed: boolean) => trackers.setCompleted(componentId, itemId, completed),
      } : undefined;
      const gradedQuiz = attemptBased && componentId && quizzes ? {
        attempts: quizzes.attempts.filter((attempt) => attempt.componentId === componentId),
        submit: (id: string, answers: number[]) => quizzes.submit(componentId, id, answers),
      } : undefined;
      return <Renderer gradedQuiz={gradedQuiz} tracker={tracker} key={instanceKey} props={parsed.data} children={children} value={value}
        saved={widgetKey && progressKind ? progress?.[progressKind][widgetKey] ?? null : null}
        save={(next) => { if (widgetKey && progressKind) progress?.record(progressKind, widgetKey, next); }}
        emit={(event) => {
          if (!entry.events?.includes(event)) return;
          try {
            commit(document, session, node.on?.[event] ?? [], scope);
            setInteractionError("");
          } catch (error) {
            setInteractionError((error as Error).message);
          }
        }}
        setValue={(next) => {
          if (!node.bind || !entry.value) return;
          try {
            if (!entry.value.safeParse(next).success) throw new Error("Invalid input value");
            commit(document, session, node.on?.change ?? [], scope, { key: node.bind, value: next });
            setInteractionError("");
          } catch (error) {
            setInteractionError((error as Error).message);
          }
        }} />;
    }

    try {
      if (!node.repeat) return instance(locals, key);
      const { items, as, index } = node.repeat;
      const values = evaluate(items, { state, computed, local: locals }, budget);
      if (!Array.isArray(values) || values.length > 100) throw new Error("repeat needs an array of up to 100 items");
      return <Fragment key={key}>{values.map((value, position) => instance({
        ...locals, [as]: value, ...(index ? { [index]: position } : {}),
      }, String(position)))}</Fragment>;
    } catch (error) {
      if (nodes > 1000 || budget.remaining < 0) throw error;
      return <p className="runtime-error" key={key} role="alert">{node.type}: {(error as Error).message}</p>;
    }
  }

  let preview;
  try {
    preview = render(document.root);
  } catch (error) {
    preview = <p className="runtime-error" role="alert">{(error as Error).message}</p>;
  }
  return <>
    {errors.length > 0 && <p className="runtime-error" role="alert">{errors.join(" · ")}</p>}
    {interactionError && <p className="runtime-error" role="alert">{interactionError}</p>}
    {preview}
    {inspect && <details className="inspector" open>
      <summary>Document state</summary>
      <pre>{JSON.stringify({ state, computed }, null, 2)}</pre>
    </details>}
  </>;
}
