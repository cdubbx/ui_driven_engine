import { ZodError } from "zod";
import { ServiceError } from "./errors";

export function appOrigin() {
  return new URL(process.env.APP_ORIGIN ?? "http://localhost:3000").origin;
}

export function verifyOrigin(request: Request, required: boolean) {
  const origin = request.headers.get("origin");
  if (origin === null && !required) return;

  const configured = appOrigin();
  if (origin === configured) return;

  // Next can print the numeric loopback URL while the project config uses localhost.
  const local = new URL(configured);
  if (local.protocol === "http:" && (local.hostname === "localhost" || local.hostname === "127.0.0.1")) {
    local.hostname = local.hostname === "localhost" ? "127.0.0.1" : "localhost";
    if (origin === local.origin) return;
  }
  throw new ServiceError(403, "Request origin is not allowed.");
}

export async function boundedJson(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    throw new ServiceError(415, "Send application/json.");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new ServiceError(400, "A JSON request body is required.");
  const limit = 2_000_000;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const parts: string[] = [];
  let length = 0;
  let value: unknown;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new ServiceError(413, "Request body exceeds the size limit.");
      }
      parts.push(decoder.decode(chunk.value, { stream: true }));
    }
    parts.push(decoder.decode());
    value = JSON.parse(parts.join(""));
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw new ServiceError(400, "The request body must contain valid UTF-8 JSON.");
  } finally {
    reader.releaseLock();
  }

  const pending: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  let size = 0;
  while (pending.length) {
    const entry = pending.pop()!;
    if (entry.depth > 48 || ++size > 25_000) throw new ServiceError(413, "Request JSON exceeds the depth or size limit.");
    if (typeof entry.value !== "object" || entry.value === null) continue;
    for (const [key, value] of Object.entries(entry.value)) {
      if (["constructor", "__proto__", "prototype"].includes(key)) throw new ServiceError(422, "Request uses a reserved object key.");
      pending.push({ value, depth: entry.depth + 1 });
    }
  }
  return value;
}

export function publicError(error: unknown) {
  if (error instanceof ServiceError) return error;
  if (error instanceof ZodError) {
    return new ServiceError(422, "Input validation failed.", error.issues.slice(0, 10).map(({ path, message }) =>
      `${path.join(".") || "Input"}: ${message}`));
  }
  console.error("Workspace operation failed", error instanceof Error ? error.name : "Unknown error");
  return new ServiceError(500, "The workspace could not complete the request. Check the local server and database.");
}

export function lessonLink(id: string) {
  return `${appOrigin()}/workspace?lesson=${id}`;
}
