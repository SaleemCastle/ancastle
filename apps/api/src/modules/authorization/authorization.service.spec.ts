import { MembershipRole } from '../../generated/prisma/client.js';
import { AuthorizationService } from './authorization.service.js';
import { Permission } from './permissions.js';

describe('AuthorizationService', () => {
  const service = new AuthorizationService();

  // OWNER is already covered by "every defined permission" below.
  it.each([
    [MembershipRole.ADMIN, [true, true, true, true]],
    [MembershipRole.MANAGER, [true, true, true, true]],
    [MembershipRole.STAFF, [true, false, true, true]],
  ] as const)(
    'enforces flock read/manage/mortality/feed capabilities for %s',
    (role, expected) => {
      expect(
        [
          Permission.FLOCK_READ,
          Permission.FLOCK_MANAGE,
          Permission.FLOCK_MORTALITY_POST,
          Permission.FLOCK_FEED_USAGE_POST,
        ].map((permission) => service.hasPermission(role, permission)),
      ).toEqual(expected);
    },
  );

  it('allows owners every defined permission', () => {
    for (const permission of Object.values(Permission)) {
      expect(service.hasPermission(MembershipRole.OWNER, permission)).toBe(
        true,
      );
    }
  });

  it('allows administrators to manage users', () => {
    expect(
      service.hasPermission(MembershipRole.ADMIN, Permission.USER_CREATE),
    ).toBe(true);

    expect(
      service.hasPermission(MembershipRole.ADMIN, Permission.MEMBERSHIP_MANAGE),
    ).toBe(true);
  });

  it('limits broad delivery execution to managers and lets staff execute assigned runs', () => {
    for (const role of [
      MembershipRole.OWNER,
      MembershipRole.ADMIN,
      MembershipRole.MANAGER,
    ]) {
      expect(service.hasPermission(role, Permission.DELIVERY_EXECUTE)).toBe(
        true,
      );
      expect(service.hasPermission(role, Permission.DELIVERY_EXECUTE_ANY)).toBe(
        true,
      );
    }
    expect(
      service.hasPermission(
        MembershipRole.STAFF,
        Permission.DELIVERY_DIRECTORY_READ,
      ),
    ).toBe(true);
    expect(
      service.hasPermission(MembershipRole.STAFF, Permission.DELIVERY_EXECUTE),
    ).toBe(true);
    expect(
      service.hasPermission(
        MembershipRole.STAFF,
        Permission.DELIVERY_EXECUTE_ANY,
      ),
    ).toBe(false);
    expect(
      service.hasPermission(
        MembershipRole.STAFF,
        Permission.DELIVERY_DIRECTORY_MANAGE,
      ),
    ).toBe(false);
  });

  it('does not allow managers to manage memberships', () => {
    expect(
      service.hasPermission(
        MembershipRole.MANAGER,
        Permission.MEMBERSHIP_MANAGE,
      ),
    ).toBe(false);
  });

  it('keeps payment permissions separate from invoice read by role', () => {
    expect(
      service.hasPermission(MembershipRole.OWNER, Permission.PAYMENT_REVERSE),
    ).toBe(true);
    expect(
      service.hasPermission(MembershipRole.ADMIN, Permission.PAYMENT_REVERSE),
    ).toBe(true);
    for (const permission of [
      Permission.PAYMENT_READ,
      Permission.PAYMENT_RECORD,
      Permission.PAYMENT_VERIFY,
      Permission.PAYMENT_ALLOCATE,
    ]) {
      expect(service.hasPermission(MembershipRole.MANAGER, permission)).toBe(
        true,
      );
    }
    expect(
      service.hasPermission(MembershipRole.MANAGER, Permission.PAYMENT_REVERSE),
    ).toBe(false);
    expect(
      service.hasPermission(MembershipRole.STAFF, Permission.PAYMENT_READ),
    ).toBe(true);
    expect(
      service.hasPermission(MembershipRole.STAFF, Permission.PAYMENT_RECORD),
    ).toBe(true);
    for (const permission of [
      Permission.PAYMENT_VERIFY,
      Permission.PAYMENT_ALLOCATE,
      Permission.PAYMENT_REVERSE,
    ]) {
      expect(service.hasPermission(MembershipRole.STAFF, permission)).toBe(
        false,
      );
    }
    expect(
      service.hasPermission(MembershipRole.STAFF, Permission.INVOICE_READ),
    ).toBe(true);
    expect(
      service.hasPermission(MembershipRole.STAFF, Permission.PAYMENT_VERIFY),
    ).toBe(false);
  });

  it('limits receivables and statement visibility to OWNER, ADMIN and MANAGER', () => {
    for (const role of [
      MembershipRole.OWNER,
      MembershipRole.ADMIN,
      MembershipRole.MANAGER,
    ]) {
      expect(service.hasPermission(role, Permission.RECEIVABLE_READ)).toBe(
        true,
      );
      expect(service.hasPermission(role, Permission.STATEMENT_READ)).toBe(true);
    }
    expect(
      service.hasPermission(MembershipRole.STAFF, Permission.INVOICE_READ),
    ).toBe(true);
    expect(
      service.hasPermission(MembershipRole.STAFF, Permission.PAYMENT_READ),
    ).toBe(true);
    expect(
      service.hasPermission(MembershipRole.STAFF, Permission.RECEIVABLE_READ),
    ).toBe(false);
    expect(
      service.hasPermission(MembershipRole.STAFF, Permission.STATEMENT_READ),
    ).toBe(false);
  });

  it('limits staff to basic organization and farm access', () => {
    expect(
      service.hasPermission(MembershipRole.STAFF, Permission.ORGANIZATION_READ),
    ).toBe(true);

    expect(
      service.hasPermission(MembershipRole.STAFF, Permission.FARM_READ),
    ).toBe(true);

    expect(
      service.hasPermission(MembershipRole.STAFF, Permission.USER_CREATE),
    ).toBe(false);
  });

  it('requires every requested permission', () => {
    expect(
      service.hasAllPermissions(MembershipRole.ADMIN, [
        Permission.USER_READ,
        Permission.USER_CREATE,
      ]),
    ).toBe(true);

    expect(
      service.hasAllPermissions(MembershipRole.MANAGER, [
        Permission.USER_READ,
        Permission.USER_CREATE,
      ]),
    ).toBe(false);
  });
  it.each([
    [MembershipRole.ADMIN, true],
    [MembershipRole.MANAGER, false],
    [MembershipRole.STAFF, false],
  ] as const)(
    'organization-wide farm access for %s is %s',
    (role, expected) => {
      expect(service.hasPermission(role, Permission.FARM_ACCESS_ALL)).toBe(
        expected,
      );
    },
  );

  it.each([
    [
      MembershipRole.ADMIN,
      [
        Permission.CUSTOMER_READ,
        Permission.CUSTOMER_CREATE,
        Permission.CUSTOMER_UPDATE,
        Permission.CUSTOMER_DEACTIVATE,
        Permission.SUPPLIER_READ,
        Permission.SUPPLIER_CREATE,
        Permission.SUPPLIER_UPDATE,
        Permission.SUPPLIER_DEACTIVATE,
        Permission.EXPENSE_CATEGORY_READ,
        Permission.EXPENSE_CATEGORY_MANAGE,
        Permission.EXPENSE_READ,
        Permission.EXPENSE_MANAGE,
      ],
      [],
    ],
    [
      MembershipRole.MANAGER,
      [
        Permission.CUSTOMER_READ,
        Permission.CUSTOMER_CREATE,
        Permission.CUSTOMER_UPDATE,
        Permission.SUPPLIER_READ,
        Permission.SUPPLIER_CREATE,
        Permission.SUPPLIER_UPDATE,
        Permission.EXPENSE_CATEGORY_READ,
        Permission.EXPENSE_CATEGORY_MANAGE,
        Permission.EXPENSE_READ,
        Permission.EXPENSE_MANAGE,
      ],
      [Permission.CUSTOMER_DEACTIVATE, Permission.SUPPLIER_DEACTIVATE],
    ],
    [
      MembershipRole.STAFF,
      [
        Permission.CUSTOMER_READ,
        Permission.SUPPLIER_READ,
        Permission.EXPENSE_CATEGORY_READ,
        Permission.EXPENSE_READ,
      ],
      [
        Permission.CUSTOMER_CREATE,
        Permission.CUSTOMER_UPDATE,
        Permission.CUSTOMER_DEACTIVATE,
        Permission.SUPPLIER_CREATE,
        Permission.SUPPLIER_UPDATE,
        Permission.SUPPLIER_DEACTIVATE,
        Permission.EXPENSE_CATEGORY_MANAGE,
        Permission.EXPENSE_MANAGE,
      ],
    ],
  ] as const)(
    'enforces customer and supplier permission matrix for %s',
    (role, allowed, denied) => {
      for (const permission of allowed) {
        expect(service.hasPermission(role, permission)).toBe(true);
      }

      for (const permission of denied) {
        expect(service.hasPermission(role, permission)).toBe(false);
      }
    },
  );

  it.each([
    [
      MembershipRole.ADMIN,
      [
        Permission.INVENTORY_READ,
        Permission.INVENTORY_ITEM_MANAGE,
        Permission.INVENTORY_MOVEMENT_POST,
        Permission.INVENTORY_LIFECYCLE_MANAGE,
      ],
      [],
    ],
    [
      MembershipRole.MANAGER,
      [
        Permission.INVENTORY_READ,
        Permission.INVENTORY_ITEM_MANAGE,
        Permission.INVENTORY_MOVEMENT_POST,
        Permission.INVENTORY_LIFECYCLE_MANAGE,
      ],
      [],
    ],
    [
      MembershipRole.STAFF,
      [Permission.INVENTORY_READ, Permission.INVENTORY_MOVEMENT_POST],
      [Permission.INVENTORY_ITEM_MANAGE, Permission.INVENTORY_LIFECYCLE_MANAGE],
    ],
  ] as const)(
    'enforces inventory permission matrix for %s',
    (role, allowed, denied) => {
      for (const permission of allowed) {
        expect(service.hasPermission(role, permission)).toBe(true);
      }

      for (const permission of denied) {
        expect(service.hasPermission(role, permission)).toBe(false);
      }
    },
  );
});
