import { createStore } from "zustand/vanilla";
import { validateValue, type Action, type Document } from "./document";
import { evaluate, type Json, type Scope } from "./expression";

export function resolveScope(doc: Document, state: Scope) {
  const computed: Scope = {};
  const errors: string[] = [];
  const budget = { remaining: 10_000 };
  for (const { key, value } of doc.computed) {
    try {
      computed[key] = evaluate(value, { state, computed }, budget);
    } catch (error) {
      errors.push(`${key}: ${(error as Error).message}`);
    }
  }
  return { computed, errors };
}

export function createSession(doc: Document, saved: Scope = {}) {
  let state = { ...doc.state };
  for (const [key, value] of Object.entries(saved)) {
    try {
      state = write(doc, state, key, value);
    } catch {
      // A revision may remove a key, change its type, or narrow its accepted values.
    }
  }
  return createStore<Scope>(() => state);
}
export type Session = ReturnType<typeof createSession>;

function write(doc: Document, state: Scope, key: string, value: Json) {
  if (!Object.hasOwn(doc.state, key)) throw new Error(`Unknown state "${key}"`);
  const rule = doc.validation[key];
  const initial = doc.state[key];
  const kind = (item: Json) => item === null ? "null" : Array.isArray(item) ? "array" : typeof item;
  const issue = validateValue(value, rule);
  if (issue) throw new Error(`${key}: ${issue}`);
  if (kind(value) !== kind(initial)) throw new Error(`${key}: Expected ${kind(initial)}`);
  return { ...state, [key]: value };
}

export function commit(
  doc: Document, session: Session, actions: Action[], locals: Scope,
  change?: { key: string; value: Json },
) {
  let state = session.getState();
  if (change) state = write(doc, state, change.key, change.value);
  const budget = { remaining: 5000 };
  for (const action of actions) {
    if (action.type === "reset") state = { ...doc.state };
    else {
      const { computed } = resolveScope(doc, state);
      const value = evaluate(action.value, { state, computed, local: locals }, budget);
      state = write(doc, state, action.key, value);
    }
  }
  session.setState(state, true);
}
