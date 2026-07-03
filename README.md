# DoneCheck

**Stop merging pull requests that don't actually do what the ticket asked.**

DoneCheck is a GitHub Action that reads the issue a pull request is linked to, extracts (or infers) its Definition of Done, checks whether the PR's code satisfies each criterion, and posts a single, live-updating comment showing what's done and what's left.

It is **advisory, not a merge gate**. It reports a neutral check and tells you what's outstanding. It never blocks a merge on a guess.

## What it does

- **Finds the linked issue** via closing references (`Closes #123`) or `#`-mentions in the PR body.
- **Reads the Definition of Done** from an "Acceptance Criteria" / "Definition of Done" heading or a checkbox list. If there isn't one, it **infers a best-guess** set of criteria from the issue and labels it clearly.
- **Grades every criterion** against the diff as **Met**, **Not met**, or **Can't tell from the diff**.
- **Tells you what's left**, split into two honest buckets:
    - **Outstanding (missing in the code)** — concrete todos.
    - **Needs manual check** — things a diff can't prove (runtime, visual, external behaviour).
- **Updates one comment** in place on every push, so it reads as a live "distance to done" tracker.

### The honesty rule

An LLM reading a diff can confirm code-level facts (an endpoint was added, a test exists) but not runtime or visual behaviour. DoneCheck is built to say **"can't tell from the diff"** rather than guess. A tool you can trust is a tool you leave switched on.

## Quickstart

1. Add your Anthropic API key as a repository secret named `ANTHROPIC_API_KEY`.
2. Create `.github/workflows/donecheck.yml`:

```yaml
name: DoneCheck
on:
    pull_request:
        types: [opened, ready_for_review, synchronize]

permissions:
    contents: read
    issues: read
    pull-requests: write
    checks: write

jobs:
    donecheck:
        runs-on: ubuntu-latest
        steps:
            - uses: your-org/donecheck@v1
              with:
                  anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
```

3. Link an issue from your PR with `Closes #123` and open the PR. DoneCheck comments within a minute.

## Configuration

Optional file at `.github/donecheck.yml`:

```yaml
model: claude-haiku-4-5 # default. claude-haiku-4-5 for cost, claude-opus-4-8 for depth
run_on: [opened, ready_for_review, synchronize]
dod_source: auto # auto | acceptance-criteria | checkboxes | pr-template
max_diff_kb: 200 # cap the diff sent to the model
infer_when_missing: true # infer a DoD when the issue has none
strict_mode: false # true = fail the check (not just neutral) on outstanding items
```

### Inputs

| Input               | Required | Default                 | Description                                          |
| :------------------ | :------- | :---------------------- | :--------------------------------------------------- |
| `anthropic_api_key` | yes      |                         | Anthropic API key.                                   |
| `github_token`      | no       | `${{ github.token }}`   | Token for reading the PR/issue and posting comments. |
| `config_path`       | no       | `.github/donecheck.yml` | Path to the config file.                             |

### Required permissions

`issues: read`, `pull-requests: write`, `contents: read`, and `checks: write` (optional; the comment still works without it).

## How linking works

DoneCheck resolves the issue in this order and stops at the first hit:

1. **Closing references** — `Closes #123`, `Fixes #123` (most reliable).
2. **Body mentions** — the first `#123` in the PR description that points to an open issue.

If nothing resolves, it posts a short note explaining how to link an issue and does nothing else.

## Example output

See [`examples/`](examples/) for a sample issue, PR diff, and the comment DoneCheck posts.

## Development

```bash
npm install
npm run typecheck   # type-check without emitting
npm run build       # bundle to dist/index.js with @vercel/ncc
```

GitHub runs the committed `dist/index.js`, so rebuild and commit `dist/` whenever `src/` changes.

## Why this exists

Code review tools check _how_ code is written. Almost nothing checks _whether the change does what the ticket asked_. DoneCheck closes that gap by putting the acceptance criteria and the diff in front of a model and reporting, criterion by criterion, how far the PR is from done.

## License

MIT. See [LICENSE](LICENSE).
