---
name: lint-copy
description: Lint the copy deck before it ships. Use for "lint my copy deck".
---

# Lint copy

## Steps
1. Run scripts/lint_strings.py on the deck.
2. Check the tables. If the deck has tables, run `npm run lint:tables` before you finish.
3. Finish. Run `npm run build` to see that it still compiles.

## Done When
- No button reads "Submit"
- Plain words a user would say
