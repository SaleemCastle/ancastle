# M7-10 Expense workflow validation

The dedicated Playwright scenario runs the production Next.js UI, auth proxy,
and NestJS API against a randomly named disposable PostgreSQL database. It
creates an organization and assigned farm, creates a custom expense category
through the UI, records and posts one farm expense and one shared unallocated
expense, then reconciles both through the API and summary UI.

The fixtures use exact JMD amounts: JMD 125.25 assigned to the farm and JMD
9.50 left shared and unallocated. The expected posted total is JMD 134.75. The
test also inspects persisted expense ownership, lifecycle, attribution, and
exact decimal amounts. It does not issue invoices, create sales, or deplete
inventory.

Run the scenario after the normal API/web build with:

```sh
pnpm --filter @ancastle/web test:e2e:expenses
```

The runner requires PostgreSQL credentials with permission to create and drop
disposable databases, a reachable Redis service, and Playwright Chromium. The
CI job provisions PostgreSQL and Redis, installs Chromium, builds the apps, and
runs this scenario after the standard unit and integration suites.
