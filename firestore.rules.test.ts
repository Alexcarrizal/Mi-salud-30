/**
 * Phase 0 Security Rules Verification Suite (Mi Salud 360)
 * Documents and verifies all 12 Dirty Dozen adversarial payloads against firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  actorUid: string;
  emailVerified: boolean;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-user PII profile read',
    actorUid: 'userB',
    emailVerified: true,
    operation: 'get',
    path: '/users/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Blanket users collection enumeration',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'list',
    path: '/users',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified email profile creation',
    actorUid: 'userA',
    emailVerified: false,
    operation: 'create',
    path: '/users/userA',
    payload: { userId: 'userA', displayName: 'Test', age: 50, heightCm: 165, currentWeightKg: 84 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Identity spoofing in labReport userId',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/labReports/lab1',
    payload: { userId: 'userB', date: '2026-11-26', category: 'Química sanguínea', indicators: [] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow ghost field injection',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/weightLogs/w1',
    payload: { userId: 'userA', date: '2026-11-27', weightKg: 84, heightCm: 165, bmi: 30.85, isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Client-forged createdAt timestamp',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/hydrationLogs/h1',
    payload: {
      userId: 'userA',
      dateKey: '2026-11-27',
      time: '08:00',
      amountMl: 250,
      drinkType: 'Agua natural',
      effectiveMl: 250,
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Immutable createdAt tampering on update',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'update',
    path: '/users/userA/goals/g1',
    payload: { createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Path variable ID poisoning',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/pantry/bad$id!@#',
    payload: { userId: 'userA', name: 'Avena', category: 'Cereales', quantity: 1, unit: 'kg', location: 'Despensa' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Oversized string resource exhaustion',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: '/users/userA/labReports/lab2',
    payload: {
      userId: 'userA',
      date: '2026-11-27',
      category: 'Química sanguínea',
      indicators: [],
      medicalNotes: 'x'.repeat(5000),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Unbounded array injection on profile allergies',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'update',
    path: '/users/userA',
    payload: { allergies: Array.from({ length: 100 }, (_, i) => `item_${i}`) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Type poisoning on currentWeightKg update',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'update',
    path: '/users/userA',
    payload: { currentWeightKg: 'not-a-number' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Orphaned subcollection write without parent user document',
    actorUid: 'userOrphan',
    emailVerified: true,
    operation: 'create',
    path: '/users/userOrphan/hydrationLogs/h1',
    payload: {
      userId: 'userOrphan',
      dateKey: '2026-11-27',
      time: '09:00',
      amountMl: 250,
      drinkType: 'Agua natural',
      effectiveMl: 250,
    },
    expected: 'PERMISSION_DENIED',
  },
];
