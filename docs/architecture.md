# Architecture proposal

## Document lifecycle

The playground will parse editor text, validate against the versioned Zod contract and component registry, and mount a fresh document session after a valid semantic edit. Each mounted session owns a Zustand store. Computed values derive from state in declared order. The renderer will resolve conditions, repetitions, reusable definitions and bound properties before dispatching to a registered component. User interactions will commit validated state changes or execute declarative actions.

## Directory structure

| Path | Responsibility |
| --- | --- |
| `src/app` | Next.js entry points and application styles |
| `src/engine` | Document contract, registry, interpreter, store and recursive renderer |
| `src/components` | Registered content, layout, learning and visualization renderers |
| `src/playground` | Source editor, preview, file operations and state inspector |
| `src/examples` | Standalone JSON lesson documents |
| `tests` | Engine and playground tests |
| `docs` | Architecture, authoring contract and verification |

## Component contract

A registry entry supplies a unique identifier, Zod properties schema, React renderer, child support, accepted event names and optional value schema. The renderer receives typed properties, rendered children, a scoped value and write callback when supported, and an event dispatcher. Document authors can compose existing components through named definitions.

Expressions use an allowlisted JSON syntax tree. State writes are limited to declared keys and validated before commit. Rendering uses text, restricted Markdown, untrusted-mode KaTeX and fixed SVG elements. The editor will retain the last valid preview when a draft contains errors.

## Phases and issue backlog

1. **Foundation · Version the document contract and registry.** Accept version 1 documents and reject invalid shapes with actionable paths.
2. **Foundation · Implement the isolated state and recursive renderer.** Evaluate safe expressions, apply atomic actions and render conditions, repeats and definitions.
3. **Core · Build the reusable component library.** Deliver the requested content, layouts, inputs, learning interactions and accessible visualizations.
4. **Core · Build the playground and examples.** Support editor feedback, preview, state inspection, reset, formatting, import/export and seven lessons.
5. **Core · Verify the platform and publish the authoring contract in the repository.** Exercise document validation, rendering, security, state and accessibility.
6. **Optional · Add a structural JSON editor.** Explore tree editing and schema-aware completion after the source editor ships.
7. **Optional · Add a document gallery.** Explore storage, sharing and migration after the local workflow ships.
