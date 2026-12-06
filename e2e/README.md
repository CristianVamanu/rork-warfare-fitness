# Browser test suites

Nineteen suites that drive the real app in a real browser, from sign-up to a
saved workout, and check what ends up on screen and in the database.

They run against **local Firebase emulators only**. They cannot reach
production: the emulator project is `demo-warfare` (the `demo-` prefix means
Firebase treats it as offline-only), the runner sets no real credentials, and
the app only talks to an emulator in a development server started with the
switch in `src/lib/testEmulator.ts`, which a production build can never take.

## Run them

```bash
cd e2e && npm install && npx playwright install chromium && cd ..   # once
bash e2e/run.sh                 # all suites, about 30 to 45 minutes
bash e2e/run.sh quiz store      # only these
```

You also need Java (the emulators run on it). Do not run this on the
production server: it needs ports 3000, 8080 and 9099 and refuses to start
if any of them is in use.

The runner prints one line per suite and exits non-zero if any check fails.
Logs and screenshots go to `e2e/.out/` (not committed).

A suite that fails is run once more, because the development server compiles
each page on first use and a slow compile can time a page load out. A suite
that passes only on the second attempt is listed as such; one that fails
twice is a failure.

## The suites

| Suite | Covers |
|---|---|
| `quiz` | Onboarding quiz, program brief, the first workout, swaps for flagged areas |
| `store` | Store-app sign-up, plans and purchase states (test mode), on web, iPhone and Android |
| `flow` | Sign-up through to training, with and without plans |
| `intro` | Intro slides on several screen sizes |
| `chal` | Daily challenges: start, restart, home card, leave |
| `tour`, `tourdev` | App tour and welcome video, per platform |
| `paid` | What a paying member can open |
| `built` | A member's own saved programs: list, delete, current-program guard |
| `reset`, `reset2` | Password reset, in a browser and from the phone apps |
| `deltest` | Account deletion removes everything of the member's, and nobody else's |
| `ongoing` | Ongoing programs and repeating cycles |
| `workout` | Logging a real session on an ongoing cycle; next week's targets |
| `builder` | Workout Builder: build, change answers, back to the workout, save |
| `lists` | Program list and exercise library for a member, another member, a coaching member and staff |
| `stats` | Cached daily totals after logging and deleting entries |
| `trainer` | Events are filed under the member's trainer |
| `healthweb` | Health history is read once and shared between screens |

## What they do not cover

Real payments, real email and push delivery, real AI responses (the Workout
Builder's AI call is simulated), and anything that only exists on a phone:
Apple Health, Health Connect, store purchases, deep links.

## Adding a suite

Put `name.js` in `e2e/suites/`, print `PASS  ...` or `FAIL  ...` per check
(and `CRASH ...` if it cannot continue), exit non-zero on failure, and add
the name to `ALL` in `e2e/run.sh`.
