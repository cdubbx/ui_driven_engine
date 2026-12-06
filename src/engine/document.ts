import { z } from "zod";
import { expression, identifier, json, type Expression, type Json } from "./expression";
import { usesQuizAttempts } from "./quiz";
import { trackerId } from "./progress-tracker";
import type { SchemaRegistry } from "./registry";

export const SOURCE_LIMIT = 256_000;
export const binding = z.strictObject({ $expr: expression });
const reset = z.strictObject({ type: z.literal("reset") });
const set = z.strictObject({ type: z.literal("set"), key: identifier, value: expression });
export type Action = z.infer<typeof reset> | z.infer<typeof set>;
const action = z.discriminatedUnion("type", [reset, set]);
const rules = z.strictObject({
  kind: z.enum(["number", "integer", "string", "boolean", "array", "object", "null"]).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  maxLength: z.number().int().nonnegative().optional(),
  options: z.array(json).max(100).optional(),
}).refine((rule) => rule.min === undefined || rule.max === undefined || rule.min <= rule.max, "Minimum exceeds maximum");
export type Rules = z.infer<typeof rules>;

export interface Node {
  type: string;
  id?: string;
  props?: Record<string, Json | { $expr: Expression }>;
  children?: Node[];
  when?: Expression;
  repeat?: { items: Expression; as: string; index?: string };
  bind?: string;
  on?: Record<string, Action[]>;
}
const node: z.ZodType<Node> = z.lazy(() => z.strictObject({
  type: z.string().min(1).max(64),
  id: trackerId.optional(),
  props: z.record(identifier, z.union([binding, json])).optional(),
  children: z.array(node).max(100).optional(),
  when: expression.optional(),
  repeat: z.strictObject({ items: expression, as: identifier, index: identifier.optional() })
    .refine(({ as, index }) => as !== index, "Repeat aliases must differ").optional(),
  bind: identifier.optional(),
  on: z.record(identifier, z.array(action).min(1).max(20)).optional(),
}));

export const documentSchema = z.strictObject({
  version: z.literal(1),
  metadata: z.strictObject({
    id: identifier, title: z.string().min(1).max(120), description: z.string().max(500).optional(),
  }),
  state: z.record(identifier, json).default({}),
  validation: z.record(identifier, rules).default({}),
  computed: z.array(z.strictObject({ key: identifier, value: expression })).max(100).default([]),
  definitions: z.record(identifier, node).default({}),
  root: node,
});
export type Document = z.output<typeof documentSchema>;
export type ParseResult = { document: Document; errors?: never } | { document?: never; errors: string[] };

export function validateValue(value: Json, rule?: Rules) {
  const kind = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  if (rule?.kind && rule.kind !== kind && !(rule.kind === "integer" && Number.isSafeInteger(value))) {
    return `Expected ${rule.kind}`;
  }
  if (rule?.min !== undefined && (typeof value !== "number" || value < rule.min)) return `Minimum is ${rule.min}`;
  if (rule?.max !== undefined && (typeof value !== "number" || value > rule.max)) return `Maximum is ${rule.max}`;
  if (rule?.maxLength !== undefined && (typeof value !== "string" && !Array.isArray(value) || value.length > rule.maxLength)) {
    return `Maximum length is ${rule.maxLength}`;
  }
  if (rule?.options && !rule.options.some((option) => JSON.stringify(option) === JSON.stringify(value))) {
    return "Value is outside the allowed options";
  }
}

export function isBinding(value: unknown): value is { $expr: Expression } {
  return typeof value === "object" && value !== null && Object.hasOwn(value, "$expr");
}

export function parseDocument(source: string, registry: SchemaRegistry): ParseResult {
  if (source.length > SOURCE_LIMIT) return { errors: ["Source exceeds 256,000 characters"] };
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch (error) {
    return { errors: [`JSON syntax: ${(error as Error).message}`] };
  }

  // Bound untrusted input before using recursive schema parsers.
  const pending = [{ value: raw, depth: 0 }];
  let size = 0;
  while (pending.length) {
    const { value, depth } = pending.pop()!;
    if (++size > 20_000 || depth > 48) return { errors: ["Document exceeds the nesting or size limit"] };
    if (typeof value !== "object" || value === null) continue;
    if (Object.keys(value).some((key) => ["__proto__", "prototype", "constructor"].includes(key))) {
      return { errors: ["Document contains a reserved object key"] };
    }
    for (const child of Object.values(value)) pending.push({ value: child, depth: depth + 1 });
  }

  const parsed = documentSchema.safeParse(raw);
  if (!parsed.success) return { errors: parsed.error.issues.slice(0, 30).map((issue) => `${issue.path.join(".") || "document"}: ${issue.message}`) };
  const doc = parsed.data;
  const errors: string[] = [];
  const computed = new Set<string>();
  for (const { key } of doc.computed) {
    if (Object.hasOwn(doc.state, key) || computed.has(key)) errors.push(`computed.${key}: Duplicate state or computed key`);
    computed.add(key);
  }
  for (const [key, rule] of Object.entries(doc.validation)) {
    if (!Object.hasOwn(doc.state, key)) {
      errors.push(`validation.${key}: State key is undeclared`);
      continue;
    }
    const problem = validateValue(doc.state[key], rule);
    if (problem) errors.push(`state.${key}: ${problem}`);
  }

  const references = new Map<string, Set<string>>();
  const stableIds = new Set<string>();
  function check(component: Node, location: string, refs: Set<string>, reusable = false, repeated = false) {
    const report = (message: string) => errors.push(`${location}: ${message}`);
    if (component.type === "use") {
      const definition = component.props?.name;
      if (typeof definition !== "string" || !Object.hasOwn(doc.definitions, definition)) report("Unknown definition");
      else refs.add(definition);
      if (Object.keys(component.props ?? {}).length !== 1 || component.children?.length || component.bind || component.on) {
        report("use accepts only a literal name property");
      }
      return;
    }
    const entry = registry.get(component.type);
    if (!entry) {
      report(`Unknown component "${component.type}"`);
      return;
    }
    const submissionQuiz = component.type === "quiz" && usesQuizAttempts(component.props?.grading);
    const stableInstance = entry.stableInstance || submissionQuiz;
    if (stableInstance) {
      if (!component.id) report("This component requires a stable component ID");
      else if (stableIds.has(component.id)) report(`Duplicate stable component ID "${component.id}"`);
      else stableIds.add(component.id);
      if (reusable || repeated || component.repeat) report("Place this component directly in the lesson tree, outside definitions and repeats");
    }
    if (!entry.children && component.children?.length) report("This component cannot contain children");
    const props = component.props ?? {};
    let dynamic = false;
    for (const [key, value] of Object.entries(props)) {
      const shape = entry.schema.shape;
      if (!Object.hasOwn(shape, key)) {
        report(`Unknown property "${key}"`);
        continue;
      }
      if (isBinding(value)) {
        dynamic = true;
        if (stableInstance || (component.type === "quiz" && key === "grading")) report(`Property "${key}" must be literal for this component`);
        if (!binding.safeParse(value).success) report(`Invalid expression for "${key}"`);
      } else if (!shape[key].safeParse(value).success) report(`Invalid property "${key}"`);
    }
    if (!dynamic) {
      const result = entry.schema.safeParse(props);
      if (!result.success) report(result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "));
    } else {
      for (const [key, schema] of Object.entries(entry.schema.shape)) {
        if (!Object.hasOwn(props, key) && !(schema as z.ZodType).safeParse(undefined).success) report(`Missing property "${key}"`);
      }
    }

    if (component.bind) {
      if (!entry.value) report("This component does not support binding");
      else if (!Object.hasOwn(doc.state, component.bind)) report(`Undeclared state "${component.bind}"`);
      else if (!entry.value.safeParse(doc.state[component.bind]).success) report(`Incompatible initial state "${component.bind}"`);
    } else if (entry.value) report("Missing state binding");
    for (const [event, actions] of Object.entries(component.on ?? {})) {
      if (!entry.events?.includes(event)) report(`Unsupported event "${event}"`);
      for (const item of actions) {
        if (item.type === "set" && !Object.hasOwn(doc.state, item.key)) report(`Undeclared action target "${item.key}"`);
      }
    }
    component.children?.forEach((child, index) => check(child, `${location}.children.${index}`, refs, reusable, repeated || !!component.repeat));
    const ids = component.children?.flatMap((child) => child.id ? [child.id] : []) ?? [];
    if (new Set(ids).size !== ids.length) report("Sibling IDs must be unique");
  }
  check(doc.root, "root", new Set());
  for (const [name, definition] of Object.entries(doc.definitions)) {
    const refs = new Set<string>();
    check(definition, `definitions.${name}`, refs, true);
    references.set(name, refs);
  }
  const visited = new Set<string>();
  const active = new Set<string>();
  function visit(name: string) {
    if (active.has(name)) {
      errors.push(`definitions.${name}: Recursive reference`);
      return;
    }
    if (visited.has(name)) return;
    active.add(name);
    references.get(name)?.forEach(visit);
    active.delete(name);
    visited.add(name);
  }
  if (references.size > 100) errors.push("Too many definitions");
  else references.forEach((_, name) => visit(name));
  return errors.length ? { errors: errors.slice(0, 30) } : { document: doc };
}
