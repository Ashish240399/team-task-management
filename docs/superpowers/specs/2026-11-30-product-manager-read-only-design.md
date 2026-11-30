# Product Manager read-only access

## Intent

The owner needs a separate login to share with a Product Manager. The PM must see the same business information as the admin, across all projects and people, without changing application data or accessing the owner's Assistant.

## Approach

Add a dedicated `product_manager` role to the existing username/password account system. Separate permission to view all business data from permission to administer it. This is the recommended implementation choice: reusing the admin role would grant writes and Assistant access, and a separate reporting application would duplicate existing screens.

## Behavior

- The admin can create or edit an account with the label **Product Manager (read-only)** in Team & logins, then share its username and password using the existing account workflow. The PM role is exclusive of Developer, QA, and Admin roles.
- PM users land on Dashboard and can view all projects, tasks and subtasks, sprints, QA work and issues, approvals, workload, team profiles, leave, reports and timesheets, settings, and audit history. Project membership and assignee filters must not hide information that the admin can see.
- PM screens provide navigation, search, filters, and detail viewing. Create, edit, delete, import, approve/reject, comment, assignment, timer, workflow, leave, account-management, and settings-change controls are absent. A read-only label explains the account's access.
- Server authorization rejects PM business mutations even if requests bypass the interface. Read requests remain usable independently of mutation guards. Existing admin, developer, and QA behavior is preserved.
- Assistant is absent from every navigation layout. Its page, APIs, conversations, commands, and generated reports remain admin-only, including direct requests.
- Team metadata is visible, but other users' passwords and credential reveal/copy/reset controls remain admin-only. Otherwise a PM could sign in as another user and bypass read-only access. Backup/export payloads must not expose authentication secrets.
- Signing in and out remains supported. No credentials are hard-coded, displayed in source, or automatically shared. Account creation takes place through the admin interface after the change is installed; this work does not deploy or alter a live database.

## Validation and delivery

Use TDD: write and run failing tests before each production change, implement the smallest change that passes, then refactor as needed. Cover account validation and persistence, global read visibility, mutation denial, desktop/mobile navigation, direct Assistant denial, credential isolation, and representative read-only screens. Run the full Vitest suite, TypeScript checks, lint, and a production build where environment configuration permits.

## Constraints and implementation choices

Use the existing Next.js, Mongoose, validation, and component patterns. Keep `isAdmin` reserved for actual administration and introduce explicit global-view/read-only checks. Inspect shared detail queries and actions so a blanket write restriction does not block detail viewing. No new authentication provider, dependencies, separate PM application, or automatic production account provisioning is required.
