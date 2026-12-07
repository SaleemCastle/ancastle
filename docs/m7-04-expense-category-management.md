# M7-04 Expense category management

Categories belong to an organization and are shared by its farms. The approved defaults are Feed, Livestock, Veterinary, Labour, Utilities, Transport, Equipment, Maintenance, Packaging, and Other. Existing organizations receive these defaults in the migration. For organizations created later, the first category list or write seeds missing defaults idempotently. A stable internal default key distinguishes default rows from custom rows and survives renames and archiving.

Custom categories can be created, listed, renamed, and archived. Archiving sets `isActive` to false; it never deletes the row or invalidates existing expense category references. Duplicate names are rejected within an organization. The API returns `isDefault` without exposing tenant ownership or the internal default key.

The category API is `GET`/`POST /organizations/{organizationId}/expense-categories`, `GET`/`PATCH /organizations/{organizationId}/expense-categories/{categoryId}`, and `POST /organizations/{organizationId}/expense-categories/{categoryId}/archive`. Reads require `expense-category:read`; create/update/archive require `expense-category:manage`. OWNER, ADMIN, and MANAGER receive both permissions; STAFF receives read only. All writes require an organization-scoped UUID `idempotency-key` and store an append-only command receipt with the actor and request fingerprint.

OpenAPI contract and generated Postman collection: `postman/specs/expense-categories.yaml` and `postman/collections/Expense Categories/`.
