<!-- This is an illustrative example of the comment DoneCheck posts. -->

## DoneCheck

**3/5 criteria met** · ⚠️ 1 outstanding · ❔ 1 need manual check

Checked against the Definition of Done in #42.

| Criterion | Status | Evidence |
| :-- | :-- | :-- |
| A "Forgot password?" link on the login page opens a reset-request form | ❔ Can’t tell | Adds `ForgotPasswordForm` component, but whether the login page renders the link can't be confirmed from the diff. |
| Submitting a known email sends a reset link that expires after 1 hour | ✅ Met | `auth.service.ts:88` creates a token with `expiresIn: '1h'` and sends via `mailer.send`. |
| Submitting an unknown email shows the same confirmation (no account enumeration) | ✅ Met | `auth.controller.ts:54` returns the same 200 response on both branches. |
| The reset link opens a form to set a new password, with validation | ✅ Met | `ResetPasswordForm.tsx` validates length and match before submit. |
| Unit tests cover the token generation and expiry logic | ⚠️ Not met | No test file touches `createResetToken`; `auth.service.spec.ts` was not changed. |

### ⚠️ Outstanding (missing in the code)

- [ ] No test covers `createResetToken` / expiry in `auth.service.ts`. Add cases to `auth.service.spec.ts`.

### ❔ Needs manual check (can’t be judged from the diff)

- [ ] Confirm the login page actually renders the "Forgot password?" link — the component exists but its placement isn't in this diff.

<sub>🤖 Posted by DoneCheck. This is advisory, not a merge gate.</sub>
