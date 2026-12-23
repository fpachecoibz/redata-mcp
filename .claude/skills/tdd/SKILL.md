---
name: tdd
description: Test-driven development (TDD) - the red-green loop, one vertical slice at a time. Use when building a feature or fixing a bug test-first, or when the user mentions "red-green-refactor".
---

# Test-driven development

TDD is the **red → green** loop. How each test is written is up to the project's testing guidelines.

Work in **vertical slices**: one test, the code that passes it, and only then the next test, chosen with what this one taught you. Tests written in bulk check imagined behavior.

The first slice is a **tracer bullet**: the typical case, from end to end. For a bug, it is the test that reproduces it.

## The loop

1. **Red.** Write one test for the next behavior and run it. Done when it fails because the behavior is missing, not because of a typo, an import or bad test data.
2. **Green.** Write only the code that this test needs, and run the tests again. Done when all of them pass.

The loop ends when every behavior asked for has a test that has been red and is now green.

Refactoring comes after the loop, with the tests green and unchanged.
