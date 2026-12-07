'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ApplicationFarm, Expense, ExpenseCategory, Supplier } from '@ancastle/types';
import { Button } from '@/components/ui/button';
import type { ManagementActionState } from '@/lib/management/action-state';
import {
    createExpenseAction,
    postExpenseAction,
    recordExpensePaymentAction,
    reverseExpensePaymentAction,
    updateDraftExpenseAction,
    voidExpenseAction,
} from '@/app/app/expenses/actions';
import {
    archiveExpenseCategoryAction,
    createExpenseCategoryAction,
    updateExpenseCategoryAction,
} from '@/app/app/expense-categories/actions';

const fieldClass = 'h-11 w-full rounded-lg border border-input bg-background px-3 text-sm';
const areaClass = 'min-h-24 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm';
type Action = (state: ManagementActionState, form: FormData) => Promise<ManagementActionState>;

function Feedback({ state }: { state: ManagementActionState }) {
    return (
        <div aria-live="polite" className="space-y-1">
            {state.error && (
                <p role="alert" className="text-sm text-destructive">
                    {state.error}
                </p>
            )}
            {state.success && (
                <p role="status" className="text-sm text-emerald-700">
                    {state.success}
                </p>
            )}
            {Object.entries(state.fields ?? {}).map(([field, messages]) => (
                <p key={field} className="text-sm text-destructive">
                    {field}: {messages.join(' ')}
                </p>
            ))}
        </div>
    );
}

function useCommand(action: Action) {
    const [state, submit, pending] = useActionState<ManagementActionState, FormData>(action, {});
    const key = useRef<HTMLInputElement>(null);
    const ensureKey = () => {
        if (key.current && !key.current.value) key.current.value = crypto.randomUUID();
    };
    useEffect(() => {
        if (state.success && key.current) key.current.value = crypto.randomUUID();
    }, [state.success]);
    const hiddenKey = <input ref={key} type="hidden" name="idempotencyKey" />;
    return { state, submit, pending, hiddenKey, ensureKey };
}

function organizationField(organization: string) {
    return <input type="hidden" name="organization" value={organization} />;
}

export function ExpenseForm({
    organization,
    categories,
    farms,
    suppliers = [],
    expense,
}: {
    organization: string;
    categories: ExpenseCategory[];
    farms: ApplicationFarm[];
    suppliers?: Supplier[];
    expense?: Expense;
}) {
    const action = expense ? updateDraftExpenseAction : createExpenseAction;
    const { state, submit, pending, hiddenKey, ensureKey } = useCommand(action);
    const initialScope = expense?.attribution.scope ?? 'FARM';
    const [scope, setScope] = useState(initialScope);
    const initialFarmId = expense?.attribution.scope === 'FARM' ? expense.attribution.farmId : '';
    const idPrefix = expense ? 'edit-expense' : 'create-expense';
    const activeCategories = categories.filter(
        (category) => category.isActive || category.id === expense?.categoryId,
    );
    return (
        <form
            action={submit}
            onSubmit={ensureKey}
            className="max-w-3xl space-y-5 rounded-2xl border bg-card p-5 sm:p-7"
        >
            {organizationField(organization)}
            {hiddenKey}
            {expense && <input type="hidden" name="expenseId" value={expense.id} />}
            <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-2 text-sm font-medium">
                    Category
                    <select
                        name="categoryId"
                        required
                        defaultValue={expense?.categoryId ?? ''}
                        className={fieldClass}
                    >
                        <option value="" disabled>
                            Select category
                        </option>
                        {activeCategories.map((category) => (
                            <option key={category.id} value={category.id}>
                                {category.name}
                                {!category.isActive ? ' (archived)' : ''}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="space-y-2 text-sm font-medium">
                    Date incurred
                    <input
                        name="occurredOn"
                        type="date"
                        required
                        defaultValue={expense?.occurredOn.slice(0, 10)}
                        className={fieldClass}
                    />
                </label>
            </div>
            <label className="block space-y-2 text-sm font-medium">
                Description
                <textarea
                    name="description"
                    required
                    maxLength={2000}
                    defaultValue={expense?.description ?? ''}
                    className={areaClass}
                />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-2 text-sm font-medium">
                    Amount (JMD)
                    <input
                        name="amount"
                        inputMode="decimal"
                        autoComplete="off"
                        required
                        maxLength={35}
                        placeholder="0.00"
                        defaultValue={expense?.amount ?? ''}
                        className={fieldClass}
                        aria-describedby={`${idPrefix}-amount-help`}
                    />
                    <span
                        id={`${idPrefix}-amount-help`}
                        className="block text-xs font-normal text-muted-foreground"
                    >
                        Enter an exact amount with two decimal places. Do not enter a currency
                        symbol.
                    </span>
                </label>
                <label className="space-y-2 text-sm font-medium">
                    Supplier reference{' '}
                    <span className="font-normal text-muted-foreground">(optional)</span>
                    <input
                        name="reference"
                        maxLength={200}
                        defaultValue={expense?.reference ?? ''}
                        className={fieldClass}
                    />
                </label>
            </div>
            {suppliers.length > 0 && (
                <label className="block space-y-2 text-sm font-medium">
                    Supplier <span className="font-normal text-muted-foreground">(optional)</span>
                    <select
                        name="supplierId"
                        defaultValue={expense?.supplierId ?? ''}
                        className={fieldClass}
                    >
                        <option value="">No supplier selected</option>
                        {suppliers
                            .filter(
                                (supplier) =>
                                    supplier.isActive || supplier.id === expense?.supplierId,
                            )
                            .map((supplier) => (
                                <option key={supplier.id} value={supplier.id}>
                                    {supplier.name}
                                    {!supplier.isActive ? ' (inactive)' : ''}
                                </option>
                            ))}
                    </select>
                </label>
            )}
            {expense?.supplierId && suppliers.length === 0 && (
                <input type="hidden" name="supplierId" value={expense.supplierId} />
            )}
            <div className="space-y-3 rounded-xl border p-4">
                <label className="block space-y-2 text-sm font-medium">
                    Cost attribution
                    <select
                        name="scope"
                        value={scope}
                        onChange={(event) => setScope(event.target.value as typeof scope)}
                        className={fieldClass}
                    >
                        <option value="FARM">Farm expense</option>
                        <option value="SHARED_UNALLOCATED">Shared, unallocated</option>
                    </select>
                </label>
                {scope === 'FARM' ? (
                    <label className="block space-y-2 text-sm font-medium">
                        Farm
                        <select
                            name="farmId"
                            required
                            defaultValue={initialFarmId}
                            className={fieldClass}
                        >
                            <option value="" disabled>
                                Select farm
                            </option>
                            {farms.map((farm) => (
                                <option key={farm.id} value={farm.id}>
                                    {farm.name} ({farm.code})
                                </option>
                            ))}
                        </select>
                    </label>
                ) : (
                    <p className="text-sm text-muted-foreground">
                        This cost stays unallocated and is not included in a farm total.
                    </p>
                )}
            </div>
            <Feedback state={state} />
            {state.resourceId && !expense && (
                <a
                    href={`/app/expenses/${encodeURIComponent(state.resourceId)}`}
                    className="text-sm font-medium text-primary underline underline-offset-4"
                >
                    Open expense
                </a>
            )}
            <Button type="submit" disabled={pending}>
                {pending ? 'Saving…' : expense ? 'Save draft' : 'Create draft'}
            </Button>
        </form>
    );
}

export function ExpenseCommandForm({
    organization,
    expenseId,
    action,
    label,
    children,
    destructive = false,
}: {
    organization: string;
    expenseId: string;
    action: Action;
    label: string;
    children?: React.ReactNode;
    destructive?: boolean;
}) {
    const { state, submit, pending, hiddenKey, ensureKey } = useCommand(action);
    const router = useRouter();
    useEffect(() => {
        if (state.refresh) router.refresh();
    }, [state.refresh, state.success, router]);
    return (
        <form action={submit} onSubmit={ensureKey} className="space-y-3 rounded-xl border p-4">
            {organizationField(organization)}
            {hiddenKey}
            <input type="hidden" name="expenseId" value={expenseId} />
            {children}
            <Feedback state={state} />
            <Button
                type="submit"
                disabled={pending}
                variant={destructive ? 'destructive' : 'default'}
            >
                {pending ? 'Saving…' : label}
            </Button>
        </form>
    );
}

export function ExpenseLifecycleActions({
    organization,
    expense,
}: {
    organization: string;
    expense: Expense;
}) {
    if (expense.status === 'DRAFT')
        return (
            <ExpenseCommandForm
                organization={organization}
                expenseId={expense.id}
                action={postExpenseAction}
                label="Post expense"
            >
                <p className="text-sm text-muted-foreground">
                    Posting records this cost at its current JMD amount and attribution.
                </p>
                <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" required className="mt-1" />I checked the date, category,
                    amount and attribution.
                </label>
            </ExpenseCommandForm>
        );
    if (expense.status !== 'POSTED') return null;
    return (
        <ExpenseCommandForm
            organization={organization}
            expenseId={expense.id}
            action={voidExpenseAction}
            label="Void expense"
            destructive
        >
            <p className="text-sm text-muted-foreground">
                Voiding is an append-only correction. Active payments must be reversed first.
            </p>
            <label className="block space-y-2 text-sm font-medium">
                Reason for voiding
                <textarea name="reason" required maxLength={500} className={areaClass} />
            </label>
            <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" required className="mt-1" />I understand this permanently
                voids the posted expense.
            </label>
        </ExpenseCommandForm>
    );
}

export function ExpensePaymentForm({
    organization,
    expense,
}: {
    organization: string;
    expense: Expense;
}) {
    if (expense.status !== 'POSTED' || expense.paymentStatus === 'PAID') return null;
    return (
        <ExpenseCommandForm
            organization={organization}
            expenseId={expense.id}
            action={recordExpensePaymentAction}
            label="Record payment"
        >
            <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-2 text-sm font-medium">
                    Amount (JMD)
                    <input
                        name="amount"
                        inputMode="decimal"
                        maxLength={35}
                        required
                        placeholder="0.00"
                        className={fieldClass}
                    />
                </label>
                <label className="space-y-2 text-sm font-medium">
                    Payment date
                    <input name="paymentDate" type="date" required className={fieldClass} />
                </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-2 text-sm font-medium">
                    Method
                    <input
                        name="method"
                        required
                        maxLength={80}
                        placeholder="Cash, bank transfer…"
                        className={fieldClass}
                    />
                </label>
                <label className="space-y-2 text-sm font-medium">
                    Evidence reference{' '}
                    <span className="font-normal text-muted-foreground">(optional)</span>
                    <input name="evidenceReference" maxLength={200} className={fieldClass} />
                </label>
            </div>
            <p className="text-xs text-muted-foreground">
                Payment amounts use exact JMD cents and cannot exceed the unpaid balance.
            </p>
        </ExpenseCommandForm>
    );
}

export function ReverseExpensePaymentForm({
    organization,
    expenseId,
    eventId,
}: {
    organization: string;
    expenseId: string;
    eventId: string;
}) {
    const { state, submit, pending, hiddenKey, ensureKey } = useCommand(
        reverseExpensePaymentAction,
    );
    const router = useRouter();
    useEffect(() => {
        if (state.refresh) router.refresh();
    }, [state.refresh, state.success, router]);
    return (
        <form action={submit} onSubmit={ensureKey} className="mt-2 space-y-2">
            {organizationField(organization)}
            {hiddenKey}
            <input type="hidden" name="expenseId" value={expenseId} />
            <input type="hidden" name="eventId" value={eventId} />
            <label className="block space-y-1 text-xs font-medium">
                Correction reason
                <textarea name="reason" required maxLength={500} rows={2} className={areaClass} />
            </label>
            <Feedback state={state} />
            <Button type="submit" variant="outline" size="sm" disabled={pending}>
                {pending ? 'Saving…' : 'Reverse payment'}
            </Button>
        </form>
    );
}

export function ExpenseCategoryCreateForm({ organization }: { organization: string }) {
    const { state, submit, pending, hiddenKey, ensureKey } = useCommand(
        createExpenseCategoryAction,
    );
    const router = useRouter();
    useEffect(() => {
        if (state.refresh) router.refresh();
    }, [state.refresh, state.success, router]);
    return (
        <form
            action={submit}
            onSubmit={ensureKey}
            className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-end"
        >
            {organizationField(organization)}
            {hiddenKey}
            <label className="flex-1 space-y-2 text-sm font-medium">
                Category name
                <input name="name" required maxLength={120} className={fieldClass} />
            </label>
            <Button type="submit" disabled={pending}>
                {pending ? 'Saving…' : 'Add category'}
            </Button>
            <Feedback state={state} />
        </form>
    );
}

export function ExpenseCategoryRow({
    organization,
    category,
}: {
    organization: string;
    category: ExpenseCategory;
}) {
    const { state, submit, pending, hiddenKey, ensureKey } = useCommand(
        updateExpenseCategoryAction,
    );
    const [archiveState, archive, archiving] = useActionState<ManagementActionState, FormData>(
        archiveExpenseCategoryAction,
        {},
    );
    const router = useRouter();
    useEffect(() => {
        if (state.refresh || archiveState.refresh) router.refresh();
    }, [state.refresh, state.success, archiveState.refresh, archiveState.success, router]);
    const archiveKey = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (archiveState.success && archiveKey.current)
            archiveKey.current.value = crypto.randomUUID();
    }, [archiveState.success]);
    const ensureArchiveKey = () => {
        if (archiveKey.current && !archiveKey.current.value)
            archiveKey.current.value = crypto.randomUUID();
    };
    return (
        <tr className="border-t align-top">
            <td className="p-3">
                <form
                    action={submit}
                    onSubmit={ensureKey}
                    className="flex min-w-64 flex-wrap gap-2 sm:flex-nowrap"
                >
                    {organizationField(organization)}
                    {hiddenKey}
                    <input type="hidden" name="categoryId" value={category.id} />
                    <input
                        name="name"
                        required
                        maxLength={120}
                        defaultValue={category.name}
                        className={`${fieldClass} h-10`}
                        aria-label={`Name for ${category.name}`}
                    />
                    <Button
                        type="submit"
                        variant="outline"
                        size="sm"
                        disabled={pending || category.isDefault}
                    >
                        Save
                    </Button>
                </form>
                <Feedback state={state} />
            </td>
            <td className="p-3">{category.isDefault ? 'Default' : 'Custom'}</td>
            <td className="p-3">{category.isActive ? 'Active' : 'Archived'}</td>
            <td className="p-3">
                {category.isActive && !category.isDefault && (
                    <form action={archive} onSubmit={ensureArchiveKey} className="space-y-2">
                        {organizationField(organization)}
                        <input ref={archiveKey} type="hidden" name="idempotencyKey" />
                        <input type="hidden" name="categoryId" value={category.id} />
                        <Button type="submit" variant="outline" size="sm" disabled={archiving}>
                            Archive
                        </Button>
                        <Feedback state={archiveState} />
                    </form>
                )}
            </td>
        </tr>
    );
}
