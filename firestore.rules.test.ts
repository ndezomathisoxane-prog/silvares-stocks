/**
 * Verification harness for the "Dirty Dozen" adversarial payloads defined in security_spec.md.
 * Evaluates structural & identity invariants against the Firestore blueprint constraints.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  payload: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Shadow Write / Ghost Field on Workspace',
    collection: '/workspaces/ws_1',
    payload: {
      id: 'ws_1',
      ownerId: 'user_a',
      name: 'Boutique Test',
      tradeName: 'Test',
      sector: 'Alimentation',
      country: 'Cameroun',
      city: 'Douala',
      defaultCurrency: 'XAF',
      defaultVatRate: 19.25,
      allowNegativeStock: false,
      isVerified: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'ID Poisoning via invalid path variable',
    collection: '/workspaces/../../admins/ws_bad',
    payload: { id: '../../admins' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Privilege Escalation via UserPublicProfile role=admin',
    collection: '/users/user_a',
    payload: {
      uid: 'user_a',
      displayName: 'Attacker',
      role: 'admin',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Identity Spoofing on Workspace creation',
    collection: '/workspaces/ws_spoof',
    payload: {
      id: 'ws_spoof',
      ownerId: 'victim_uid',
      name: 'Spoofed Org',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Orphaned Subcollection Product without parent Workspace',
    collection: '/workspaces/missing_org/products/prod_1',
    payload: {
      id: 'prod_1',
      workspaceId: 'missing_org',
      ownerId: 'user_a',
      sku: 'SKU-1',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Cross-Tenant WorkspaceId mutation on Product update',
    collection: '/workspaces/ws_1/products/prod_1',
    payload: {
      workspaceId: 'ws_2',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Email Spoofing with email_verified = false',
    collection: '/admins/attacker_uid',
    payload: {
      uid: 'attacker_uid',
      email: 'ndezomathisoxane@gmail.com',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Timestamp Forgery (backdated createdAt)',
    collection: '/workspaces/ws_1/sales/sale_1',
    payload: {
      createdAt: '2020-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Terminal State Bypass on RETURNED Sale',
    collection: '/workspaces/ws_1/sales/sale_returned',
    payload: {
      status: 'COMPLETED',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Terminal State Bypass on VALIDE Expense amount',
    collection: '/workspaces/ws_1/expenses/exp_valid',
    payload: {
      amount: 99999999,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Cross-User PII Read on /users/victim/private/info',
    collection: '/users/victim/private/info',
    payload: {},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Resource Poisoning (oversized 10KB Expense description)',
    collection: '/workspaces/ws_1/expenses/exp_1',
    payload: {
      description: 'X'.repeat(10000),
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];
