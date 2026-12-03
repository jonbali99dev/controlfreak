# Controlfreak interface restructure

Goal: mobile-first charcoal/off-white lists with compact navigation, nested draggable tasks and immediate local edits with explicit/idle batch push.

Architecture: retain React, Workers, Access, D1 and existing revision/idempotency API. Extend the existing item JSON with optional parentId, description and urgent; normalize legacy defaults on read. No SQL migration. Validate parent existence, same-list membership and cycles. Archive hides descendants without deleting them.

Implementation:
- [x] Add domain regression tests for nested tasks, cycles, descriptions, urgency and ancestor visibility; implement compatible defaults and validation.
- [x] Add a local queue with operation validation, bounded batches, durable tab drafts, exact retry keys and safe conflict behavior. Test immediate edits, chunking and retries.
- [x] Restyle compact monochrome app; add Today overview, account controls/confirmed logout and footer archive/backup.
- [x] Add touch/keyboard drag handles with before/after/nest targets, collapsible children, prominent dates and card editor with descriptions/parent/subtask controls. Comma-separated quick creation.
- [x] Verify lint/types/domain/database tests/build and mobile browser flows including delayed saves, reload recovery and conflicts. Record limits.

Decisions: 90 seconds of no user activity triggers push only when dirty. Manual push is fixed above navigation, red when dirty and grey otherwise. Keep page zoom available for accessibility; 16px form text prevents iOS focus zoom. Today provides current due/urgent tasks and quick links; actual Dot scheduling requires the later integration and no delivery schedule is invented here.

Review focus: cycles and cross-list parenting; archived descendants; queued edits while a request is in flight; lost-response exact retries; concurrent external edits never silently overwrite local work.
