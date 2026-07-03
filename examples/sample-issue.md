# Issue #42: Add password reset via email

Users who forget their password have no way to recover their account.

## Acceptance Criteria

- [ ] A "Forgot password?" link on the login page opens a reset-request form
- [ ] Submitting a known email sends a reset link that expires after 1 hour
- [ ] Submitting an unknown email shows the same confirmation (no account enumeration)
- [ ] The reset link opens a form to set a new password, with validation
- [ ] Unit tests cover the token generation and expiry logic
