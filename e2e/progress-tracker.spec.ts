import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { expect, test } from "@playwright/test";
import axe from "axe-core";
import reading from "../src/examples/os_reading_tracker.json";

test("creates a reading tracker over MCP and syncs keyboard progress across browser sessions", async ({ browser, page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const email = `${randomUUID()}@example.test`;
  const password = "a-tracker-test-password";
  const credentials = { email, password };
  const headers = { Origin: origin };
  const registered = await page.request.post("/api/workspace/register", { headers, data: { ...credentials, displayName: "Reader" } });
  expect(registered.status()).toBe(200);
  const issued = await page.request.post("/api/workspace/create-credential", {
    headers, data: { name: "Tracker test", scopes: ["read", "write"] },
  });
  expect(issued.status()).toBe(200);
  const { token } = await issued.json();
  const mcp = new Client({ name: "tracker-e2e", version: "1.0.0" });
  const second = await browser.newContext({ baseURL, viewport: { width: 375, height: 812 } });

  try {
    await mcp.connect(new StreamableHTTPClientTransport(new URL("/api/mcp", origin), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }));
    async function call(name: string, args: Record<string, unknown>) {
      const reply = await mcp.callTool({ name, arguments: args });
      expect(reply.isError, JSON.stringify(reply.content)).not.toBe(true);
      return (reply.structuredContent as { result: unknown }).result;
    }
    expect(await call("get_component_schema", { type: "progressTracker" })).toMatchObject({ requiresId: true, literalProperties: true });
    const source = JSON.stringify(reading);
    expect(await call("validate_lesson", { source })).toMatchObject({ valid: true });
    const lesson = await call("create_lesson", { title: reading.metadata.title, source }) as { id: string; url: string };
    await page.goto(lesson.url);
    await expect(page.getByRole("button", { name: "Edit tracker" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save progress" })).toHaveCount(0);
    await expect(page.getByLabel("Mark lesson complete")).toHaveCount(0);
    const footer = page.getByRole("region", { name: "Textbook reading progress" }).locator("footer");
    await expect(footer.getByRole("heading", { name: "Learning progress" })).toBeVisible();
    await expect(footer.getByText("Changes save automatically")).toBeVisible();
    const first = page.getByRole("button", { name: "13", exact: true });
    await first.focus();
    await page.keyboard.press("Space");
    await expect(first).toHaveAttribute("aria-pressed", "true");
    const saved = page.waitForResponse((res) => res.url().endsWith("/set-tracker-item"));
    await page.getByRole("button", { name: "14", exact: true }).click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByText("2/27 chapters")).toBeVisible();
    await expect(footer.getByText("7%")).toBeVisible();
    await expect(footer.getByText("Progress saved")).toBeVisible();
    await expect.poll(() => call("get_lesson_tracker_progress", { id: lesson.id })).toMatchObject({
      trackers: [{ completed: 2, total: 27, groups: expect.arrayContaining([expect.objectContaining({
        id: "memory-management", completed: 2, items: expect.arrayContaining([
          expect.objectContaining({ id: "ch13", completed: true, completedAt: expect.any(String) }),
          expect.objectContaining({ id: "ch15", completed: false, completedAt: null }),
        ]),
      })]) }],
    });
    if (process.env.TRACKER_SCREENSHOT) {
      await page.getByRole("region", { name: "Textbook reading progress" }).screenshot({ path: process.env.TRACKER_SCREENSHOT });
    }
    await page.addScriptTag({ content: axe.source });
    const issues = await page.evaluate(async () => {
      const audit = await (window as Window & { axe?: typeof axe }).axe!.run(".progress-tracker");
      return audit.violations.map(({ id }) => id);
    });
    expect(issues).toEqual([]);
    await page.reload();
    await expect(first).toHaveAttribute("aria-pressed", "true");

    const loggedIn = await second.request.post("/api/workspace/login", { headers, data: credentials });
    expect(loggedIn.status()).toBe(200);
    const mobile = await second.newPage();
    await mobile.goto(lesson.url);
    await expect(mobile.getByText("2/27 chapters")).toBeVisible();
    expect(await mobile.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    const uncompleted = mobile.waitForResponse((res) => res.url().endsWith("/set-tracker-item"));
    await mobile.getByRole("button", { name: "13", exact: true }).click();
    expect((await uncompleted).status()).toBe(200);
    await page.reload();
    await expect(first).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByText("1/27 chapters")).toBeVisible();

    const revised = structuredClone(reading);
    revised.root.props.groups[0].items[1].label = "Chapter 14";
    expect(await call("update_lesson", { id: lesson.id, expectedVersion: 1, source: JSON.stringify(revised) })).toMatchObject({ version: 2 });
    await page.reload();
    await expect(page.getByRole("button", { name: "Chapter 14" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("1/27 chapters")).toBeVisible();
  } finally {
    await mcp.close();
    await second.close();
  }
});

test("creates a standalone tracker from the workspace template picker", async ({ page, baseURL }) => {
  const registered = await page.request.post("/api/workspace/register", {
    headers: { Origin: new URL(baseURL!).origin },
    data: { email: `${randomUUID()}@example.test`, password: "a-tracker-test-password", displayName: "Reader" },
  });
  expect(registered.status()).toBe(200);
  await page.goto("/workspace");
  await page.getByRole("button", { name: "New tracker", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "New tracker" });
  await editor.getByLabel("Start from").selectOption({ label: "OS reading tracker" });
  await editor.getByRole("button", { name: "Save tracker", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Operating Systems reading tracker" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit tracker" })).toBeVisible();
  await expect(page.locator(".tracker-progress-footer").getByText("0/27 chapters")).toBeVisible();
});
