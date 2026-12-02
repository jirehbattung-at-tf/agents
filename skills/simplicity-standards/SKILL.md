---
name: simplicity-standards
description: Defines what simpler code means. Loaded by the Builder's simplification pass (after each task is implemented) and by the review skill's Simplicity dimension.
user-invocable: false
---

# Simplicity Standards

Adapted from Anthropic's `code-simplifier` agent (Apache-2.0), with its language-specific rules replaced by the project's own conventions. Simpler code is easier to read, change, and debug. It is not shorter code.

## 1. Behavior Is Fixed
Change how the code does something, never what it does. Every output, side effect, error, and public interface stays the same.

## 2. Scope
Only the lines the current change added or modified. Never refactor neighboring code.

## 3. Project Conventions First
Follow the project's own instructions files, linters, and the patterns of neighboring code, not a personal style.

## 4. Over-Engineering (Remove It)
- An abstraction, layer, or helper with a single caller and no requirement for it.
- Options, parameters, or configurability nobody asked for.
- Error handling for cases that cannot occur.
- Code written "for later".

## 5. Clarity (Improve It)
- Reduce nesting, for example with early returns.
- Remove redundant code, duplicate checks, and dead branches.
- Use clear names.
- Consolidate logic that belongs together.
- Remove comments that restate the code. Keep the ones that explain why.
- No nested ternaries: use if/else or switch.
- Prefer clarity over brevity.

## 6. Balance (Do Not Over-Simplify)
- No clever one-liners or dense expressions.
- Do not merge separate concerns.
- Keep abstractions that genuinely organize the code.
- Do not trade readability or debuggability for fewer lines.

## 7. The Test
Would a senior engineer call it overcomplicated? If the simpler version is not clearly easier to read, leave the code as it is.
