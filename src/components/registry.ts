import { Registry } from "../engine/registry";
import { registerContent } from "./content";
import { registerLayout } from "./layout";
import { registerProgressTracker } from "./progress-tracker";
import { registerLearning } from "./learning";
import { registerVisualizations } from "./visualizations";

export const registry = new Registry();
registerContent(registry);
registerLayout(registry);
registerLearning(registry);
registerVisualizations(registry);
registerProgressTracker(registry);
