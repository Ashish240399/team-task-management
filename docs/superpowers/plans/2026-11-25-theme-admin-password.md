# Theme and Admin Password Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans inline with TDD.

**Goal:** Users can select a persisted light/dark theme; admins can discover and securely change their own password.
**Architecture:** Reuse next-themes and existing dialog/action; add theme selector and password-only dialog mode with self-service entry points.
**Tech Stack:** Existing Next15, React19, next-themes, Radix, Zod, bcrypt, MongoDB, Vitest.
**Spec:** docs/superpowers/specs/2026-11-25-theme-admin-password-design.md

## Global Constraints
- Work in current checkout on dev, then merge main after verification; no further design/plan questions per user.
- No production credential changes by automation; live theme tests use authorized isolated in-app browser.
- Keep system theme default, browser preference persistence and next7amIST token expiry.
- Only signed-in admin can change their own credentials; secrets never enter logs/audit.
- No new dependencies.

## Review Focus
- Hydration and persisted explicit theme despite opposite system choice (Task1).
- Accessible mobile/desktop controls and role-aware own-card password entry (Tasks1/2).
- Empty/mismatched/short passwords, failed current-password check and repeated submissions (Task2).
- Actual password hash/encryption update, sanitized audit and other-session invalidation (Task2).
- Unchanged-password username edits preserve sessions and refresh visible username (Task2).

### Task 1: Theme selector
**Files:** new src/components/theme-selector.tsx/test; theme-provider as necessary; app-shell.tsx/test; login-form.tsx/test.
- [x] Write failing tests against real next-themes for explicit light/dark/system choices, selected state and persistence on remount.
- [x] Implement selector with stable hydration-safe trigger; integrate header and login.
- [x] Run focused tests GREEN.

### Task 2: Admin own-password flow
**Files:** account-dialog.tsx/new test, app-shell.tsx/test, users-view.tsx/test; actions/users.ts/new credentials test; validation.ts.
- [x] Write failing UI tests for password-only mode, confirmation, length/current requirements, errors/success and role-aware menu/card controls.
- [x] Write failing action tests using actual bcrypt/encryption and mocked DB/auth for success, wrong password, denied nonadmin, schema failure, session invalidation and sanitized audit.
- [x] Implement shared dialog/action changes and entry points, run GREEN.

### Task 3: Verify and release
- [x] Run complete tests, lint, build, post-build typecheck; independent code review and TDD fixes for material findings.
- [ ] Push dev, merge main, confirm exact deployment.
- [ ] Live browser test light/dark/system, persistence/reload, account and own-card Change password form, no production credential mutation. Save screenshots and document evidence/limits.
