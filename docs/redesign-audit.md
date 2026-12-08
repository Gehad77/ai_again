# Men El Chat usability audit and implementation plan

## Existing application

| Area | Routes and operations |
|---|---|
| Public | Landing page, store creation, customer storefront, website chat, privacy. Storefront and standalone chat have different entry points and customer contexts. |
| Access | Owner sign-in, email recovery, hosting recovery, customer signup and sign-in. Owner and customer sessions serve distinct roles. |
| Sales | Dashboard overview, inbox, customer directory and insights, manual and storefront orders, payment confirmation. |
| Inventory | Product catalog, stock adjustments and movements, product analytics, price simulator. The simulator is independent of live catalog pricing. |
| Finance | Store profit and loss, operating expenses, cash flow, income tax planning, sales and product targets, project expenses with services, usage, rates and payment history. |
| Administration | Channel setup and provider diagnostics, workspace settings, assistant policies, help. |
| Backend | Node HTTP routing, PostgreSQL workspace and merchant schemas, store-scoped webhooks and AI jobs, shared financial and project pricing modules. |

## Findings before implementation

- The sidebar offers a separate item for every report, tool and settings page. Several closely related destinations compete for attention.
- Sales and per-product target editors are mounted on three pages. Profit by product is repeated on the operating expense and profit and loss screens. Both copies use the same data and can move to a single destination each.
- Operating expenses, cash movements and project payments represent different accounting events. Their tables and calculations must remain distinct. Similarly, a store order payment and a payment for an external service serve different workflows.
- Project expenses opens with ten cards and then shows a wide service table, payment history and exchange rates all on one screen. Every service row exposes several actions and repeats pricing, usage and plan details.
- The monthly record button appears against each service and in history. Both are useful entry points when they open the same editor. Exchange-rate setup needs a direct path from a missing-rate warning and from a payment editor.
- Project and period selections reset when returning to that page. Its overview, service table and detailed estimates do some of the same pricing work.
- Storefront and dashboard API endpoints already enforce role and tenant boundaries. Project payment records use a database key and transaction, and confirmed payments carry historical currency values. No duplicate database records were established by this code audit.

## Plan

1. Make Overview, Sales, Inventory, Accounts and Settings the primary navigation. Use accessible section links for the existing destinations and keep direct URLs.
2. Keep target editing under Targets and product profitability under Profit and loss. Preserve contextual shortcuts, report periods and links to existing forms.
3. Consolidate project expenses into Services, Expense history and Exchange rates views inside the same project context. Keep essential summary values visible, move optional information into expandable details and add a searchable service table and one detail view per service.
4. Reuse existing forms, currency resolution and financial models. Redirect missing-rate prompts to the centralized rate editor and continue storing confirmed payment rate snapshots.
5. Keep existing routes and database data. Validate the changed workflows, direct links, Arabic layout and reduced-width behavior. Any cleanup requiring deletion or reconciliation requires separate authorization.

## Implementation and verification

| Workflow | Before | After |
|---|---|---|
| Dashboard navigation | Every feature visible in a long sidebar | Five primary destinations with contextual links and direct page URLs |
| Sales and product targets | Same editor available in three separate pages | Targets owns both edits. Existing target links open that page. |
| Product profitability | Shown in expenses and profit and loss | Profit and loss owns the report, with a shortcut from expenses |
| Project expenses | Ten summary cards, service details, payments and FX on one long page | Four summary figures, optional cost breakdown, and tabs for services, history and FX |
| Service management | Wide table repeats plan, usage, forecast and editing actions on every row | Searchable, incrementally displayed service list. A detail dialog contains the editor shortcut, usage and payment history. |
| Missing rates | User has to find the right currency section | A shared rates tab opens with the currency prefilled from service details. Unconfirmed figures recalculate with the current saved rate and paid amounts keep the confirmed rate. |
| Project context | Project and month reset on returning | Project, month and section persist during navigation within the same signed-in dashboard. |

The navigation and project workspace reuse existing button, table, form, dialog and notification styles. The project module loads only on demand. Recording and correcting project payments use a single rate lookup for the applicable currency pairs inside the existing transaction. No database migration or new external services were required. Existing customer and owner auth, product/stock and order operations, operational expenses, cash flow, tax planning, chat, and channel workflows retain their existing endpoints.

Automated tests cover sessions and tenant separation, customer chat and orders, inventory, finance and targets, and project currency and payment correction. The browser walkthrough covers mobile and desktop navigation, targets, expense form access, service search and details, contextual FX setup, recording a payment and restoring the project context.

Remaining scope: Other feature pages use the shared navigation, while their distinct form and report layouts remain. The service list paginates in the browser; API-level pagination, a cross-project notification center, and a full performance benchmark were outside this change. No historical records were merged or removed.

Modified files: `public/app.js`, `public/business-view.js`, `public/project-expenses-view.js`, `public/style.css`, `public/i18n.js`, `project-expenses.js`, `tests/project-summary.test.js`, and this audit.
