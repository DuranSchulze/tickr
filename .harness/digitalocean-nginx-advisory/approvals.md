# Approvals

## Spec

- Path: `.harness/digitalocean-nginx-advisory/context-spec.md` (revision 2)
- SHA-256: `9639d2bfd6ba0a03d2b7c2aac4819742426ea8eb118feaced9e918a544a24df7`
- Approved: November 23, 2026, by user message “approve revision 2, split the notice commit”
- Decision recorded with the approval: ship the notice in its own commit, separate from the lint fixes in `89bd592` ([REQ-5](context-spec.md#req-5-publish-the-notice-to-production)).

## Workflow

- Path: `.harness/digitalocean-nginx-advisory/workflow.md` (revision 1)
- SHA-256: `a580f7a526cef3b1c5e294ca0e4715899b6249fd3fa1028fdf93bba8f1828d42`
- Cites spec revision 2, SHA-256 `9639d2bfd6ba0a03d2b7c2aac4819742426ea8eb118feaced9e918a544a24df7`, which matched the current spec bytes at approval.
- Approved: November 23, 2026, by user message “approve workflow revision 1”

## Re-approval — 2026-12-03

- Project-relative path `.harness/digitalocean-nginx-advisory/context-spec.md`
- SHA-256 `3ffb65392eff53511f841f552f608a9b8a8cb2edf786f056b746b87e53e9fc2d`
- Approved on December 3, 2026, by user message “I approve every current spec/workflow/QA artifact at the SHA-256s in the audit table above.”
- Supersedes the earlier spec approval for the changed bytes.

- Project-relative path `.harness/digitalocean-nginx-advisory/workflow.md`
- SHA-256 `a456dc099ba1303d8594b2b3f20a2ac79673c10b6732d5a44fa3cd10fcb5233f`
- Approved on December 3, 2026, by the same message.
- Supersedes the earlier workflow approval for the changed bytes. The workflow still cites spec revision 2 `9639d2bf…`; it must cite the current spec hash before execute.
