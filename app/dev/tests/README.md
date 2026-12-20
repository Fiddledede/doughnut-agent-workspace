# App checks

Run the checks from the application folder with `npm test`. The test runner starts an isolated copy of the app using `dev/tests/fixture`; it does not use a person's workspace or contact external services by default.

Run one check with `npm test -- --only 18-screens`, or retain the isolated test copy with `npm test -- --keep`. Use `npm run lint` for ESLint.

The screen inventory is in `screens.mjs`. Check 18 opens each screen and records accessibility, keyboard, target-size, and reduced-motion findings under `dist/step18/`. Coverage reports are written under `dist/coverage/`.
