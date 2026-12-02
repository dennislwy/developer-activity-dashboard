---
paths:
  - "**/*.js"
  - "**/*.jsx"
---

# JavaScript documentation (JSDoc, TypeScript-flavored)
- Add a `/** */` block to every exported function, class, and module-level variable.
- In `.jsx` files, document every exported React component. Describe its props with `@param {object} props` and one `@param {type} props.name` line per prop, or with a shared `@typedef`.
- Use `@param {type} name` and `@returns {type}`. Include types even if the source is untyped.
- Use `@throws {ErrorType}` when a function is known to throw.
- Use `@typedef` for shared object shapes and `@type` for typed variables.
- Do not write documentation that merely restates the identifier name. Explain intent, behaviour, edge cases, and side effects.

### Inline comments
- Add inline comments only where the **why** is non-obvious: hidden constraints, subtle invariants, workarounds, or surprising behaviour
- Explain design choices when an alternative would seem equally valid
- Do not comment on what the code does if well-named identifiers already make it clear
- Keep inline comments on their own line above the relevant statement, not trailing

### Existing comments
- Match the existing code style and indentation of each file
- Preserve all existing comments that are still accurate; update any that are stale or misleading
