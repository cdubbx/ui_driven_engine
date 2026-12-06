import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { registry } from "../src/components/registry";
import { parseDocument } from "../src/engine/document";
import { DocumentRenderer } from "../src/engine/renderer";
import { createSession } from "../src/engine/session";
import example from "../src/examples/os_reading_tracker.json";

const parse = (value: unknown) => parseDocument(JSON.stringify(value), registry);
const tracker = example.root;
function show(source: unknown = example) {
  const result = parse(source);
  if (!result.document) throw Error(result.errors.join("\n"));
  const document = result.document;
  return render(<DocumentRenderer document={document} registry={registry} session={createSession(document)} />);
}

it("renders and derives totals, percentages, and group counts from item state", () => {
  show();
  const first = screen.getByRole("button", { name: "13" });
  const second = screen.getByRole("button", { name: "14" });
  expect(screen.getByText("0/27 chapters")).toBeTruthy();
  fireEvent.click(first);
  fireEvent.click(second);
  expect(first.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("2/27 chapters")).toBeTruthy();
  expect(screen.getByText("7%")).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "Memory Management" })).getByText("2/11")).toBeTruthy();
  const progress = screen.getByRole("progressbar") as HTMLProgressElement;
  expect([progress.value, progress.max]).toEqual([2, 27]);
  fireEvent.click(first);
  expect(first.getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByText("1/27 chapters")).toBeTruthy();
  expect(screen.getByText("4%")).toBeTruthy();
});

it("renders empty trackers and groups without invalid percentages", () => {
  const withGroups = (groups: unknown[]) => ({ ...example, root: { ...tracker, props: { ...tracker.props, groups } } });
  const first = show(withGroups([]));
  expect(screen.getByText("No groups yet.")).toBeTruthy();
  expect(screen.getByText("0%")).toBeTruthy();
  first.unmount();
  show(withGroups([{ id: "empty", title: "Empty", items: [] }]));
  expect(screen.getByText("No items yet.")).toBeTruthy();
  expect(screen.getByText("0/0")).toBeTruthy();
});

it("rejects duplicate IDs, missing IDs, and authored status", () => {
  const { props, ...node } = tracker;
  const first = props.groups[0];
  const duplicateGroups = [{ ...first }, { ...first, items: [] }];
  const duplicateItems = [{ ...first }, { ...first, id: "other", items: [first.items[0]] }];
  expect(parse({ ...example, root: { ...tracker, props: { ...props, groups: duplicateGroups } } }).errors?.join()).toMatch(/Duplicate group ID/);
  expect(parse({ ...example, root: { ...tracker, props: { ...props, groups: duplicateItems } } }).errors?.join()).toMatch(/Duplicate item ID/);
  expect(parse({ ...example, root: { type: node.type, props } }).errors?.join()).toMatch(/stable component ID/);
  const children = [{ type: "container", children: [tracker] }, { type: "container", children: [tracker] }];
  expect(parse({ ...example, root: { type: "container", children } }).errors?.join()).toMatch(/Duplicate stable component ID/);
  const groups = [{ ...first, items: [{ ...first.items[0], completed: true }] }];
  expect(parse({ ...example, root: { ...tracker, props: { ...props, groups } } }).errors?.join()).toMatch(/completed/);
});

it("honors display options and prevents uncompletion when disabled", () => {
  const props = { ...tracker.props, config: {
    allowUncomplete: false, showPercentage: false, showProgressBar: false, theme: "light",
  } };
  show({ ...example, root: { ...tracker, props } });
  const first = screen.getByRole("button", { name: "13" });
  fireEvent.click(first);
  fireEvent.click(first);
  expect(first.getAttribute("aria-pressed")).toBe("true");
  expect(first.getAttribute("aria-disabled")).toBe("true");
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(screen.queryByText("4%")).toBeNull();
  expect(screen.getByRole("region", { name: props.title }).getAttribute("data-theme")).toBe("light");
});
