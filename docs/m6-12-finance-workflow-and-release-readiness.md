# M6-12 Finance workflow and release readiness

## Development workflow evidence

The focused browser scenario `apps/web/e2e/finance-workflow.browser.ts` uses
the real Next.js UI and NestJS API against a randomly named disposable
PostgreSQL database. In one journey it creates and posts a fulfilment, issues
an invoice, records manual cash evidence, verifies the payment, allocates the
payment, and reads the customer's historical statement. It checks the exact
JMD 40.00 invoice/payment amounts, zero derived invoice balance, both ledger
entry types, and zero statement closing balance. CI invokes it with the
invoice and fulfilment flags enabled only inside the disposable test runner.

Run locally from the repository root after configuring the same disposable
PostgreSQL and Redis services used by the browser runner:

```powershell
$env:ANCASTLE_E2E_SALES_FULFILMENT = '1'
$env:ANCASTLE_E2E_INVOICE_ISSUANCE = '1'
pnpm --filter @ancastle/web test:e2e:finance-workflow
```

The browser flags are consumed by `apps/web/e2e/run-poultry.mjs`, which creates
the temporary database and passes them only to its test API process. They do
not change production configuration.

## Permission matrix

These are organization membership permissions; the user's role is resolved
within the requested organization. Invoice read access is independent from
payment access.

| Role    | Invoice read | Payment read | Record payment | Verify                        | Allocate | Reverse | Receivables / statements |
| ------- | ------------ | ------------ | -------------- | ----------------------------- | -------- | ------- | ------------------------ |
| OWNER   | Yes          | Yes          | Yes            | Yes, including own payment    | Yes      | Yes     | Yes                      |
| ADMIN   | Yes          | Yes          | Yes            | Yes, including own payment    | Yes      | Yes     | Yes                      |
| MANAGER | Yes          | Yes          | Yes            | Another member's payment only | Yes      | No      | Yes                      |
| STAFF   | Yes          | Yes          | Yes            | No                            | No       | No      | No                       |

The role mapping lives in `apps/api/src/modules/authorization/role-permissions.ts`.
Service checks and the existing authorization/integration/browser suites cover
denials, self-verification policy, inactive membership, and tenant isolation.

## Reconciliation and operating boundaries

- Invoice is a snapshot of a posted fulfilment. Payment evidence, lifecycle
  events, allocations, and allocation reversals are separate immutable rows.
- Receivable balances and customer statements derive from invoice and payment
  ledger entries; no balance counter is maintained.
- Values are JMD decimal strings with database precision and integer-cent
  conservation checks. The browser journey checks JMD 40.00 end to end.
- Supported recording is manual cash receipt or bank transfer evidence. A
  payment remains pending until separately verified; only verified funds can
  be allocated. The provider fixture is test-only. No live gateway, callback,
  settlement import, or provider credential is configured by this ticket.
- Invoice issuance and sales fulfilment are default-off deployment controls.
  CI opts in only for a disposable database. Production invoice issuance and
  sales depletion remain OFF.
- The M6-11 audit migration adds forward-only integrity checks. It does not
  rewrite historical invoices/payments or automatically repair discrepancies.

## Release evidence and checklist

Development acceptance is not staging or production readiness. The repository
does not contain evidence that a production backup has been restored, that a
staging deployment has exercised this workflow, or that an operator has
reconciled real provider/bank evidence. These are release gates and remain
unverified here.

Before staging or production financial activation, the release owner should
record evidence for each item below:

- [ ] Review the M6-11 audit and migration against a production-like copy;
      report historical discrepancies for human review without automatic repair.
- [ ] Confirm the deployment's PostgreSQL backup schedule, retention, encryption,
      access controls, and point-in-time recovery settings.
- [ ] Restore a recent backup to an isolated environment; record restore time,
      migration state, and finance ledger reconciliation results.
- [ ] Deploy with invoice issuance and sales fulfilment disabled; verify health,
      authorization, monitoring, and rollback procedure.
- [ ] Exercise invoice, manual cash and bank evidence, verification, allocation,
      reversal, and statement workflows in staging with approved synthetic data.
- [ ] Reconcile invoice totals, payment lifecycle, active allocations, reversals,
      and customer statement balances from source ledgers; obtain finance sign-off.
- [ ] If a payment provider is proposed, separately approve provider selection,
      credentials, callback authentication, idempotency, settlement matching,
      exception handling, and operating ownership. This application currently has
      no live provider integration.
- [ ] Obtain explicit activation approval, enable only the required deployment
      flags, verify them after deployment, and retain the change and rollback record.

No staging/production activation, backup restore, provider integration, or
historical repair was performed as part of development validation.

## M6-11 follow-up evidence reconciliation

The M6-11 branch is an ancestor of the merged baseline and its changes are
present in `main`; no uncommitted branch-only fix was carried forward. The
current web manifest pins `next` and `eslint-config-next` to 16.4.5, and Geist
fonts are served from repository assets, so the advisory/font blockers recorded
at the original audit point are addressed in the merged source. Hosted CI must
pass on the exact PR commit before this follow-up is complete; historical audit
failures remain documented as historical results, not current checks. Local
runs should report their actual outcome and timing rather than infer reliability
from CI.
