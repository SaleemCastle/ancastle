import { FarmReportsController } from './farm-reports.controller.js';
import { REQUIRED_PERMISSIONS_KEY } from '../authorization/require-permissions.decorator.js';
import { Permission } from '../authorization/permissions.js';
import { OrganizationReportsController } from './organization-reports.controller.js';

const handler = (name: 'inventory' | 'flocks') =>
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
});
