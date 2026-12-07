# M7-09 Expense isolation and reconciliation coverage

This bounded audit reuses the expense, category, and persistence integration
suites. No expense or authorization behavior changed for this ticket.

| Acceptance area             | Existing or added coverage                                                                                                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenant and farm isolation   | Expense reads and summaries use separate organizations; restricted memberships cannot see unassigned-farm costs.                                                                                         |
| Permission boundaries       | STAFF reads only; expense and category writes are denied; inactive membership, user, and organization are rechecked.                                                                                     |
| Duplicate requests          | Same idempotency key replays the original expense; a new payload under a reused key conflicts.                                                                                                           |
| Exact money and corrections | Exact decimal persistence and payment status are derived from payment events; draft edit, posting, payment reversal, and void history stay append-only.                                                  |
| Source-link integrity       | Receipt links require valid same-tenant purchase movements; feed usage provenance has quantity only, is scoped to its receipt, and remains append-only.                                                  |
| No double counting          | The cost summary counts one posted expense once when it has multiple receipt links and payment events; payments do not alter cost, and voided/draft expenses are excluded. Shared costs remain separate. |

The API summary integration test also checks exact organization, farm, shared,
date, and category reconciliation, foreign-tenant exclusion, zero totals, and
the distinction between assigned-farm and organization-wide access.
