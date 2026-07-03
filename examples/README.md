# Example

A worked example of DoneCheck in action:

- [`sample-issue.md`](sample-issue.md) — an issue with an explicit Definition of Done.
- [`sample-comment.md`](sample-comment.md) — the comment DoneCheck posts on a PR that links this issue with `Closes #42`.

Note how the comment separates what is genuinely **missing in the code** (a missing test) from what simply **can't be judged from the diff** (whether the login page renders the link). That distinction is deliberate: DoneCheck never tells you to add code that might already exist but wasn't visible in the change.
