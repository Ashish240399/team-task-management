# Theme selection and admin password design

## Intent and current state
Users need to choose light/dark explicitly, and administrators need a discoverable way to change their own password. Existing next-themes provider follows the system and already persists preferences; both CSS palettes exist. The account menu's My login dialog opens live, but has no confirmation field or inline errors. The admin card excludes all reset/edit controls, explaining the missing action on Team & logins. No failed live password submission has been observed.

## Approach
Use the installed next-themes provider and existing dropdown components for a Light/Dark/System selector in the app header and login page. A new storage/database implementation would duplicate existing persistence. Default remains System; explicit choices persist on this browser, across navigation/reloads/login. Use a stable trigger during hydration and radio items with checked state.

Extend the existing AccountDialog with a password-only mode, and expose Change password in the account menu and on the signed-in admin's own card. Preserve My login for username changes. Reuse the authenticated changeOwnCredentialsAction, add schema validation, verify current password, store bcrypt hash and encrypted copy, audit metadata only, revoke other sessions on password changes while preserving this browser's existing token and 7am cutoff. Other admins' cards must not expose this self-service control.

The form requires current password, new password (8+ characters), matching confirmation, masked fields, optional visibility controls, inline accessible errors, pending-submit protection and a clear success message. Username editing can omit a new password and must refresh shell labels after success. No new dependencies or palette redesign.

## Verification and release
TDD for real provider theme changes/persistence, role-aware entry points, mismatch/short/wrong-current/server errors and successful credential persistence/session invalidation with mocked DB transport and real bcrypt/encryption. Full suite, lint, production build/typecheck and independent review before dev push then main merge. Live-test both themes/reload and discoverability in authorized in-app browser. Actual production credential entry/change is user handoff under browser policy; do not enter a new password or alter the production account as an automated test.

## Workflow decisions
User already opted out of further design/plan questions and requested this checkout on dev, then main. Proceed inline with the established Superpowers/TDD process. Keep prior daily session policy unchanged. Never store production credentials in repository or docs.
