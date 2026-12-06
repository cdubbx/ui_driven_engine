"use client";

import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { registry } from "../components/registry";
import { Button } from "../components/ui/button";
import { parseDocument, type Document } from "../engine/document";
import type { Json, Scope } from "../engine/expression";
import type { QuizAttempt } from "../engine/quiz";
import type { TrackerCompletion } from "../engine/progress-tracker";
import { DocumentRenderer, type WidgetProgress } from "../engine/renderer";
import { createSession } from "../engine/session";
import type { Lesson, Progress } from "../server/contracts";
import { request } from "./api";

export type ProgressFlush = MutableRefObject<(() => Promise<void>) | null>;

const empty: Progress = { completionStatus: "in_progress", componentState: {}, assessmentResults: {}, notes: "" };
function record(value: Json | undefined): Scope {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
}

function PersistedSession({ lesson, document, original, trackerProgress, attempts, recordAttempt, flushRef, onReset }: {
  lesson: Lesson; document: Document; original: Progress | null; trackerProgress: TrackerCompletion[]; attempts: QuizAttempt[]; recordAttempt: (attempt: QuizAttempt) => void; flushRef: ProgressFlush; onReset: () => void;
}) {
  const [session] = useState(() => createSession(document, record(original?.componentState.bindings)));
  const [completions, setCompletions] = useState(trackerProgress);
  const trackerWrites = useRef(new Set<Promise<void>>());
  const [progress, setProgress] = useState(() => original ?? empty);
  const [saveStatus, setSaveStatus] = useState("");
  const [problem, setProblem] = useState("");
  const [resetting, setResetting] = useState(false);
  const live = useRef(progress);
  const pending = useRef(false);
  const sending = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const queue = useRef<Promise<void>>(Promise.resolve());

  function flush(): Promise<void> {
    clearTimeout(timer.current);
    const operation = queue.current.catch(() => undefined).then(async () => {
      if (!pending.current) return;
      pending.current = false;
      sending.current = true;
      const latest = live.current;
      const input = {
        ...latest, expectedVersion: lesson.version, id: lesson.id,
        componentState: { ...latest.componentState, bindings: session.getState() },
      };
      try {
        await request("save-progress", input);
        setProblem("");
        if (!pending.current) setSaveStatus("Progress saved");
      } catch (error) {
        pending.current = true;
        setSaveStatus("");
        setProblem((error as Error).message);
        throw error;
      } finally { sending.current = false; }
    });
    queue.current = operation;
    return operation;
  }

  async function flushAll() {
    await Promise.all([flush(), ...trackerWrites.current]);
  }

  function setTrackerCompleted(componentId: string, itemId: string, completed: boolean) {
    const write = request("set-tracker-item", { id: lesson.id, expectedVersion: lesson.version, componentId, itemId, completed })
      .then((saved) => {
        setCompletions((prior) => [...prior.filter((item) => item.componentId !== componentId || item.itemId !== itemId), saved]);
      })
      .finally(() => trackerWrites.current.delete(write));
    trackerWrites.current.add(write);
    return write;
  }

  function submitGradedQuiz(componentId: string, attemptId: string, answers: number[]) {
    const submission = request("submit-quiz", { id: lesson.id, expectedVersion: lesson.version, componentId, attemptId, answers })
      .then((attempt) => {
        recordAttempt(attempt);
        return attempt;
      });
    // Navigation shares the same pending-write barrier as tracker changes.
    const write = submission.then(() => undefined).finally(() => trackerWrites.current.delete(write));
    trackerWrites.current.add(write);
    void write.catch(() => undefined);
    return submission;
  }

  function schedule() {
    pending.current = true;
    setSaveStatus("Saving progress…");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush().catch(() => undefined); }, 350);
  }

  function change(next: Progress) {
    live.current = next;
    setProgress(next);
    schedule();
  }

  useEffect(() => {
    const unsubscribe = session.subscribe((value, previous) => { if (value !== previous) schedule(); });
    flushRef.current = flushAll;
    const pagehide = () => {
      if (!pending.current || sending.current) return;
      const latest = live.current;
      const body = JSON.stringify({
        ...latest, expectedVersion: lesson.version, id: lesson.id,
        componentState: { ...latest.componentState, bindings: session.getState() },
      });
      if (new TextEncoder().encode(body).byteLength < 60_000) {
        void fetch("/api/workspace/save-progress", { method: "POST", body, keepalive: true,
          headers: { "Content-Type": "application/json" } }).catch(() => undefined);
      }
    };
    window.addEventListener("pagehide", pagehide);
    return () => {
      unsubscribe();
      flushRef.current = null;
      clearTimeout(timer.current);
      window.removeEventListener("pagehide", pagehide);
    };
  // Each mounted reader owns a fixed lesson version and store.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const widgets: WidgetProgress = {
    assessment: progress.assessmentResults,
    interaction: record(progress.componentState.widgets),
    record(kind, key, value) {
      const current = live.current;
      if (kind === "assessment") {
        change({ ...current, assessmentResults: { ...current.assessmentResults, [key]: value } });
      } else {
        change({ ...current, componentState: { ...current.componentState,
          widgets: { ...record(current.componentState.widgets), [key]: value } } });
      }
    },
  };

  const standalone = document.root.type === "progressTracker";
  return <div className={standalone ? "tracker-reader" : "reader-body"}>
    <div inert={resetting}>
      <DocumentRenderer document={document} registry={registry} session={session} progress={widgets}
        trackers={{ completions, setCompleted: setTrackerCompleted }} quizzes={{ attempts, submit: submitGradedQuiz }} />
    </div>
    {!standalone && <section className="reader-progress stack" aria-labelledby="progress-title">
      <h2 id="progress-title">Learning progress</h2>
      <label className="option"><input type="checkbox" disabled={resetting} checked={progress.completionStatus === "completed"}
        onChange={(event) => change({ ...live.current, completionStatus: event.currentTarget.checked ? "completed" : "in_progress" })} />
        Mark lesson complete</label>
      <label className="control">My notes<textarea disabled={resetting} value={progress.notes} maxLength={10_000} rows={3}
        onChange={(event) => change({ ...live.current, notes: event.currentTarget.value })} /></label>
      <div className="lesson-row">
        <Button variant="outline" disabled={resetting} onClick={() => void flushAll().catch(() => undefined)}>Save progress</Button>
        <Button variant="ghost" disabled={resetting} onClick={async () => {
          if (!window.confirm("Reset this lesson’s saved interactions, tracker completions, grades and notes?")) return;
          setResetting(true);
          clearTimeout(timer.current);
          pending.current = false;
          try {
            await Promise.allSettled([queue.current, ...trackerWrites.current]);
            await request("reset-progress", { id: lesson.id, expectedVersion: lesson.version });
            onReset();
          } catch (error) {
            setProblem((error as Error).message);
          } finally {
            setResetting(false);
          }
        }}>Reset progress</Button>
      </div>
      {problem && <p className="form-error" role="alert">{problem}</p>}
      <p role="status">{saveStatus}</p>
    </section>}
  </div>;
}

export function LessonReader({ lesson, progress, trackerProgress, quizAttempts, flushRef }: {
  lesson: Lesson; progress: Progress | null; trackerProgress: TrackerCompletion[]; quizAttempts: QuizAttempt[]; flushRef: ProgressFlush;
}) {
  const parsed = useMemo(() => parseDocument(lesson.source, registry), [lesson.source]);
  const [reset, setReset] = useState(0);
  const [attempts, setAttempts] = useState(quizAttempts);
  if (!parsed.document) return <p className="form-error" role="alert">{parsed.errors.join("\n")}</p>;
  return <PersistedSession key={reset} document={parsed.document} original={reset ? null : progress} trackerProgress={reset ? [] : trackerProgress} attempts={attempts} lesson={lesson}
    recordAttempt={(attempt) => setAttempts((prior) => [attempt, ...prior.filter((item) => item.id !== attempt.id || item.componentId !== attempt.componentId)])}
    flushRef={flushRef} onReset={() => setReset((count) => count + 1)} />;
}
