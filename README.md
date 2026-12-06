# MaestroBench

Minimal, reproducible benchmark and grader for relationship-driven outreach agents ([Maestro](https://maestro.impulsearc.com/)).

Each run evaluates two prompts or models against the same five frozen high-value cases:

1. **Contact selection (`Today`):** exact rank order across promised work, dream contacts, upcoming travel, non-decider admins, and closed threads, plus ≤25-word steps.
2. **Cold / early decider:** local decision-maker follow-up (≤100 words, clean punctuation, real work link, no invented buyer needs, leveraging local presence to meet in person).
3. **Warm / onsite meeting:** promised-work contact in a city the user is visiting (spotting the overlap, respecting capacity, concise plan).
4. **Rep role / routing:** non-decider administrator who redirected hiring (no unsolicited pitch to the admin, proactive routing to the decider, accurate reading of available media).
5. **Hard tone:** declining a second below-level offer warmly with shared regret, no banned wording, keeping future opportunities open.

## Usage

```bash
# Compare two prompts (or two models) on a frozen suite
./bin/maestrobench examples/sample-cases.json \
  --a prompt-a.txt --b prompt-b.txt \
  --a-label "Baseline" --b-label "Candidate" \
  --out /tmp/compare.html --json /tmp/compare.json

# Compare two models on the same prompt (e.g. Claude Opus 5.5 vs Gemini 4 Neon)
./bin/maestrobench examples/sample-cases.json \
  --a prompt.txt --b prompt.txt \
  --a-runner claude --a-model claude-opus-5-5 --a-label "Claude Opus 5.5" \
  --b-runner agy --b-model gemini-4-neon-high --b-label "Gemini 4 Neon (High)" \
  --out /tmp/models.html

# Re-grade an existing run with updated deterministic checks and binary rubrics
./bin/maestrobench examples/sample-cases.json --grade-only /tmp/compare.json --out /tmp/scored.html
```

## Grading

- **Deterministic code checks** (`runDeterministicChecks` in `bin/maestrobench`): exact contact rank order, step word limits, email word cap, banned punctuation (ignoring inherited `Re:` subjects), required URLs, allowed actions, and banned decline phrases.
- **Objective binary rubrics** (`gradeRubric`): strict pass/fail checklist per case with cited evidence.
- **Blinded human review**: Left and Right flip randomly per case in the generated HTML page until **Reveal variants & tally** is clicked.

## Test

```bash
npm test
```
