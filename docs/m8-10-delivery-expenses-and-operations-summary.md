# M8-10 Delivery expenses and operations summary

Delivery run costs reuse the existing M7 expense record. A posted `FARM`
expense may be attributed in full to exactly one delivery run from the same
organization and farm. A shared-unallocated expense, draft expense, or voided
expense cannot be linked. The association is append-only and stores no copied
amount; reports read the exact JMD `DECIMAL(34,2)` value from the expense.

The link creates no expense, payment, inventory movement, invoice, customer
delivery fee, or financial ledger posting. Voiding an already linked expense
keeps the historical association but excludes that expense from posted run
cost totals. Shared costs remain unallocated and do not appear in run totals.

`POST /organizations/{organizationId}/farms/{farmId}/delivery-runs/{runId}/expenses`
accepts an existing `expenseId` and safely retries when it is already linked to
the same run. Linking it to a different run conflicts. Listing at the same path
requires both delivery read and expense read permissions; linking requires both
delivery manage and expense manage permissions. All path selectors are checked
against the caller's verified farm context.

The delivery summary groups run statuses and their currently posted attributed
costs by scheduled date. Its farm total is limited to the selected authorized
farm and date range. Customer delivery fees remain separate because M8 has no
fee model or automatic invoice behavior.
