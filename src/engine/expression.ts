import { z } from "zod";

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export const identifier = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/)
  .refine((key) => !["__proto__", "prototype", "constructor"].includes(key), "Reserved identifier");
export const json: z.ZodType<Json> = z.json();
export const path = z.array(identifier.or(z.number().int().nonnegative())).min(1).max(16);

function number(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("Expected a finite number");
  return value;
}
function string(value: unknown): string {
  if (typeof value !== "string") throw new Error("Expected text");
  return value;
}
function boolean(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Error("Expected a boolean");
  return value;
}

const operations = {
  add: (a: Json, b: Json) => number(a) + number(b),
  sub: (a: Json, b: Json) => number(a) - number(b),
  mul: (a: Json, b: Json) => number(a) * number(b),
  div: (a: Json, b: Json) => number(a) / number(b),
  mod: (a: Json, b: Json) => number(a) % number(b),
  pow: (a: Json, b: Json) => number(a) ** number(b),
  min: (a: Json, b: Json) => Math.min(number(a), number(b)),
  max: (a: Json, b: Json) => Math.max(number(a), number(b)),
  ceil: (a: Json) => Math.ceil(number(a)),
  round: (a: Json) => Math.round(number(a)),
  eq: (a: Json, b: Json) => a === b,
  ne: (a: Json, b: Json) => a !== b,
  lt: (a: Json, b: Json) => number(a) < number(b),
  lte: (a: Json, b: Json) => number(a) <= number(b),
  gt: (a: Json, b: Json) => number(a) > number(b),
  gte: (a: Json, b: Json) => number(a) >= number(b),
  not: (a: Json) => !boolean(a),
  trim: (a: Json) => string(a).trim(),
  lower: (a: Json) => string(a).toLowerCase(),
  parseRadix: (a: Json, b: Json) => {
    const value = string(a).trim().toLowerCase();
    const base = number(b);
    if (!Number.isInteger(base) || base < 2 || base > 36) throw new Error("Invalid radix");
    if (!/^-?[a-z0-9]{1,40}$/.test(value)) return null;
    const digits = value.startsWith("-") ? value.slice(1) : value;
    if ([...digits].some((digit) => parseInt(digit, 36) >= base)) return null;
    const parsed = parseInt(value, base);
    return Number.isSafeInteger(parsed) ? parsed : null;
  },
  radix: (a: Json, b: Json) => {
    const value = number(a);
    const base = number(b);
    if (!Number.isSafeInteger(value) || !Number.isInteger(base) || base < 2 || base > 36) {
      throw new Error("radix requires a safe integer and a base from 2 to 36");
    }
    return value.toString(base).toUpperCase();
  },
} satisfies Record<string, (...args: Json[]) => Json>;
type Operation = keyof typeof operations | "if" | "and" | "or" | "concat";
const special = { if: 3, and: 2, or: 2, concat: -1 };
const operatorNames = [...Object.keys(operations), ...Object.keys(special)] as Operation[];

export type Expression =
  | { literal: Json }
  | { get: z.infer<typeof path> }
  | { op: Operation; args: Expression[] }
  | { array: Expression[] }
  | { object: Record<string, Expression> }
  | { map: { items: Expression; as: string; body: Expression } };

export const expression: z.ZodType<Expression> = z.lazy(() => z.union([
  z.strictObject({ literal: json }),
  z.strictObject({ get: path }),
  z.strictObject({ op: z.enum(operatorNames), args: z.array(expression).max(40) }).refine(({ op, args }) => {
    const arity = Object.hasOwn(special, op) ? special[op as keyof typeof special] : operations[op as keyof typeof operations].length;
    return arity === -1 || args.length === arity;
  }, "Wrong number of operator arguments"),
  z.strictObject({ array: z.array(expression).max(100) }),
  z.strictObject({ object: z.record(identifier, expression) }),
  z.strictObject({ map: z.strictObject({ items: expression, as: identifier, body: expression }) }),
]));

export type Scope = Record<string, Json>;

export function evaluate(root: Expression, scope: Scope, budget = { remaining: 5000 }): Json {
  function visit(expr: Expression, context: Scope): Json {
    if (--budget.remaining < 0) throw new Error("Expression work limit exceeded");
    if ("literal" in expr) return expr.literal;
    if ("get" in expr) {
      let value: Json = context;
      for (const key of expr.get) {
        if (["__proto__", "constructor", "prototype"].includes(String(key)) || value === null ||
            typeof value !== "object" || (Array.isArray(value) && typeof key !== "number") ||
            !Object.hasOwn(value, key)) throw new Error(`Unknown path ${expr.get.join(".")}`);
        value = (value as Record<string, Json>)[key];
      }
      return value;
    }
    if ("array" in expr) return expr.array.map((item) => visit(item, context));
    if ("object" in expr) return Object.fromEntries(Object.entries(expr.object).map(([key, item]) => [key, visit(item, context)]));
    if ("map" in expr) {
      const { items, as, body } = expr.map;
      const values = visit(items, context);
      if (!Array.isArray(values) || values.length > 100) throw new Error("map needs an array of up to 100 items");
      return values.map((value) => visit(body, { ...context, [as]: value }));
    }
    const arg = (index: number) => visit(expr.args[index], context);
    if (expr.op === "if") return boolean(arg(0)) ? arg(1) : arg(2);
    if (expr.op === "and") return boolean(arg(0)) && boolean(arg(1));
    if (expr.op === "or") return boolean(arg(0)) || boolean(arg(1));
    if (expr.op === "concat") {
      const parts = expr.args.map((item) => {
        const value = visit(item, context);
        if (value !== null && typeof value === "object") throw new Error("concat accepts scalar values");
        return String(value);
      });
      if (parts.reduce((total, part) => total + part.length, 0) > 16_000) throw new Error("Text limit exceeded");
      return parts.join("");
    }
    if (!Object.hasOwn(operations, expr.op)) throw new Error("Unknown operator");
    const operation: (...args: Json[]) => Json = operations[expr.op];
    const result = operation(...expr.args.map((item) => visit(item, context)));
    return typeof result === "number" ? number(result) : result;
  }
  return visit(root, scope);
}

export function condition(expr: Expression, scope: Scope, budget?: { remaining: number }): boolean {
  return boolean(evaluate(expr, scope, budget));
}
