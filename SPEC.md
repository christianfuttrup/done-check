# Spec: DoneCheck — an LLM PR reviewer that checks code against the ticket's Definition of Done

> **Status:** Draft spec, pre-implementation. Working name "DoneCheck" (placeholder, change freely).
> **Purpose:** A GitHub Action that reads the issue a pull request is linked to, extracts (or infers) its Definition of Done, checks whether the PR's code satisfies each criterion, and posts a live "what's left before this is done" comment.
> **Context:** This is the flagship open-source artefact in the Global Talent evidence plan (evidence doc #3, recognition criterion; also feeds AI-innovation criterion 1). See `../Global Talent Evidence Plan.md`.

## 1. One-line thesis

Stop merging pull requests that don't actually do what the ticket asked.

## 2. The problem

Code review checks *how* code is written. Almost nothing checks *whether the change does what the ticket asked for*. Acceptance criteria live in the issue, the code lives in the PR, and a human is left to hold both in their head. DoneCheck closes that gap: it reads the linked issue's Definition of Done and reports, per criterion, whether the diff satisfies it and what is still outstanding.

## 3. Goals and non-goals

**Goals**
- Resolve the issue a PR is linked to, robustly, with fallbacks.
- Extract an explicit Definition of Done, or infer a best-guess one when none exists.
- Grade each criterion against the diff: **Met / Not met / Can't tell from the diff**.
- Post a single, live-updating PR comment that includes an actionable list of what is missing.
- Be genuinely usable on real repos so it earns adoption (stars, installs, contributors).

**Non-goals (v1)**
- Not a runtime/behavioural verifier. It reads diffs, not a running app.
- Not a merge gate. It reports a **neutral** check status, never blocks.
- Not a style/lint tool. That space is crowded; this is about acceptance criteria.
- No multi-issue aggregation in v1 (resolve one primary issue).

## 4. End-to-end flow

1. **Trigger** on `pull_request` events: `opened`, `reopened`, `ready_for_review`, and `synchronize` (new commits). Skip drafts.
2. **Resolve the linked issue** via the fallback chain (section 6).
3. **Extract or infer the Definition of Done** from that issue (section 7).
4. **Fetch the PR diff** and metadata (changed files, additions).
5. **Evaluate** each criterion against the diff via the LLM (section 8).
6. **Generate the outstanding-work list**, split into "missing in code" vs "needs manual check" (section 9).
7. **Render and upsert** the PR comment (section 10).
8. **Set a neutral check** summarising the result (section 11).

## 5. Trigger and cost control

- Runs on PR open/reopen/ready-for-review and on new commits.
- Debounce: on rapid pushes, only the latest run's comment matters; cancel in-progress runs with a concurrency group keyed to the PR.
- Optional input `run_on: [opened, ready_for_review]` to let cost-sensitive teams skip per-commit runs.

## 6. Issue-linking resolver (fallback chain)

Resolve in this order; stop at the first hit:

1. **Closing references.** GitHub GraphQL `pullRequest.closingIssuesReferences` (populated by `closes #123`, `fixes #123`, etc.). Preferred and most reliable.
2. **Body mentions.** Parse `#<number>` references in the PR body; take the first that resolves to an open issue in the repo.
3. **Branch name.** Parse a leading issue number from patterns like `feature/123-...`, `123-...`, `bugfix/PROJ-123` (numeric GitHub issues only in v1).

If none resolve: post a short comment saying no linked issue was found, explain the three ways to link one, and exit without grading. Never guess which issue was meant.

**Edge cases:** multiple closing refs → take the first, note the others were ignored. Cross-repo references → out of scope v1, treat as unresolved.

## 7. Definition-of-Done extraction and inference

**Extraction (preferred).** Parse the issue body for, in order:
- A markdown heading matching `Definition of Done`, `Acceptance Criteria`, `AC`, or `Done when` (case-insensitive), taking the list beneath it.
- Failing that, any top-level checkbox list (`- [ ]` / `- [x]`) in the body.

Each extracted line becomes one criterion. Preserve checkbox state as a hint (already-checked items are lower priority to re-verify).

**Inference (best guess).** If no explicit DoD is found, send the issue title + body to the LLM and ask it to produce 3-6 concrete, testable acceptance criteria. Mark the whole set as **inferred**. In the comment, clearly label it "Inferred Definition of Done" and invite the team to confirm or edit it (an adoption loop: the tool nudges teams toward writing real DoDs, and confirmed criteria are more reliable next time).

**Config override.** A repo can point at a different source (e.g. a PR-template section) via `dod_source` in config.

## 8. Criterion evaluation

For each criterion, the LLM receives: the criterion text, the issue summary, and the PR diff (changed files with hunks). It returns a structured verdict per criterion:

- `status`: `met` | `not_met` | `unknown`
- `evidence`: a short justification, with `file:line` pointer(s) when applicable
- `confidence`: `high` | `medium` | `low`

**The honesty rule is load-bearing.** `unknown` ("can't tell from the diff") is a first-class outcome, used whenever the criterion depends on runtime, visual, or external behaviour the diff can't show. Overclaiming is the fastest route to uninstalls, so the prompt explicitly instructs: prefer `unknown` over a confident wrong `met`/`not_met`.

**Context handling.** If the diff exceeds the model's practical context, evaluate per changed file relevant to each criterion, or summarise large files first. v1: cap total diff size, and if exceeded, note in the comment that only the N largest relevant files were considered.

Use structured output (tool/JSON schema) so results are machine-parseable, not free text.

## 9. Outstanding-work generation

Derived from the verdicts, split into two clearly separated lists:

- **Outstanding (missing in code)** — from `not_met`. Concrete todos with a location hint where possible. Example: "No test covers the failed-payment path in `checkout.service.ts`."
- **Needs manual check** — from `unknown`. Flagged for a human, never phrased as a code todo. Example: "Criterion asks the modal to match the Figma. Verify visually."

Never tell someone to add code that may already exist but was unverifiable. Keeping these buckets separate is what protects trust.

## 10. PR comment (single, live-updating)

Upsert one comment (find-by-marker, edit in place; never spam a new comment per push). Structure:

1. **Summary line:** `✅ 3/5 criteria met · ⚠️ 2 outstanding · ❔ 1 needs manual check`. Note if the DoD was **inferred**.
2. **Criterion table:** `Criterion | Status | Evidence`.
3. **What's left:** the two checklists from section 9. Rendered as GitHub checkboxes so contributors can tick items off.

A hidden HTML marker comment (`<!-- donecheck:v1 -->`) identifies the comment for upsert.

## 11. Check status

Publish a Checks API result, always **neutral** in v1 (never `failure`):
- All met → `neutral`, title "All criteria met".
- Outstanding or unknown present → `neutral`, title "N outstanding, M need manual check".

A tool that hard-blocks on a best guess gets switched off. A tool that advises gets left on, and left-on is what produces adoption metrics. A future `strict_mode` input can opt teams into `failure` if they want it.

## 12. Configuration (`.github/donecheck.yml`)

```yaml
model: claude-sonnet-4-6        # default; claude-haiku-4-5 for cost, claude-opus-4-8 for depth
run_on: [opened, ready_for_review, synchronize]
dod_source: auto                # auto | acceptance-criteria | checkboxes | pr-template
max_diff_kb: 200
infer_when_missing: true
strict_mode: false              # future: fail the check on outstanding items
```

Secrets: `ANTHROPIC_API_KEY` (and `GITHUB_TOKEN`, provided by Actions).

## 13. LLM design

- **Provider:** Anthropic (Claude) as the default. This is the latest and most capable model family and it strengthens the AI-innovation narrative. Abstract the LLM call behind a small interface so other providers can be added later; provider choice helps adoption.
- **Default model:** `claude-sonnet-4-6` (balance of quality and per-PR cost). `claude-haiku-4-5` for cost-sensitive teams, `claude-opus-4-8` for hardest cases.
- **Two prompt roles:** (a) DoD inference from an issue, (b) per-criterion verdict against a diff. Both use structured output.
- **Determinism:** low temperature; the schema forces consistent shape.

## 14. Tech stack

- **Language:** TypeScript. Plays to your strength and to the Angular/TS audience that will star it.
- **Runtime:** Node-based GitHub Action (`@actions/core`, `@actions/github`, GraphQL for closing refs).
- **LLM:** Anthropic TypeScript SDK.
- **Distribution:** GitHub Marketplace listing so installs are counted for you. Also usable as a plain workflow step.

## 15. MVP scope (Week 4, ~6 hours) vs later

**MVP (ship this first):**
- Triggers: `opened`, `ready_for_review`.
- Issue resolver: closing refs + body `#` mentions (skip branch-name parsing).
- DoD: extract from `Acceptance Criteria` / `Definition of Done` heading or checkboxes; infer when missing.
- Evaluate criteria with Met/Not met/Can't tell + evidence.
- One upserted comment with summary, table, and the two outstanding lists.
- Neutral check.
- README + run it on 2-3 of your own repos so screenshots are real.

**Later (Week 7 depth):**
- Branch-name fallback, multi-file context strategy, confirm-inferred-DoD loop, `strict_mode`, per-commit `synchronize`, additional providers, a "confirm these inferred criteria" checkbox flow.

## 16. Evidence capture (maps to the visa plan)

Screenshot/collect at Week 11 for evidence doc #3:
- GitHub stars and forks over time.
- Marketplace install count.
- Any outside contributors / merged PRs (proves others engage with your work).
- A list of real repos using it.
- One endorsement or repost from a recognised engineer (also feeds the "endorsed by an expert" criterion).

Keep this public repo and your internal BEUMER AI-tooling write-up (evidence doc #6) as genuinely separate artefacts describing related work. That corroboration is what reads as recognition, not reuse.

## 17. Open decisions before building

1. **Name.** DoneCheck is a placeholder. Alternatives: TicketGuard, DoDBot, ClosesCheck.
2. **Provider-agnostic from day one, or Anthropic-only for the MVP?** Recommendation: Anthropic-only MVP, abstracted internally.
3. **Confirm-inferred-DoD loop in MVP or later?** Recommendation: later. It's the best adoption hook but adds scope.
4. **Marketplace listing now or after traction?** Recommendation: list early; installs are the metric that matters for evidence.

## 18. Suggested repo structure

```
donecheck/
  action.yml                 # Action metadata + inputs
  src/
    main.ts                  # entrypoint / orchestration
    github/issue-resolver.ts # closing refs + mention fallback
    github/diff.ts           # fetch + shape the PR diff
    github/comment.ts        # upsert the live comment
    dod/extract.ts           # parse explicit DoD
    dod/infer.ts             # LLM best-guess DoD
    eval/evaluate.ts         # per-criterion verdicts
    eval/outstanding.ts      # split not_met vs unknown
    llm/client.ts            # provider-abstracted LLM call
    config.ts                # load donecheck.yml + inputs
  README.md
  examples/                  # sample issue + PR + resulting comment (great for the article)
```
