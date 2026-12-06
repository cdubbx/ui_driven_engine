import { z } from "zod";
import { componentSchemas } from "../../components/contracts";
import { documentSchema, type Node } from "../../engine/document";
import { examples } from "../../playground/examples";
import { required } from "../errors";

const extraExamples: Record<string, Node> = {
  text: { type: "text", props: { text: "A short explanation." } },
  heading: { type: "heading", props: { text: "Memory protection" } },
  table: { type: "table", props: { caption: "Inputs", columns: ["Register", "Value"], rows: [["Base", "1024"]] } },
  row: { type: "row", children: [{ type: "text", props: { text: "Side by side" } }] },
  divider: { type: "divider" },
  multipleChoice: { type: "multipleChoice", props: { prompt: "Which is binary?", options: ["10₂", "10₁₆"], answer: 0 } },
  textQuestion: { type: "textQuestion", props: { prompt: "Name the upper bound rule.", answers: ["exclusive"] } },
  checkbox: { type: "checkbox", bind: "reviewed", props: { label: "I reviewed this section" } },
  quiz: { type: "quiz", id: "memory-quiz", props: { grading: "question", questions: [
    { kind: "multipleChoice", question: {
      prompt: "When can two free blocks be coalesced?", options: ["When they are adjacent in memory", "When they have the same size"],
      answer: 0, explanation: "Adjacent free blocks form one contiguous region.",
    } },
  ] } },
  progress: { type: "progress", props: { label: "Sections completed", value: 2, max: 5 } },
  pieChart: { type: "pieChart", props: { title: "Memory use", data: [{ label: "Used", value: 2 }, { label: "Free", value: 3 }] } },
  svg: { type: "svg", props: {
    title: "Memory cell", description: "A box points to a cell.", width: 320, height: 100,
    shapes: [{ kind: "rect", x: 15, y: 25, width: 100, height: 50, label: "Pointer" },
      { kind: "circle", x: 185, y: 25, width: 100, height: 50, label: "Cell" }],
    arrows: [{ x1: 115, y1: 50, x2: 185, y2: 50 }],
  } },
};

export function uiSchema() {
  return {
    version: 1,
    document: z.toJSONSchema(documentSchema, { io: "input" }),
    componentTypes: componentSchemas.list(),
    sourceLimit: 256_000,
    conventions: [
      'Send source as a string containing a complete JSON document. Validate it with validate_lesson before saving.',
      'Wrap a bound top-level property in {"$expr": expression}. Use list_supported_components and get_component_schema for literal props.',
      'Expression roots are state, computed and local. Computed definitions run in order.',
      'Use type "use" with props.name to render a named definition. Give persisted interactive components stable, unique IDs.',
      'For progressTracker, use literal properties and unique tracker, group and item IDs. Completion lives in the workspace and can be read with get_lesson_tracker_progress.',
      'For quiz authoring, grading question checks and autosaves individual answers and saves the completed attempt. Use a stable ID and literal multiple-choice questions. Discover quiz for other modes.',
      'JSON supports declarative operations, fixed UI components and plain educational content. Validation also checks references, events, types and resource limits.',
    ],
  };
}

export function supportedComponents() {
  return componentSchemas.list().map((type) => {
    const entry = componentSchemas.get(type)!;
    return { type, stableInstance: !!entry.stableInstance, children: !!entry.children, binding: !!entry.value, events: entry.events ?? [] };
  });
}

export function componentSchema(type: string) {
  const entry = required(componentSchemas.get(type), "Component");
  return {
    type, properties: z.toJSONSchema(entry.schema, { io: "input" }),
    ...(entry.stableInstance ? { requiresId: true, literalProperties: true, placement: "Direct lesson tree, outside reusable definitions and repeats." } : {}),
    ...(type === "quiz" ? { gradingModes: {
      immediate: { description: "Default. Grade each question independently and autosave progress in the workspace." },
      question: { description: "Check and autosave each question, then save the completed attempt automatically.", requiresId: true, literalProperties: true, questionKind: "multipleChoice" },
      submit: { description: "Grade all answers on submission and save the attempt.", requiresId: true, literalProperties: true, questionKind: "multipleChoice" },
    } } : {}),
    children: !!entry.children, events: entry.events ?? [],
    binding: entry.value ? z.toJSONSchema(entry.value, { io: "input" }) : null,
  };
}

export function componentExamples(type: string) {
  required(componentSchemas.get(type), "Component");
  const sampleNodes: Array<{ documentId: string; node: unknown }> = [];
  function visit(documentId: string, node: { type: string; children?: readonly unknown[] }) {
    if (node.type === type && sampleNodes.length < 4) sampleNodes.push({ documentId, node });
    for (const child of node.children ?? []) visit(documentId, child as typeof node);
  }
  for (const { document } of examples) {
    visit(document.metadata.id, document.root);
    if ("definitions" in document) {
      for (const definition of Object.values(document.definitions)) visit(document.metadata.id, definition);
    }
  }
  return {
    type, standaloneNode: extraExamples[type] ?? null, examples: sampleNodes,
    note: "Example nodes may refer to document state, computed values or repeat locals. Declare compatible state or use literals in a new document.",
  };
}
