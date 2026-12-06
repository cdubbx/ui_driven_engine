import address from "../examples/address_translation.json";
import multiprocessor from "../examples/multiprocessor.json";
import memory from "../examples/stack_heap.json";
import scheduling from "../examples/cpu_scheduling.json";
import numbers from "../examples/number_bases.json";
import functions from "../examples/functions.json";
import recall from "../examples/active_recall.json";

import reading from "../examples/os_reading_tracker.json";

export const examples = [
  { document: address, title: "Base & bounds", category: "Memory", icon: "memory" },
  { document: multiprocessor, title: "Multiprocessor scheduling", category: "Scheduling", icon: "flow" },
  { document: memory, title: "Stack & heap", category: "Memory", icon: "layers" },
  { document: scheduling, title: "CPU scheduling", category: "Scheduling", icon: "clock" },
  { document: numbers, title: "Number systems", category: "Conversion", icon: "binary" },
  { document: functions, title: "Graphing functions", category: "Mathematics", icon: "chart" },
  { document: recall, title: "Active recall", category: "Practice", icon: "cards" },
  { document: reading, title: "OS reading tracker", category: "Progress", icon: "book" },
] as const;
