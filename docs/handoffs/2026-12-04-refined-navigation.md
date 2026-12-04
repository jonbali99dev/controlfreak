# Navigation hierarchy and heading refinements

Source `4698e52` was pushed directly to main after checks, then deployed to https://controlfreak.jonbali99dev.workers.dev/ under the owner's standing authorization.

## Behaviour

- Main destination icons/text use bright white when active and light grey when idle, with no active selection block or frame. Give this bottom row 14px top padding and 60px destination targets; safe-area spacing and measured dock clearance remain intact.
- The list/project/Notes tab strip has a grey neutral surface (`#242424`), only vertical dividers on idle entries, and a 3px white frame around the active entry. Keep assigned colours and contrasting text; remove the neutral selected shine.
- Remove sublist tabs from the bottom dock. Under a selected list's title, a one-line horizontally scrollable guide offers Main list, ↳ sublist links and + Sublist. Sublist pages offer a back-to-parent link. Hidden tab preferences remain respected by guide shortcuts; sublist sections still expose their page navigation.
- Main list is a disclosure for the selected list's own tasks, independent of its sublists. Save its collapse state using existing device-local preferences. The header task plus synchronously reveals the main area before rendering/focusing inline entry, preserving mobile keyboard activation. No new list entity or data relationship is created.
- Coloured page and group headings extend to the mobile app edges. Maintain page gutters for text/actions and root-checkbox alignment; preserve sublist indentation inside full-width headers. Collapse clipping allows horizontal colour bleed while retaining vertical reveal motion.
- Keep the brand header sticky, solid and opaque with 16px top breathing room plus the iPhone top safe-area inset. Its contents remain above page content while scrolling.
- Update [interface-design.md](../interface-design.md) with these conventions for future changes.

No database, API, connector, authentication or dependency changes. No production content was mutated by verification.

## Verification

- Lint, TypeScript and all 64 unit/Worker tests passed with `npm run check`.
- Production build passed; all 48 browser tests passed on the final build. New checks cover Main list collapse/persistence, independent sublist contents, local guide navigation, focused entry after reopening, grey tab strip/active frame, unboxed main navigation, top padding/sticky header, full-width root/nested colour headings and title/checkbox alignment at 320px. Existing drag/swipe/reorder, Notes, refresh, imports, passkey recovery and exact-retry checks passed.
- Reviewed narrow-phone screenshots; keep the guide on one line with horizontal scrolling instead of wrapping its final add action.
- Review found no material regressions. Browser automation uses mobile Chromium; physical iPhone Safari appearance remains a device acceptance check.
- All 21 [live HTTP checks](refined-navigation-release-verification.json) passed.

## Deployment

- Source: `4698e52`.
- Version: `1e0e352d-8c75-4b15-abac-9973231544fc`, 100%.
- Deployment: `b0089603-60bb-4a6b-ae9e-694fa4b3816a`.
- Backend etag unchanged: `48663051e995699511a51412ff388255a443337ff4a94ba83b543eaf0df7e4bf`.
- Readback confirmed original production D1, passkey origin/RP, named ControlfreakControl Workflow handler, compatibility settings and private worker-first assets.

Rollback presentation independently; retain Notes and showAsTab-aware validation from prior releases.
