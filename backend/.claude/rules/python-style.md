---
paths:
  - "**/*.py"
---

# Python style
- Use Google style for docstrings.
- Every function must have type hints on parameters and return types, using the latest native syntax supported by the Python version in use.
- Prefer pathlib.Path over os.path for filesystem paths.

### Inline comments
- Add inline comments only where the **why** is non-obvious: hidden constraints, subtle invariants, workarounds, or surprising behaviour
- Explain design choices when an alternative would seem equally valid
- Do not comment on what the code does if well-named identifiers already make it clear
- Keep inline comments on their own line above the relevant statement, not trailing