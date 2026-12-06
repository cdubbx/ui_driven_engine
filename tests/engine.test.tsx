import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { registry } from "../src/components/registry";
import { componentSchemas } from "../src/components/contracts";
import { parseDocument, type Document } from "../src/engine/document";
import { evaluate, expression } from "../src/engine/expression";
import { Registry } from "../src/engine/registry";
import { DocumentRenderer } from "../src/engine/renderer";
import { commit, createSession, resolveScope } from "../src/engine/session";
import { examples } from "../src/playground/examples";

const minimal = { version: 1, metadata: { id: "test", title: "Test document" }, root: { type: "container" } };
const parse = (value: unknown) => parseDocument(JSON.stringify(value), registry);
function valid(value: unknown): Document {
  const result = parse(value);
  if (!result.document) throw new Error(result.errors.join("\n"));
  return result.document;
}

describe("document validation", () => {
  it.each(examples.map(({ document }) => [document.metadata.title, document] as const))("accepts %s", (_, document) => {
    expect(parse(document).errors).toBeUndefined();
  });

  it("reports malformed JSON, unsupported versions, invalid props, and unknown components", () => {
    expect(parseDocument("{", registry).errors?.[0]).toMatch(/JSON syntax/);
    expect(parse({ ...minimal, version: 2 }).errors?.[0]).toMatch(/version/);
    expect(parse({ ...minimal, root: { type: "unknown" } }).errors?.[0]).toMatch(/Unknown component/);
    expect(parse({ ...minimal, root: { type: "text", props: { text: 4 } } }).errors?.[0]).toMatch(/property "text"/);
  });

  it("rejects unsafe keys, malformed bindings, undeclared actions and cycles", () => {
    expect(parseDocument('{"__proto__":{}}', registry).errors?.[0]).toMatch(/reserved/);
    expect(parse({ ...minimal, root: { type: "text", props: { text: { $expr: { op: "alert", args: [] } } } } }).errors?.[0]).toMatch(/expression/);
    expect(parse({ ...minimal, root: {
      type: "button", props: { label: "Write" }, on: { click: [{ type: "set", key: "unknown", value: { literal: 1 } }] },
    } }).errors?.[0]).toMatch(/Undeclared action target/);
    expect(parse({ ...minimal, definitions: { loop: { type: "use", props: { name: "loop" } } } }).errors?.[0]).toMatch(/Recursive reference/);
  });

  it("rejects deep documents before recursive validation", () => {
    expect(parseDocument("[".repeat(65) + "]".repeat(65), registry).errors?.[0]).toMatch(/nesting/);
  });
});

describe("registry and recursive rendering", () => {
  it("uses the same contracts for stored documents and browser rendering", () => {
    expect(registry.list().sort()).toEqual(componentSchemas.list().sort());
    for (const type of componentSchemas.list()) expect(registry.get(type)?.schema).toBe(componentSchemas.get(type)?.schema);
  });

  it.each(examples.map(({ document }) => [document.metadata.id, document] as const))(
    "renders the initial example %s without runtime errors", (_, raw) => {
      const document = valid(raw);
      render(<DocumentRenderer document={document} registry={registry} session={createSession(document)} />);
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it("renders third-party registrations through the ordinary document path", () => {
    const custom = new Registry().register("badge", {
      schema: z.strictObject({ label: z.string() }), render: ({ props }) => <strong>{props.label}</strong>,
    });
    expect(() => custom.register("badge", { schema: z.strictObject({}), render: () => null })).toThrow(/duplicate/);
    const result = parseDocument(JSON.stringify({ ...minimal, root: { type: "badge", props: { label: "Registered" } } }), custom);
    expect(result.errors).toBeUndefined();
    const document = result.document!;
    render(<DocumentRenderer document={document} registry={custom} session={createSession(document)} />);
    expect(screen.getByText("Registered")).toBeTruthy();
  });

  it("resolves nested reusable definitions, repeat locals and conditions", () => {
    const document = valid({
      ...minimal, state: { show: false, values: ["One", "Two"] },
      definitions: { line: { type: "text", props: { text: { $expr: { get: ["local", "item"] } } } } },
      root: { type: "card", children: [{
        type: "use", props: { name: "line" }, when: { get: ["state", "show"] },
        repeat: { items: { get: ["state", "values"] }, as: "item" },
      }] },
    });
    const session = createSession(document);
    render(<DocumentRenderer document={document} registry={registry} session={session} />);
    expect(screen.queryByText("One")).toBeNull();
    act(() => commit(document, session, [], {}, { key: "show", value: true }));
    expect(screen.getByText("One")).toBeTruthy();
    expect(screen.getByText("Two")).toBeTruthy();
  });

  it("updates the address metric, diagram and protection exception on slider changes", () => {
    const document = valid(examples[0].document);
    render(<DocumentRenderer document={document} registry={registry} session={createSession(document)} />);
    expect(screen.getAllByText("1152").length).toBeGreaterThan(0);
    fireEvent.change(screen.getByRole("slider", { name: "Base register" }), { target: { value: "1088" } });
    expect(screen.getAllByText("1216")).toHaveLength(2);
    fireEvent.change(screen.getByRole("slider", { name: "Virtual address" }), { target: { value: "512" } });
    expect(screen.getByText("Protection exception")).toBeTruthy();
    expect(screen.queryByText("1216")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reset inputs" }));
    expect(screen.getAllByText("1152")).toHaveLength(2);
  });
});

describe("expressions and state", () => {
  it("short-circuits conditionals and boolean operations", () => {
    const tree = expression.parse({
      op: "if", args: [{ literal: true }, { op: "concat", args: [{ literal: "Value " }, { literal: 8 }] }, { get: ["missing"] }],
    });
    expect(evaluate(tree, {})).toBe("Value 8");
    expect(evaluate(expression.parse({ op: "and", args: [{ literal: false }, { get: ["missing"] }] }), {})).toBe(false);
  });

  it("does not evaluate JavaScript strings or access inherited or reserved properties", () => {
    const payload = "globalThis.compromised = true";
    expect(evaluate({ literal: payload }, {})).toBe(payload);
    expect(expression.safeParse({ op: "constructor", args: [] }).success).toBe(false);
    expect(expression.safeParse({ get: ["state", "__proto__"] }).success).toBe(false);
    expect(() => evaluate({ get: ["state", "constructor"] }, { state: {} })).toThrow(/Unknown path/);
    expect(() => evaluate({ get: ["state", "toString"] }, { state: {} })).toThrow(/Unknown path/);
    expect(() => evaluate({ op: "div", args: [{ literal: 1 }, { literal: 0 }] }, {})).toThrow(/finite/);
    expect(() => evaluate({ literal: 1 }, {}, { remaining: 0 })).toThrow(/work limit/);
  });

  it("keeps document sessions isolated and rolls back failed action batches", () => {
    const document = valid(examples[0].document);
    const first = createSession(document);
    const second = createSession(document);
    expect(() => commit(document, first, [
      { type: "set", key: "base", value: { literal: 0 } },
      { type: "set", key: "bounds", value: { literal: -1 } },
    ], {})).toThrow(/Minimum/);
    expect(first.getState().base).toBe(1024);
    commit(document, first, [
      { type: "set", key: "base", value: { literal: 0 } },
      { type: "set", key: "address", value: { get: ["computed", "physical"] } },
    ], {}, { key: "address", value: 15 });
    expect(resolveScope(document, first.getState()).computed.physical).toBe(15);
    expect(resolveScope(document, second.getState()).computed.physical).toBe(1152);
  });
});
