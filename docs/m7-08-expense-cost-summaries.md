# M7-08 Expense cost summaries

`GET /organizations/:organizationId/expenses/summary` provides exact JMD cost
inputs for the selected date, category, and farm filters. It returns posted
cost totals, farm-attributed and shared-unallocated totals, and breakdowns by
incurred date, category, and farm.

The summary recognizes a cost from the expense record when it is posted.
Draft and voided expenses are excluded. Payment events do not change the cost
total; they represent settlement. Inventory receipt links and feed usage are
provenance only and do not add another cost. Shared costs stay separate and
are not allocated to farms.

The API derives organization scope from verified membership context and uses
the same farm visibility rules as expense reads. Restricted memberships see
only their assigned farms plus shared costs; organization-wide roles can see
all farm costs. Every aggregate is calculated by PostgreSQL from exact decimal
amounts and returned as a two-decimal string. No revenue, cash-flow, or profit
measure is calculated.
