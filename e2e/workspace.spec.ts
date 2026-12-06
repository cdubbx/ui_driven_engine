import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import axe from "axe-core";
import address from "../src/examples/address_translation.json";

test("a lesson created through authenticated MCP renders and restores progress in the workspace", async ({ page, request, baseURL }) => {
  await page.goto("/workspace");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Display name").fill("MCP learner");
  await page.getByLabel("Email").fill(`${randomUUID()}@example.test`);
  await page.getByLabel("Password").fill("an-example-test-password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your lesson library" })).toBeVisible();
  await page.getByRole("button", { name: /Account settings/ }).click();
  await page.getByLabel("Credential name").fill("Playwright MCP");
  await page.getByRole("button", { name: "Create credential" }).click();
  const secret = page.getByLabel("Credential shown once");
  await expect(secret).toBeVisible();
  const token = await secret.inputValue();
  await page.getByRole("button", { name: "Close" }).click();

  const unauthorized = await request.post("/api/mcp", {
    data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    headers: { Accept: "application/json, text/event-stream" },
  });
  expect(unauthorized.status()).toBe(401);
  const client = new Client({ name: "lesson-workspace-e2e", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL("/api/mcp", baseURL), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  }));
  try {
    async function call<T>(name: string, args: Record<string, unknown> = {}) {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError, JSON.stringify(result.content)).not.toBe(true);
      return (result.structuredContent as { result: T }).result;
    }
    const index = await client.listTools();
    expect(index.tools.map(({ name }) => name)).toContain("get_ui_schema");
    expect(await call("get_ui_schema")).toMatchObject({ version: 1, document: { type: "object" } });
    expect(await call("get_component_schema", { type: "slider" })).toMatchObject({ binding: { type: "number" } });
    expect(await call("get_component_examples", { type: "slider" })).toMatchObject({ examples: expect.any(Array) });
    expect(await call("get_folder_tree")).toEqual([]);
    const path = await call<{ id: string }>("create_folder", { name: "Operating Systems" });
    const folder = await call<{ id: string }>("create_folder", { name: "Memory Management", parentId: path.id });
    const source = JSON.stringify(address);
    expect(await call("validate_lesson", { source })).toMatchObject({ valid: true });
    const lesson = await call<{ id: string; title: string; url: string; folderPath: string[] }>("create_lesson", {
      folderId: folder.id, title: "MCP Base and Bounds", source,
    });
    expect(lesson.folderPath).toEqual(["Operating Systems", "Memory Management"]);
    expect(await call("get_lesson", { id: lesson.id })).toMatchObject({
      id: lesson.id, title: lesson.title, folderPath: lesson.folderPath, url: lesson.url,
    });
    await page.goto(lesson.url);
    await expect(page.getByRole("heading", { name: lesson.title })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByText("Memory Management")).toBeVisible();
    await page.addScriptTag({ content: axe.source });
    const violations = await page.evaluate(async () => {
      const audit = await (window as Window & { axe?: typeof axe }).axe!.run();
      return audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }));
    });
    expect(violations).toEqual([]);
    if (process.env.LESSON_SCREENSHOT) await page.screenshot({ path: process.env.LESSON_SCREENSHOT, fullPage: true });
    const slider = page.getByRole("slider", { name: "Virtual address" });
    await expect(slider).toHaveValue("128");
    await slider.fill("512");
    await expect(page.getByText("Protection exception")).toBeVisible();
    await page.getByLabel("My notes").fill("The upper bound is exclusive.");
    await page.getByLabel("Mark lesson complete").check();
    await expect(page.getByText("Progress saved")).toBeVisible();
    await page.reload();
    await expect(slider).toHaveValue("512");
    await expect(page.getByLabel("My notes")).toHaveValue("The upper bound is exclusive.");
    await expect(page.getByLabel("Mark lesson complete")).toBeChecked();
    await page.getByRole("button", { name: /Account settings/ }).click();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Revoke" }).click();
    await expect(page.getByText(/Revoked/)).toBeVisible();
    await expect(client.listTools()).rejects.toThrow();
  } finally {
    await client.close();
  }
});

test("signs up on the numeric loopback URL and manages persisted lessons", async ({ page, baseURL }) => {
  const alternate = new URL("/workspace", baseURL);
  alternate.hostname = "127.0.0.1";
  await page.goto(alternate.href);
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Display name").fill("Workspace learner");
  await page.getByLabel("Email").fill(`${randomUUID()}@example.test`);
  await page.getByLabel("Password").fill("a-second-test-password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your lesson library" })).toBeVisible();

  await page.getByRole("button", { name: "New folder", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Name", { exact: true }).fill("Practice");
  await page.getByRole("dialog").getByRole("button", { name: "New folder" }).click();
  await expect(page.getByRole("navigation", { name: "Folders and lessons" }).getByRole("button", { name: "Practice", exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "Folders and lessons" }).getByRole("button", { name: "Practice", exact: true }).click();

  const source = JSON.stringify({
    version: 1, metadata: { id: "revision_quiz", title: "A short quiz" },
    root: { type: "trueFalse", id: "question_one", props: { prompt: "Two plus two is four.", answer: true } },
  });
  await page.getByRole("button", { name: "New lesson", exact: true }).click();
  await page.getByRole("dialog").locator('input[type="file"]').setInputFiles({
    name: "quiz.json", mimeType: "application/json", buffer: Buffer.from(source),
  });
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("A short quiz");
  await page.getByRole("button", { name: "Save lesson" }).click();
  await expect(page.getByRole("heading", { name: "A short quiz" })).toBeVisible();
  await page.getByRole("radio", { name: "True" }).check();
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.getByText("Correct.", { exact: true })).toBeVisible();
  await expect(page.getByText("Progress saved")).toBeVisible();

  await page.getByRole("button", { name: "Edit lesson" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Updated quiz");
  await page.getByRole("button", { name: "Save lesson" }).click();
  await expect(page.getByRole("heading", { name: "Updated quiz" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "True" })).toBeChecked();
  await expect(page.getByText("Correct.", { exact: true })).toBeVisible();

  await page.locator('summary[aria-label="Lesson actions"]').click();
  await page.getByRole("button", { name: "Revision history" }).click();
  await expect(page.getByText("Version 1 · A short quiz")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(page.getByRole("heading", { name: "A short quiz" })).toBeVisible();

  await page.getByLabel("Search lessons and folders").fill("short quiz");
  await expect(page.getByRole("navigation", { name: "Folders and lessons" }).getByRole("button", { name: "A short quiz" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("rejects browser writes from an unrelated origin or another localhost port", async ({ request, baseURL }) => {
  const otherPort = new URL(baseURL!);
  otherPort.port = String(Number(otherPort.port) + 1);
  for (const origin of ["https://example.test", otherPort.origin]) {
    const response = await request.post("/api/workspace/register", { data: {}, headers: { Origin: origin } });
    expect(response.status()).toBe(403);
    expect(await response.json()).toMatchObject({ error: "Request origin is not allowed." });
  }
});
