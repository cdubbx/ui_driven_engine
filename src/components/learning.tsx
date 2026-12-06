import { useId, useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";
import type { Json } from "../engine/expression";
import { usesQuizAttempts } from "../engine/quiz";
import type { Registry } from "../engine/registry";
import { contracts, quizItem, range } from "./contracts";
import { GradedQuiz } from "./graded-quiz";
import { Button } from "./ui/button";

type Answer = number | string;
type QuestionData = { prompt: string; explanation?: string; options?: string[]; correct: string; check: (value: Answer) => boolean };
const answerRecord = z.strictObject({
  signature: z.string(), answer: z.string().max(300).or(z.number().int().min(0).max(11)), correct: z.boolean().nullable(),
});
type AnswerRecord = z.infer<typeof answerRecord>;

function signature(item: z.infer<typeof quizItem>) {
  // Stable across JSONB property ordering. Changed prompts, choices or keys invalidate old grades.
  const question = item.question;
  const key = "options" in question ? [question.options, question.answer] : "answers" in question ? question.answers : question.answer;
  const input = JSON.stringify([item.kind, question.prompt, key]);
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) hash = Math.imul(hash ^ input.charCodeAt(i), 16777619);
  return `${input.length}-${hash >>> 0}`;
}

function savedAnswer(raw: Json, signature: string) {
  const parsed = answerRecord.safeParse(raw);
  return parsed.success && parsed.data.signature === signature ? parsed.data : null;
}

function RadioGroup({ label, options, value, setValue }: z.infer<typeof contracts.radioGroup.schema> & {
  value: Json; setValue: (value: string) => void;
}) {
  const name = useId();
  return <fieldset className="question">
    <legend>{label}</legend>
    {options.map((option) => <label key={option.value} className="option">
      <input type="radio" name={name} value={option.value} checked={value === option.value}
        onChange={() => setValue(option.value)} />{option.label}
    </label>)}
  </fieldset>;
}

function Question({ item, saved, store }: {
  item: z.infer<typeof quizItem>; saved: Json; store: (answer: AnswerRecord) => void;
}) {
  const key = signature(item);
  const { prompt, explanation, options, correct, check } = questionData(item);
  const id = useId();
  const [record, setRecord] = useState(() => savedAnswer(saved, key));
  const active = record?.signature === key ? record : null;
  const answer = active?.answer ?? "";
  const result = active?.correct;
  function update(value: Answer, correct: boolean | null) {
    const next = { signature: key, answer: value, correct };
    setRecord(next);
    store(next);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (answer === "" || typeof answer === "string" && !answer.trim()) return;
    update(answer, check(answer));
  }
  return <form className="question stack" onSubmit={submit}>
    <fieldset><legend>{prompt}</legend>
      {options ? options.map((option, i) => <label key={i} className="option">
        <input type="radio" name={id} value={i} checked={answer === i} required
          onChange={() => update(i, null)} />{option}
      </label>) : <input aria-label={prompt} value={answer} required maxLength={300}
        onChange={(event) => update(event.target.value, null)} />}
    </fieldset>
    <Button type="submit">Check answer</Button>
    <div className="feedback" aria-live="polite">{result != null && <>
      <p>{result ? "Correct." : "Incorrect."} {explanation}</p>
      <p>Your answer: {typeof answer === "number" ? options?.[answer] : answer}</p>
      <p>Correct answer: {correct}</p>
    </>}</div>
  </form>;
}

function questionData(item: z.infer<typeof quizItem>): QuestionData {
  if (item.kind === "multipleChoice") {
    const { answer, ...props } = item.question;
    return { ...props, correct: props.options[answer], check: (value) => value === answer };
  }
  if (item.kind === "trueFalse") {
    const { answer, ...props } = item.question;
    return { ...props, options: ["True", "False"], correct: answer ? "True" : "False", check: (value) => value === (answer ? 0 : 1) };
  }
  const { answers, ...props } = item.question;
  const normalize = (value: string) => value.trim().toLowerCase();
  return { ...props, correct: answers.join(" / "), check: (value) => typeof value === "string" && answers.some((answer) => normalize(answer) === normalize(value)) };
}

function Quiz({ questions, saved, save }: { questions: z.infer<typeof quizItem>[]; saved: Json; save: (value: Json) => void }) {
  const [records, setRecords] = useState<Json[]>(() => Array.isArray(saved) ? saved : []);
  const [attempt, setAttempt] = useState(0);
  const results = questions.map((question, index) => savedAnswer(records[index] ?? null, signature(question)));
  const answered = results.filter((answer) => answer?.correct != null).length;
  const correct = results.filter((answer) => answer?.correct === true).length;
  return <section className="stack">
    <label className="stack">Questions graded <progress value={answered} max={questions.length} /></label>
    <p aria-live="polite">{answered} of {questions.length} graded · {correct} correct</p>
    {questions.map((item, index) => <Question key={`${attempt}-${index}-${signature(item)}`} item={item}
      saved={results[index]} store={(answer) => {
        const next = results.map((value, i) => i === index ? answer : value);
        setRecords(next);
        save(next);
      }} />)}
    <Button variant="outline" onClick={() => { setAttempt((value) => value + 1); setRecords([]); save([]); }}>Restart quiz</Button>
  </section>;
}

function Steps({ labels, children, saved, save }: {
  labels: string[]; children: ReactNode[]; saved: Json; save: (value: Json) => void;
}) {
  const [position, setPosition] = useState(() => typeof saved === "string" ? Math.max(0, labels.indexOf(saved)) : 0);
  function advance(next: number) {
    setPosition(next);
    save(labels[next]);
  }
  if (labels.length !== children.length) return <p role="alert">Steps need one label per child.</p>;
  const active = Math.min(position, labels.length - 1);
  return <section className="stack">
    <p aria-live="polite"><strong>{labels[active]}</strong> · Step {active + 1} of {labels.length}</p>
    {children[active]}
    <div className="lesson-row">
      <Button variant="outline" disabled={active === 0} onClick={() => advance(active - 1)}>Previous</Button>
      <Button disabled={active === labels.length - 1} onClick={() => advance(active + 1)}>Next step</Button>
    </div>
  </section>;
}

function NumberControl({ label, min, max, step, value, setValue }:
  z.infer<typeof range> & { value: number; setValue: (value: number) => void }) {
  const [draft, setDraft] = useState<{ source: number; text: string }>();
  return <label className="control">{label}
    <input type="number" min={min} max={max} step={step}
      value={draft?.source === value ? draft.text : value} onBlur={() => setDraft(undefined)}
      onChange={(event) => {
        const input = event.currentTarget;
        if (input.validity.valid && Number.isFinite(input.valueAsNumber)) {
          setDraft({ source: input.valueAsNumber, text: input.value });
          setValue(input.valueAsNumber);
        } else setDraft({ source: value, text: input.value });
      }} />
  </label>;
}

export function registerLearning(registry: Registry) {
  registry
    .register("slider", {
      ...contracts.slider, render: ({ props, value, setValue }) => <label className="control">
        <span>{props.label}<strong>{String(value)}</strong></span>
        <input aria-label={props.label} type="range" min={props.min} max={props.max} step={props.step}
          value={Number(value)} onChange={(event) => setValue(event.currentTarget.valueAsNumber)} />
      </label>,
    })
    .register("textInput", {
      ...contracts.textInput, render: ({ props, value, setValue }) => <label className="control">{props.label}
        <input type="text" value={String(value)} maxLength={props.maxLength}
          onChange={(event) => setValue(event.currentTarget.value)} />
      </label>,
    })
    .register("numberInput", {
      ...contracts.numberInput, render: ({ props, value, setValue }) => <NumberControl {...props} value={Number(value)} setValue={setValue} />,
    })
    .register("dropdown", {
      ...contracts.dropdown, render: ({ props, value, setValue }) => <label className="control">{props.label}
        <select value={String(value)} onChange={(event) => setValue(event.currentTarget.value)}>
          {!props.options.some((option) => option.value === value) && <option disabled value={String(value)}>Select an option</option>}
          {props.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>,
    })
    .register("radioGroup", {
      ...contracts.radioGroup, render: ({ props, value, setValue }) => <RadioGroup {...props} value={value} setValue={setValue} />,
    })
    .register("checkbox", {
      ...contracts.checkbox, render: ({ props, value, setValue }) => <label className="option">
        <input type="checkbox" checked={value === true} onChange={(event) => setValue(event.currentTarget.checked)} />{props.label}
      </label>,
    })
    .register("button", {
      ...contracts.button, render: ({ props, emit }) => <Button variant={props.variant} onClick={() => emit("click")}>{props.label}</Button>,
    })
    .register("flashcard", {
      ...contracts.flashcard, render: function Flashcard({ props, saved, save }) {
        const [opened, setOpened] = useState(saved === true);
        return <details className="flashcard" open={opened} onToggle={(event) => {
          const next = event.currentTarget.open;
          if (next !== opened) { setOpened(next); save(next); }
        }}><summary>{props.prompt}<span>Reveal answer</span></summary><p>{props.answer}</p></details>;
      },
    })
    .register("multipleChoice", {
      ...contracts.multipleChoice, render: ({ props, saved, save }) => <Question item={{ kind: "multipleChoice", question: props }} saved={saved} store={save} />,
    })
    .register("trueFalse", {
      ...contracts.trueFalse, render: ({ props, saved, save }) => <Question item={{ kind: "trueFalse", question: props }} saved={saved} store={save} />,
    })
    .register("textQuestion", {
      ...contracts.textQuestion, render: ({ props, saved, save }) => <Question item={{ kind: "textQuestion", question: props }} saved={saved} store={save} />,
    })
    .register("quiz", {
      ...contracts.quiz, render: ({ props, saved, save, gradedQuiz }) => usesQuizAttempts(props.grading)
        ? <GradedQuiz grading={props.grading} questions={props.questions} saved={saved} save={save} gradedQuiz={gradedQuiz} />
        : <Quiz questions={props.questions} saved={saved} save={save} />,
    })
    .register("steps", {
      ...contracts.steps, render: ({ props, children, saved, save }) => <Steps labels={props.labels} saved={saved} save={save}>{children}</Steps>,
    })
    .register("progress", {
      ...contracts.progress, render: ({ props }) => <label className="stack">{props.label}<progress value={props.value} max={props.max} /></label>,
    });
}
