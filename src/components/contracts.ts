import { z } from "zod";
import { progressTrackerSchema } from "../engine/progress-tracker";
import type { ComponentContract } from "../engine/registry";

const label = z.string().min(1).max(300);
const text = z.string().max(16_000);
const tone = z.enum(["neutral", "info", "success", "warning", "danger"]).default("neutral");
const empty = z.strictObject({});
const labels = z.strictObject({ labels: z.array(label).min(1).max(30) });
const limits = z.strictObject({ label, min: z.number(), max: z.number(), step: z.number().positive().default(1) });
export const range = limits.refine(({ min, max }) => min < max, "Maximum must exceed minimum");
const choice = { prompt: label, explanation: text.optional() };
const multipleChoice = z.strictObject({
  ...choice, options: z.array(label).min(2).max(12), answer: z.number().int().nonnegative(),
}).refine(({ options, answer }) => answer < options.length, "Answer index is outside options");
const trueFalse = z.strictObject({ ...choice, answer: z.boolean() });
const textQuestion = z.strictObject({ ...choice, answers: z.array(label).min(1).max(12) });
export const quizItem = z.union([
  z.strictObject({ kind: z.literal("multipleChoice"), question: multipleChoice }),
  z.strictObject({ kind: z.literal("trueFalse"), question: trueFalse }),
  z.strictObject({ kind: z.literal("textQuestion"), question: textQuestion }),
]);

const datum = z.strictObject({ label, value: z.number() });
export const chart = z.strictObject({ title: label, data: z.array(datum).min(1).max(100), unit: z.string().max(40).optional() });
const coordinate = z.number().min(-2000).max(2000);
const point = { x: coordinate, y: coordinate };
const size = z.number().positive().max(2000);
export const edge = z.strictObject({ x1: coordinate, y1: coordinate, x2: coordinate, y2: coordinate, label: label.optional() });
export const shape = z.strictObject({
  ...point, kind: z.enum(["rect", "circle"]), width: size, height: size, label: label.optional(), tone,
});
const diagram = z.strictObject({
  title: label, description: text.min(1), width: size, height: size,
  shapes: z.array(shape).max(100).default([]), arrows: z.array(edge).max(100).default([]),
});
const segment = z.strictObject({
  label, start: z.number(), end: z.number(), tone,
}).refine(({ start, end }) => start < end, "Segment end must exceed its start");
export const memory = z.strictObject({
  title: label, min: z.number().default(0), max: z.number(), pointer: z.number().optional(),
  segments: z.array(segment).max(24),
}).refine(({ min, max, segments }) => max > min && segments.every(({ start, end }) => start >= min && end <= max),
  "Memory range must contain each segment");

const singleChoiceControl = {
    schema: z.strictObject({ label, options: z.array(z.strictObject({ value: label, label })).min(1).max(40) })
      .refine(({ options }) => new Set(options.map((item) => item.value)).size === options.length, "Options must have unique values"),
    value: z.string(), events: ["change"],
  } satisfies ComponentContract;

export const contracts = {
  progressTracker: { schema: progressTrackerSchema, stableInstance: true },
  text: { schema: z.strictObject({ text }) },
  heading: { schema: z.strictObject({ text, level: z.number().int().min(2).max(6).default(2) }) },
  markdown: { schema: z.strictObject({ text: text.max(8000) }) },
  code: { schema: z.strictObject({ text, language: label.optional() }) },
  formula: { schema: z.strictObject({ tex: label.max(300), display: z.boolean().default(true) }) },
  table: { schema: z.strictObject({
    caption: label, columns: z.array(label).min(1).max(20), rows: z.array(z.array(text).max(20)).max(100),
  }).refine((props) => props.rows.every((row) => row.length === props.columns.length), "Rows must match the column count") },
  callout: { schema: z.strictObject({ title: label.optional(), text, tone }) },
  divider: { schema: empty },
  container: { schema: empty, children: true },
  column: { schema: empty, children: true },
  row: { schema: empty, children: true },
  grid: { schema: z.strictObject({ columns: z.number().int().min(1).max(6).default(2) }), children: true },
  card: { schema: z.strictObject({ title: label.optional() }), children: true },
  tabs: { schema: labels, children: true },
  accordion: { schema: labels, children: true },
  slider: { schema: range, value: z.number(), events: ["change"] },
  numberInput: { schema: range, value: z.number(), events: ["change"] },
  textInput: {
    schema: z.strictObject({ label, maxLength: z.number().int().min(1).max(300).default(100) }),
    value: z.string(), events: ["change"],
  },
  dropdown: singleChoiceControl,
  radioGroup: singleChoiceControl,
  checkbox: { schema: z.strictObject({ label }), value: z.boolean(), events: ["change"] },
  button: { schema: z.strictObject({ label, variant: z.enum(["default", "outline", "ghost"]).default("default") }), events: ["click"] },
  flashcard: { schema: z.strictObject({ prompt: label, answer: text }), progress: "interaction" },
  multipleChoice: { schema: multipleChoice, progress: "assessment" },
  trueFalse: { schema: trueFalse, progress: "assessment" },
  textQuestion: { schema: textQuestion, progress: "assessment" },
  quiz: { schema: z.strictObject({
    questions: z.array(quizItem).min(1).max(20),
    grading: z.enum(["immediate", "question", "submit"]).default("immediate"),
  }).refine(({ grading, questions }) => grading === "immediate" || questions.every((q) => q.kind === "multipleChoice"),
    "Attempt-based grading requires multiple-choice questions"), progress: "assessment" },
  steps: { schema: labels, children: true, progress: "interaction" },
  progress: { schema: z.strictObject({ label, value: z.number().nonnegative(), max: z.number().positive().default(100) }) },
  lineChart: { schema: chart },
  barChart: { schema: chart },
  pieChart: { schema: chart.refine(({ data }) => data.some(({ value }) => value > 0) &&
    data.every(({ value }) => value >= 0), "Pie chart needs nonnegative values and a positive slice") },
  flowchart: { schema: diagram },
  svg: { schema: diagram },
  memory: { schema: memory },
  metric: { schema: z.strictObject({ label, value: z.string().max(300).or(z.number()), unit: label.optional(), tone }) },
  timeline: { schema: z.strictObject({
    title: label, entries: z.array(z.strictObject({ time: label, title: label, text: text.optional() })).max(100),
  }) },
} satisfies Record<string, ComponentContract>;

const schemaEntries = new Map<string, ComponentContract>(Object.entries(contracts));

export const componentSchemas = {
  get: (name: string) => schemaEntries.get(name),
  list: () => [...schemaEntries.keys()],
};
