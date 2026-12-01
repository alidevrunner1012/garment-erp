# Decisions

## Test and boundary libraries

- Jest + Supertest + MongoDB Memory Server: execute characterization, transaction and HTTP tests locally.
- Playwright: exercise portal navigation and browser golden paths on the local stack.
- Architecture boundary enforcement uses `backend/scripts/checkBoundaries.js`, which rejects direct imports
  from Factory modules into legacy Warehouse folders and allows shared modules.

No new runtime UI or business library was added in M1.

## Local-first assets

- `@fontsource-variable/plus-jakarta-sans` and `@fontsource-variable/jetbrains-mono`: bundle fonts with the frontend so local development works offline without Google Fonts requests.
