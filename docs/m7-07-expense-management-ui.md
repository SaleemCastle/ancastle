# M7-07 Expense management UI

The Expenses workspace uses the existing organization context and management
API. The expense list supports text, category, farm, attribution, lifecycle,
payment-status, and date-range filters. Farm options come from the signed-in
membership context. The server and expense API verify access again.

Expense forms create drafts with exact JMD decimal strings. The expense is
recognized at purchase when an authorized user posts it. Drafts can be edited;
posted expenses support append-only void corrections and payment events.
Payment reversals retain their reason and original event. Shared expenses
remain unallocated. The UI does not create invoices, deplete inventory, or
assign flock-level dollar cost.

Category management supports custom category creation, rename, and archive.
Default categories remain protected, and archival preserves old expense
references. Staff with read permission can browse expense and category history
without write controls.

Focused coverage verifies form actions use the authoritative organization,
permission checks, strict JMD/date validation, idempotency headers, dedicated
lifecycle/payment endpoints, and exact payment-balance arithmetic.
