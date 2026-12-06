import { useId, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { gradeChoice, gradeChoices, type QuizAttempt, type QuizQuestion, type QuizResult } from "../engine/quiz";
import type { ComponentContext } from "../engine/registry";
import { Button } from "./ui/button";

const draftSchema = z.strictObject({
  answers: z.array(z.number().int().min(0).max(11).nullable()).max(20),
  afterAttempt: z.uuid().nullable(),
  checked: z.array(z.number().int().min(0).max(19)).max(20).default([]),
  pendingAttempt: z.uuid().nullable().default(null),
  checkedFor: z.string().optional(),
});
type Draft = z.output<typeof draftSchema>;
const emptyDraft: Draft = { answers: [], afterAttempt: null, checked: [], pendingAttempt: null };

function scoreLabel({ score, total }: QuizResult) {
  return `${score}/${total} (${Math.round(score * 100 / total)}%)`;
}

function ResultDetails({ question }: { question: QuizResult["results"][number] }) {
  return <>
    <p className={question.isCorrect ? "quiz-correct" : "quiz-incorrect"}>{question.isCorrect ? "Correct" : "Incorrect"}</p>
    <dl>
      <dt>Your answer</dt><dd>{question.selected}</dd>
      <dt>Correct answer</dt><dd>{question.correct}</dd>
    </dl>
    {question.explanation && <p>{question.explanation}</p>}
  </>;
}

function Feedback({ result }: { result: QuizResult }) {
  return <ol className="quiz-feedback stack">
    {result.results.map((question, index) => <li className="question stack" key={index}>
      <strong>{question.prompt}</strong>
      <ResultDetails question={question} />
    </li>)}
  </ol>;
}

function questionSetKey(questions: QuizQuestion[]) {
  const input = JSON.stringify(questions.map(({ question }) =>
    "options" in question ? [question.prompt, question.options, question.answer] : [question.prompt]));
  let hash = 2166136261;
  for (let index = 0; index < input.length; index++) hash = Math.imul(hash ^ input.charCodeAt(index), 16777619);
  return `${input.length}-${hash >>> 0}`;
}

export function GradedQuiz({ questions, grading, saved, save, gradedQuiz }: {
  questions: QuizQuestion[];
  grading: "question" | "submit";
  saved: ComponentContext<unknown>["saved"];
  save: ComponentContext<unknown>["save"];
  gradedQuiz?: ComponentContext<unknown>["gradedQuiz"];
}) {
  const prefix = useId();
  const perQuestion = grading === "question";
  const definition = questionSetKey(questions);
  const [draft, setDraft] = useState(() => {
    const restored = draftSchema.safeParse(saved);
    if (!restored.success) return emptyDraft;
    return restored.data.checkedFor != null && restored.data.checkedFor !== definition
      ? { ...emptyDraft, afterAttempt: restored.data.afterAttempt } : restored.data;
  });
  const [localAttempts, setLocalAttempts] = useState<QuizAttempt[]>([]);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState("");
  const attemptId = useRef<string | undefined>(undefined);
  const submitting = useRef(false);
  const history = gradedQuiz?.attempts ?? localAttempts;
  const latest = history[0];
  const result = latest && latest.id !== draft.afterAttempt ? latest : undefined;
  const matchesDefinition = draft.checkedFor == null || draft.checkedFor === definition;
  const answers = questions.map((item, index) => {
    const answer = matchesDefinition ? draft.answers[index] : null;
    return answer != null && item.kind === "multipleChoice" && answer < item.question.options.length ? answer : null;
  });
  const checked = matchesDefinition && perQuestion ? new Set(draft.checked.filter((index) =>
    index < questions.length && answers[index] !== null)) : new Set<number>();
  const remaining = perQuestion ? questions.length - checked.size : answers.filter((answer) => answer === null).length;

  function update(next: Draft) {
    setProblem("");
    const tagged = { ...next, checkedFor: definition };
    setDraft(tagged);
    save(tagged);
  }

  async function submit(selection: (number | null)[], id: string) {
    const selected = selection.filter((answer): answer is number => answer !== null);
    if (submitting.current || result || selected.length !== questions.length) return;
    submitting.current = true;
    setPending(true);
    setProblem("");
    try {
      if (gradedQuiz) await gradedQuiz.submit(id, selected);
      else {
        const grade = gradeChoices(questions, selected);
        if (!grade) throw new Error("Select one valid answer for every question.");
        setLocalAttempts((prior) => [{ ...grade, id, componentId: "preview", submittedAt: new Date().toISOString() }, ...prior]);
      }
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  function grade(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!perQuestion && remaining === 0) void submit(answers, attemptId.current ??= crypto.randomUUID());
  }

  function checkQuestion(index: number) {
    if (submitting.current || answers[index] === null || checked.has(index)) return;
    const nextChecked = [...checked, index];
    const final = nextChecked.length === questions.length;
    const id = final ? crypto.randomUUID() : null;
    update({ ...draft, answers, checked: nextChecked, pendingAttempt: id });
    if (id) void submit(answers, id);
  }

  function reset(afterAttempt = draft.afterAttempt) {
    attemptId.current = undefined;
    update({ ...emptyDraft, afterAttempt });
  }

  return <section className="graded-quiz stack" aria-label="Graded quiz">
    <form className="stack" onSubmit={grade}>
      <div className="quiz-submit">
        <p role="status">{result ? `Score: ${scoreLabel(result)}` : perQuestion
          ? `${checked.size} of ${questions.length} checked`
          : remaining ? `${remaining} ${remaining === 1 ? "question remains" : "questions remain"}` : "All questions answered"}</p>
        <div className="lesson-row">
          {!perQuestion && <Button type="submit" disabled={pending || !!result || remaining > 0}>{pending ? "Grading…" : "Grade quiz"}</Button>}
          {perQuestion && !result && remaining === 0 && draft.pendingAttempt && <Button disabled={pending}
            onClick={() => void submit(answers, draft.pendingAttempt!)}>{pending ? "Saving attempt…" : "Retry saving attempt"}</Button>}
          {result ? <Button variant="outline" onClick={() => reset(result.id)}>Start new attempt</Button>
            : <Button variant="outline" disabled={pending || answers.every((answer) => answer === null)} onClick={() => reset()}>Reset answers</Button>}
        </div>
      </div>
      {problem && <p className="form-error" role="alert">{problem}</p>}
      {result ? <Feedback result={result} /> : questions.map((item, index) => {
        if (item.kind !== "multipleChoice") return null;
        const selected = answers[index];
        const feedback = selected !== null && checked.has(index) ? gradeChoice(item, selected) : undefined;
        return <fieldset className="question" key={index} disabled={pending}>
          <legend>{item.question.prompt}</legend>
          {item.question.options.map((option, answer) => <label className="option" key={answer}>
            <input type="radio" name={`${prefix}-${index}`} value={answer} checked={selected === answer} disabled={!!feedback}
              onChange={() => {
                attemptId.current = undefined;
                update({ ...draft, checked: [...checked], pendingAttempt: null,
                  answers: answers.map((previous, position) => position === index ? answer : previous) });
              }} />
            {option}
          </label>)}
          {perQuestion && <Button variant="outline" disabled={selected === null || !!feedback}
            onClick={() => checkQuestion(index)}>Check answer</Button>}
          {feedback && <div className="quiz-question-feedback stack" aria-live="polite"><ResultDetails question={feedback} /></div>}
        </fieldset>;
      })}
    </form>
    {history.length > 0 && <section className="stack">
      <h3>Attempt history</h3>
      <ol className="quiz-history">
        {history.map((attempt, index) => <li key={attempt.id}>
          <details>
            <summary>Attempt {history.length - index} · {scoreLabel(attempt)}</summary>
            <Feedback result={attempt} />
          </details>
        </li>)}
      </ol>
    </section>}
  </section>;
}
