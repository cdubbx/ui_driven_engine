# JSON lesson contract and AI authoring guide

## Create a document

Emit a UTF-8 JSON document with `version`, `metadata` and `root`. Use the playground to validate and try it. An MCP client can call `get_ui_schema`, discover registered components, and call `validate_lesson` before saving.

```json
{
  "version": 1,
  "metadata": { "id": "double_a_number", "title": "Doubling a number" },
  "state": { "number": 3 },
  "validation": { "number": { "kind": "integer", "min": 0, "max": 10 } },
  "computed": [
    {
      "key": "twice",
      "value": { "op": "mul", "args": [{ "get": ["state", "number"] }, { "literal": 2 }] }
    }
  ],
  "root": {
    "type": "column",
    "children": [
      { "type": "slider", "bind": "number", "props": { "label": "Number", "min": 0, "max": 10 } },
      { "type": "metric", "props": { "label": "Doubled", "value": { "$expr": { "get": ["computed", "twice"] } } } },
      { "type": "button", "props": { "label": "Reset", "variant": "outline" }, "on": { "click": [{ "type": "reset" }] } }
    ]
  }
}
```

| Field | Shape and behavior |
| --- | --- |
| `version` | Exactly `1` |
| `metadata` | `id` and `title` required. Optional `description`. Title 1–120 characters and description up to 500. |
| `state` | Optional object of initial JSON values. Values keep their original JSON type when updated. |
| `validation` | Optional rules keyed by declared state name. Rules can specify `kind` (number, integer, string, boolean, array, object or null), numeric `min` and `max`, string or array `maxLength`, or `options`. |
| `computed` | Optional ordered array of up to 100 `{ "key": name, "value": expression }` entries. Each entry can read state and previously computed values. |
| `definitions` | Optional map with up to 100 reusable component nodes. Render a definition with `{ "type": "use", "props": { "name": "definitionName" } }`. Definitions can reference other definitions without forming cycles. |
| `root` | One component node. Use a layout such as `container` for several elements. |

Every component node has a registered `type`, optional `id`, and optional `props`. Layouts that accept children have a `children` array. A node can include:

- `when` with an expression returning a boolean. A false value hides the node.
- `repeat` with `items` (array expression), `as` (item identifier) and optional `index` (zero-based index identifier). The condition runs once per item and can read its aliases. Aliases are available as `["local", "alias"]` to the node and descendants.
- `bind` with a declared state key for an input. Each input requires a binding of its declared type.
- `on` with event names and arrays of actions. `button` emits `click`. Bound inputs support `change`.
- `id` with a stable identifier. Sibling IDs must be unique. In the workspace, give interactive assessment, flashcard and steps nodes stable IDs and keep their ancestor path stable to restore local progress. Give ancestors IDs when editing sibling order.

Unless a component requires literal properties, each property accepts either its documented literal JSON value or `{ "$expr": expression }` at the top level. For structured values such as chart data, bind the whole property and build the required array or object with the expression forms below. Runtime values are validated against the component schema before the renderer runs.

Actions are `{ "type": "set", "key": "stateKey", "value": expression }` and `{ "type": "reset" }`. The bound input change is applied to the draft first. Actions then run in order against the latest draft state and computed values. A failing action discards the batch. Reset actions restore shared inputs. The playground’s toolbar Reset remounts the whole preview.

## Restricted expressions

| Form | Meaning |
| --- | --- |
| `{"literal": value}` | Any allowed JSON value |
| `{"get": ["state", "key"]}` | Read an own value through identifiers or nonnegative integer array indices. Roots are `state`, `computed` and, for rendering and actions, `local`. A missing path is an error. |
| `{"op": name, "args": [expressions]}` | Call a supported operator |
| `{"array": [expressions]}` | Construct an array |
| `{"object": {"key": expression}}` | Construct an object |
| `{"map": {"items": expression, "as": "item", "body": expression}}` | Map up to 100 items. Read the current item with `{"get":["item"]}` in the body. Choose a new alias when nesting expressions. |

Operators and argument counts:

- Two finite numbers for `add`, `sub`, `mul`, `div`, `mod`, `pow`, `min`, `max`, `lt`, `lte`, `gt` and `gte`. Division by zero and other nonfinite outputs are errors.
- One finite number for `round` or `ceil`. Two scalar values of compatible types for strict equality `eq` and inequality `ne`. Object equality uses identity.
- Two booleans for `and` and `or`. One boolean for `not`. `if` takes a boolean and two branches. Boolean and conditional operators short-circuit.
- Up to 40 scalars for `concat`, which also implements string interpolation. One string for `trim` or `lower`.
- `radix` takes a safe integer and base 2–36 and returns uppercase digits. `parseRadix` takes a string and base 2–36 and returns a safe integer or null. Inputs can have a leading minus sign and no radix prefix.

Keep sources within 256,000 characters, fewer than 20,001 JSON values, and 48 levels of nesting. State and expression identifiers match `[A-Za-z_][A-Za-z0-9_]{0,63}`. Component node IDs may also contain hyphens after the first character. Reserved prototype keys are rejected. Repeats support up to 100 items and the renderer expands up to 1,000 nodes per update. Computed and rendered expressions have work budgets. Marked reads a restricted set of Markdown tokens as React elements. Links appear as text, images as alternate text, and raw HTML is dropped. KaTeX uses trust disabled with bounded expansion. SVG rendering uses fixed elements and validated coordinates.

## Component catalog

Fields listed with `?` are optional. Registered literal property schemas, including detailed nested shapes and bounds, are available through MCP.

| Components | Properties and interactions |
| --- | --- |
| `text`, `heading`, `markdown`, `code` | `text`. Heading adds `level?` 2–6. Code adds `language?`. |
| `formula` | `tex`, `display?` (true by default). |
| `table` | `caption`, `columns` (text array), `rows` (text matrix matching the columns). |
| `callout`, `divider` | Callout takes `text`, `title?`, `tone?`. Divider takes no properties. |
| `container`, `row`, `column`, `grid`, `card` | Accept children. Grid has `columns?` 1–6, card has `title?`. |
| `tabs`, `accordion`, `steps` | One `labels` entry per direct child. Tabs support arrow keys, Home and End. Steps displays one child at a time. |
| `slider`, `numberInput` | Require a numeric binding, `label`, `min`, `max`, and optional positive `step`. |
| `textInput`, `dropdown`, `checkbox` | Text input requires a string binding and `label`, with `maxLength?`. Dropdown requires a string binding, `label` and `options` of `{value,label}`. Checkbox requires a boolean binding and `label`. |
| `button` | `label`, `variant?` of default, outline or ghost, and optional `on.click`. |
| `flashcard` | `prompt` and `answer`. |
| `multipleChoice`, `trueFalse`, `textQuestion` | All take `prompt` and `explanation?`. Multiple choice has `options` and a zero-based numeric `answer`. True/false has a boolean `answer`. Text takes `answers` and compares trimmed, case-insensitive text. |
| `quiz` | `questions` of `{kind,question}`, using the three question types above as `kind`. The default checks and autosaves each answer. Use `grading: "question"` for multiple-choice feedback with whole-attempt history, or `grading: "submit"` for a single Grade quiz button. |
| `progress` | `label`, `value`, `max?` (100 by default). |
| `progressTracker` | A stable node `id` plus literal `props` with `title`, `description?`, `groups`, `config?` and `footer?`. The workspace saves tile completion per account. |
| `lineChart`, `barChart`, `pieChart` | `title`, `data` (array of `{label,value}`), `unit?`. Pie data is nonnegative with at least one positive value. Each chart exposes tabular data. |
| `flowchart`, `svg` | `title`, `description`, `width`, `height`, `shapes?` and `arrows?`. A shape has `kind` (rect or circle), `x`, `y`, `width`, `height`, `label?`, `tone?`. An arrow has `x1`, `y1`, `x2`, `y2`, `label?`. |
| `memory` | `title`, `min?` (0), `max`, `pointer?`, `segments` of `{label,start,end,tone?}`. End addresses are exclusive. |
| `timeline` | `title` and `entries` of `{time,title,text?}`. |
| `metric` | `label`, `value` (string or number), `unit?`, `tone?`. |

Tones are neutral, info, success, warning and danger. For working examples, see the seven documents in [src/examples](../src/examples/).

## Grade multiple-choice quizzes and save attempts

Use `"question"` to check and autosave answers individually, then record the attempt when the final question is checked. Use `"submit"` to grade the whole attempt with a button. Give the quiz a stable ID for either mode. Put the node in the direct lesson tree, outside definitions and repeats. Supply literal properties and between 1 and 20 multiple-choice questions. Each question uses a zero-based `answer` index and can include an `explanation`.

```json
{
  "type": "quiz",
  "id": "memory-quiz",
  "props": {
    "grading": "question",
    "questions": [
      {
        "kind": "multipleChoice",
        "question": {
          "prompt": "When can two free blocks be coalesced?",
          "options": ["When they are adjacent in memory", "When they have the same size"],
          "answer": 0,
          "explanation": "Adjacent blocks form one contiguous region."
        }
      }
    ]
  }
}
```

The per-question mode shows feedback as each answer is checked. The whole-quiz Grade quiz button becomes enabled after every question has an answer. Submitted attempts retain the score and feedback from the definition they were graded against. Starting another attempt clears the draft and retains history. Keep the ID through edits to preserve access to earlier results. The default mode also grades and autosaves individual questions, including mixed question types. The JSON playground uses temporary state. MCP exposes the grading modes through `get_component_schema` and a ready-to-use question-mode node through `get_component_examples`.

## Progress tracker

Place `progressTracker` in the lesson tree outside repeated nodes and reusable definitions. Use the usual node envelope, keeping `id` beside `type` and the visual content under `props`.

```json
{
  "version": 1,
  "metadata": { "id": "exam_prep", "title": "Exam prep" },
  "root": {
    "type": "progressTracker",
    "id": "exam-prep",
    "props": {
      "title": "Exam prep checklist",
      "config": { "theme": "auto", "itemUnit": "topics" },
      "groups": [
        {
          "id": "memory",
          "title": "Memory management",
          "items": [
            { "id": "paging", "label": "Paging", "description": "Work a page table example." }
          ]
        }
      ]
    }
  }
}
```

Keep tracker IDs unique within the lesson, group IDs unique within a tracker, and item IDs unique across all groups of that tracker. The limit is 40 groups, 200 items per group and 500 items per tracker. Empty groups and trackers are valid and show zero progress. IDs start with a letter or underscore, allow letters, digits, underscores and hyphens after that, and may be up to 64 characters.

The optional config flags `showPercentage`, `showProgressBar`, `showGroupCounts`, `showTotalCount` and `allowUncomplete` default to true. `itemDisplay` defaults to `tile` and `itemUnit` defaults to `items`. Set `theme` to `auto` for the system preference, or select `light` or `dark`. The overall percentage is rounded to the nearest integer.

A root tracker opens as a standalone tracker in the workspace, with the learning progress summary at the bottom. Tile changes save automatically. A tracker embedded in a lesson renders inline. Completion state comes from learner interactions in the saved workspace. Lesson JSON contains item definitions only. Preserve tracker and item IDs when renaming, reordering or moving an existing item between groups. A new item begins incomplete. The playground is a temporary preview. Try the [Operating Systems reading example](../src/examples/os_reading_tracker.json), then choose the example under **New tracker → Start from** in the workspace to save your own copy.

For a progress-based study plan, call `get_lesson_tracker_progress` with the lesson ID and, optionally, a tracker component ID. Use items with `completed: false` as candidates and organize them by their group and the user's goals. Use `get_lesson`, `validate_lesson`, and versioned `update_lesson` to revise a definition.

## Agent workflow

1. Call `get_ui_schema` and `list_supported_components`. Inspect the schema and examples for the components you want.
2. Call `get_folder_tree` to find the destination. Create a missing folder with `create_folder`.
3. Generate a complete document and pass its serialized text as `source` to `validate_lesson`.
4. Call `create_lesson` with the destination `folderId`, library `title`, optional `description` and validated `source`. Return the ID, folder path and opening URL.
5. For a follow-up, read the lesson first. Preserve unrelated nodes and stable IDs, validate the edited source, then pass the observed `expectedVersion` to `update_lesson`. If the version conflicts, reread the latest lesson and reconcile the edit.

## Register a component

Define a strict Zod props object and the component metadata in `src/components/contracts.ts`. Attach the React renderer in the relevant category registrar with `registry.register(type, { ...contracts[type], render })`. The renderer receives typed `props`, rendered `children`, optional bound `value` through the context, `setValue`, and `emit`. Declare `children: true`, a Zod `value` schema, or supported `events` as needed. A locally stateful component can declare `progress: "interaction"` or `"assessment"` and use `saved` and `save`. The recursive renderer, server validation and MCP schema discovery use the same definitions. The server imports only the contracts.
