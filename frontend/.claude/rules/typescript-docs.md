---
paths:
  - "**/*.ts"
  - "**/*.tsx"
---

# TypeScript documentation (TSDoc)
- Add a `/** */` block to every exported `class`, `interface`, `type`, `enum`, `function`, and `method`.
- In `.tsx` files, document every exported React component and its props `interface` or `type`. Add a `/** */` line to each prop whose purpose is not clear from its name.
- Use `@param name` and `@returns` on all non-void exported functions and methods. Do not repeat the type in the tag; the signature already holds it.
- Use `@throws` when a function is known to throw.
- Use `@remarks` for non-obvious design decisions or constraints (for example, why a pattern was chosen over an alternative).
- Use `@example` where it clarifies the usage of a complex API surface or hook.
- Do not write documentation that merely restates the identifier name. Explain intent, behaviour, edge cases, and side effects.

### Inline comments
- Add inline comments only where the **why** is non-obvious: hidden constraints, subtle invariants, workarounds, or surprising behaviour
- Explain design choices when an alternative would seem equally valid
- Do not comment on what the code does if well-named identifiers already make it clear
- Keep inline comments on their own line above the relevant statement, not trailing

### Existing comments
- Match the existing code style and indentation of each file
- Preserve all existing comments that are still accurate; update any that are stale or misleading
