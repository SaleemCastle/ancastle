import { FarmReportsController } from './farm-reports.controller.js';
import { REQUIRED_PERMISSIONS_KEY } from '../authorization/require-permissions.decorator.js';
import { Permission } from '../authorization/permissions.js';
import { OrganizationReportsController } from './organization-reports.controller.js';

const handler = (
  name:
    | 'inventory'
    | 'inventoryCsv'
    | 'flocks'
    | 'flocksCsv'
    | 'delivery'
    | 'deliveryCsv',
) =>
  Object.getOwnPropertyDescriptor(FarmReportsController.prototype, name)!.value;

describe('FarmReportsController authorization metadata', () => {
  it('keeps inventory reports behind inventory read permission', () => {
    expect(
      Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler('inventory')),
    ).toEqual([Permission.INVENTORY_READ]);
  });

  it('keeps flock reports behind flock read permission', () => {
    expect(
      Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler('flocks')),
    ).toEqual([Permission.FLOCK_READ]);
  });

  it('requires both delivery and expense read permissions for delivery performance reports', () => {
    expect(
      Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler('delivery')),
    ).toEqual([Permission.DELIVERY_DIRECTORY_READ, Permission.EXPENSE_READ]);
  });

  it('keeps each CSV export behind its source report permission', () => {
    expect(
      Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler('inventoryCsv')),
    ).toEqual([Permission.INVENTORY_READ]);
    expect(
      Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler('flocksCsv')),
    ).toEqual([Permission.FLOCK_READ]);
    expect(
      Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler('deliveryCsv')),
    ).toEqual([Permission.DELIVERY_DIRECTORY_READ, Permission.EXPENSE_READ]);
  });
});

describe('OrganizationReportsController authorization metadata', () => {
  it('requires both order and fulfilment read permissions for combined sales metrics', () => {
    const sales = Object.getOwnPropertyDescriptor(
      OrganizationReportsController.prototype,
      'sales',
    )!.value;
    expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, sales)).toEqual([
      Permission.ORDER_READ,
      Permission.FULFILMENT_READ,
    ]);
  });

  it('requires invoice, payment, and receivables read permissions for the finance report', () => {
    const finance = Object.getOwnPropertyDescriptor(
      OrganizationReportsController.prototype,
      'finance',
    )!.value;
    expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, finance)).toEqual([
      Permission.INVOICE_READ,
      Permission.PAYMENT_READ,
      Permission.RECEIVABLE_READ,
    ]);
  });

  it('requires expense read and all-farm access for organization expense data', () => {
    const expenses = Object.getOwnPropertyDescriptor(
      OrganizationReportsController.prototype,
      'expenses',
    )!.value;
    expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, expenses)).toEqual([
      Permission.EXPENSE_READ,
      Permission.FARM_ACCESS_ALL,
    ]);
  });

  it('keeps organization CSV exports behind their source report permissions', () => {
    const permissionFor = (name: 'salesCsv' | 'financeCsv' | 'expensesCsv') =>
      Reflect.getMetadata(
        REQUIRED_PERMISSIONS_KEY,
        Object.getOwnPropertyDescriptor(
          OrganizationReportsController.prototype,
          name,
        )!.value,
      );
    expect(permissionFor('salesCsv')).toEqual([
      Permission.ORDER_READ,
      Permission.FULFILMENT_READ,
    ]);
    expect(permissionFor('financeCsv')).toEqual([
      Permission.INVOICE_READ,
      Permission.PAYMENT_READ,
      Permission.RECEIVABLE_READ,
    ]);
    expect(permissionFor('expensesCsv')).toEqual([
      Permission.EXPENSE_READ,
      Permission.FARM_ACCESS_ALL,
    ]);
  });
});
