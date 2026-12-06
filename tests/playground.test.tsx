import { act, fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { expect, it } from "vitest";
import Playground from "../src/playground/playground";
import { examples } from "../src/playground/examples";

it("retains the last valid preview and applies new valid documents", () => {
  render(<Playground />);
  const editor = screen.getByRole("textbox", { name: "JSON document" });
  fireEvent.change(screen.getByRole("slider", { name: "Virtual address" }), { target: { value: "200" } });
  fireEvent.change(editor, { target: { value: "{" } });
  expect(screen.getByText("Showing the last valid document.")).toBeTruthy();
  expect(screen.getAllByText("1224")).toHaveLength(2);
  fireEvent.change(editor, { target: { value: JSON.stringify(examples[4].document) } });
  expect(screen.getByRole("heading", { name: "Binary, decimal & hexadecimal" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Format" }));
  expect((editor as HTMLTextAreaElement).value).toContain("\n  \"version\"");
  fireEvent.change(screen.getByRole("combobox", { name: "Input base" }), { target: { value: "16" } });
  const preview = within(screen.getByRole("region", { name: "Live preview" }));
  expect(preview.getByText("66")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "State" }));
  expect(screen.getByText("Document state")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  expect(preview.queryByText("66")).toBeNull();
});

it("supports keyboard tab navigation and correctly grades a quiz answer", () => {
  render(<Playground />);
  fireEvent.click(screen.getByRole("button", { name: /Multiprocessor scheduling/ }));
  fireEvent.keyDown(screen.getByRole("tab", { name: "Single queue" }), { key: "ArrowRight" });
  const active = screen.getByRole("tab", { name: "Multiple queues" });
  expect(active.getAttribute("aria-selected")).toBe("true");
  expect(document.activeElement).toBe(active);
  fireEvent.click(screen.getByRole("button", { name: /Active recall/ }));
  const question = screen.getByRole("group", { name: /What is the physical address/ });
  fireEvent.click(within(question).getByRole("radio", { name: "425" }));
  fireEvent.click(screen.getAllByRole("button", { name: "Check answer" })[0]);
  expect(screen.getByText(/Correct. 25 is inside/)).toBeTruthy();
  expect(screen.getByText(/1 of 3 graded/)).toBeTruthy();
});

it("keeps raw Markdown HTML and unsafe KaTeX links inert", () => {
  render(<Playground />);
  const doc = {
    version: 1, metadata: { id: "security", title: "Inert markup" }, root: {
      type: "container", children: [
        { type: "markdown", props: { text: '<img src=x onerror=alert(1)>\n\n[external](javascript:alert(1))' } },
        { type: "formula", props: { tex: "\\href{javascript:alert(1)}{test}" } },
      ],
    },
  };
  fireEvent.change(screen.getByRole("textbox", { name: "JSON document" }), { target: { value: JSON.stringify(doc) } });
  const preview = screen.getByRole("region", { name: "Live preview" });
  expect(preview.querySelector("img, a, script")).toBeNull();
  expect(within(preview).getByRole("heading", { name: "Inert markup" })).toBeTruthy();
});

it("passes the automated accessibility checks for the default playground", async () => {
  render(<Playground />);
  let violations: axe.Result[] = [];
  await act(async () => {
    const result = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
    violations = result.violations;
  });
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ target }) => target)])).toEqual([]);
});
