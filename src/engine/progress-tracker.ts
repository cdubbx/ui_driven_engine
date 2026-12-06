import { z } from "zod";
import type { Document, Node } from "./document";

export const trackerId = z.string().regex(/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/)
  .refine((value) => !["__proto__", "prototype", "constructor"].includes(value), "Reserved identifier");

const label = z.string().trim().min(1).max(160);
const description = z.string().max(1000);
const item = z.strictObject({ id: trackerId, label, description: description.optional() });
const group = z.strictObject({ id: trackerId, title: label, items: z.array(item).max(200) });
const config = z.strictObject({
  showPercentage: z.boolean().default(true),
  showProgressBar: z.boolean().default(true),
  showGroupCounts: z.boolean().default(true),
  showTotalCount: z.boolean().default(true),
  itemDisplay: z.literal("tile").default("tile"),
  itemUnit: label.default("items"),
  allowUncomplete: z.boolean().default(true),
  theme: z.enum(["auto", "light", "dark"]).default("auto"),
});

export const progressTrackerSchema = z.strictObject({
  title: label,
  description: description.optional(),
  config: config.prefault({}),
  groups: z.array(group).max(40),
  footer: description.optional(),
}).superRefine(({ groups }, context) => {
  const groupIds = new Set<string>();
  const itemIds = new Set<string>();
  let total = 0;
  groups.forEach((group, index) => {
    if (groupIds.has(group.id)) context.addIssue({ code: "custom", path: ["groups", index, "id"], message: "Duplicate group ID" });
    groupIds.add(group.id);
    total += group.items.length;
    group.items.forEach((item, itemIndex) => {
      if (itemIds.has(item.id)) context.addIssue({ code: "custom", path: ["groups", index, "items", itemIndex, "id"], message: "Duplicate item ID in tracker" });
      itemIds.add(item.id);
    });
  });
  if (total > 500) context.addIssue({ code: "custom", path: ["groups"], message: "A tracker can contain at most 500 items" });
});

export type TrackerProps = z.output<typeof progressTrackerSchema>;
export type TrackerCompletion = {
  componentId: string;
  itemId: string;
  completed: boolean;
  completedAt: string | null;
};

export function trackerDefinitions(document: Document) {
  const definitions = new Map<string, TrackerProps>();
  function visit(node: Node) {
    if (node.type === "progressTracker" && node.id) definitions.set(node.id, progressTrackerSchema.parse(node.props));
    node.children?.forEach(visit);
  }
  visit(document.root);
  return definitions;
}

export function trackerSummary(groups: TrackerProps["groups"], isComplete: (id: string) => boolean) {
  const counts = groups.map(({ items }) => ({ completed: items.filter(({ id }) => isComplete(id)).length, total: items.length }));
  const total = counts.reduce((sum, count) => sum + count.total, 0);
  const completed = counts.reduce((sum, count) => sum + count.completed, 0);
  return { total, completed, percentage: total ? Math.round(completed * 100 / total) : 0, counts };
}
