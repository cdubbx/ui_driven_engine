import type { ComponentType, ReactNode } from "react";
import { z } from "zod";
import type { Json } from "./expression";
import type { QuizAttempt } from "./quiz";
import type { TrackerCompletion } from "./progress-tracker";

export interface ComponentContext<P> {
  props: P;
  children: ReactNode[];
  value: Json;
  setValue: (value: Json) => void;
  emit: (event: string) => void;
  saved: Json;
  save: (value: Json) => void;
  gradedQuiz?: { attempts: QuizAttempt[]; submit: (id: string, answers: number[]) => Promise<QuizAttempt> };
  tracker?: { standalone: boolean; completions: TrackerCompletion[]; setCompleted: (itemId: string, completed: boolean) => Promise<void> };
}

export interface ComponentContract<S extends z.ZodObject = z.ZodObject> {
  schema: S;
  children?: boolean;
  events?: readonly string[];
  value?: z.ZodType<Json>;
  progress?: "interaction" | "assessment";
  stableInstance?: boolean;
}
type ComponentDefinition<S extends z.ZodObject> = ComponentContract<S> & {
  render: ComponentType<ComponentContext<z.output<S>>>;
};
export interface SchemaRegistry {
  get: (type: string) => ComponentContract | undefined;
}
export type RegistryEntry = ComponentContract & {
  render: ComponentType<ComponentContext<Record<string, unknown>>>;
};

export class Registry {
  private entries = new Map<string, RegistryEntry>();

  register<S extends z.ZodObject>(type: string, definition: ComponentDefinition<S>) {
    if (type === "use" || !/^[a-z][A-Za-z0-9]*$/.test(type) || this.entries.has(type)) {
      throw new Error(`Invalid or duplicate component type: ${type}`);
    }
    // The renderer receives props only after this entry's schema parses them.
    this.entries.set(type, definition as unknown as RegistryEntry);
    return this;
  }

  list() {
    return [...this.entries.keys()];
  }

  get(type: string) {
    return this.entries.get(type);
  }
}
