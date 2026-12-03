/**
 * Security contract verification suite for Codexia Firestore rules.
 * Mirrors the "Dirty Dozen" adversarial payloads defined in security_spec.md.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read',
    path: '/users/alice/pages/p1',
    operation: 'get',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    path: '/users/alice',
    operation: 'create',
    auth: { uid: 'alice', email_verified: false },
    payload: { ownerId: 'alice', workspaceName: 'Test', seeded: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-Tenant Read',
    path: '/users/alice/pages/p1',
    operation: 'get',
    auth: { uid: 'bob', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-Tenant List Scraping',
    path: '/users/alice/pages',
    operation: 'list',
    auth: { uid: 'bob', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Create',
    path: '/users/alice/pages/p1',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    payload: { id: 'p1', ownerId: 'bob', title: 'Spoofed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow Field Injection',
    path: '/users/alice/pages/p1',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    payload: { id: 'p1', ownerId: 'alice', title: 'Valid', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'ID Poisoning',
    path: '/users/alice/pages/invalid$id!with*chars',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    payload: { id: 'invalid$id!with*chars', ownerId: 'alice', title: 'Bad ID' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Client-Forged Timestamp',
    path: '/users/alice/pages/p1',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    payload: { id: 'p1', ownerId: 'alice', title: 'Backdated', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable Field Tampering',
    path: '/users/alice/pages/p1',
    operation: 'update',
    auth: { uid: 'alice', email_verified: true },
    payload: { ownerId: 'bob' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Value Poisoning on Update',
    path: '/users/alice/pages/p1',
    operation: 'update',
    auth: { uid: 'alice', email_verified: true },
    payload: { title: 'A'.repeat(250) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Array Flood Attack',
    path: '/users/alice/pages/p1',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    payload: { id: 'p1', ownerId: 'alice', linkedPageIds: Array.from({ length: 205 }, (_, i) => `p${i}`) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Revision Tampering',
    path: '/users/alice/pages/p1/revisions/r1',
    operation: 'update',
    auth: { uid: 'alice', email_verified: true },
    payload: { summary: 'Altered history' },
    expected: 'PERMISSION_DENIED',
  },
];
