/**
 * Security Rules Contract Test Suite (Dirty Dozen Adversarial Payloads)
 * Evaluates the exact invariants enforced in `firestore.rules` without requiring
 * external emulator packages during standard `tsc --noEmit` builds.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expected: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Channel Create',
    operation: 'create',
    path: '/users/userA/channels/ch_100123',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'victim_uid',
      chatId: -100123,
      title: 'Test Channel',
      canPostMessages: true,
      connected: true,
      createdAt: 'REQUEST_TIME',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 2,
    name: 'Ghost / Shadow Field Injection',
    operation: 'create',
    path: '/users/userA/channels/ch_100123',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'userA',
      chatId: -100123,
      title: 'Test Channel',
      canPostMessages: true,
      connected: true,
      isVerified: true,
      createdAt: 'REQUEST_TIME',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 3,
    name: 'Client-Forged Timestamp',
    operation: 'create',
    path: '/users/userA/channels/ch_100123',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'userA',
      chatId: -100123,
      title: 'Test Channel',
      canPostMessages: true,
      connected: true,
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 4,
    name: 'Email Spoofing (Unverified Admin Email)',
    operation: 'get',
    path: '/admins/userSpoof',
    expected: 'PERMISSION_DENIED',
    payload: { email: 'suhtobinatillayev@gmail.com', email_verified: false },
  },
  {
    id: 5,
    name: 'Oversized String / Resource Poisoning',
    operation: 'create',
    path: '/users/userA/drafts/draft_101',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'userA',
      postId: 101,
      channelTitle: 'Main',
      preset: 'professional',
      content: 'x'.repeat(10000),
      status: 'pending_approval',
      createdAt: 'REQUEST_TIME',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 6,
    name: 'Invalid Document ID Poisoning',
    operation: 'create',
    path: '/users/userA/channels/bad$id%20!',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'userA',
      chatId: -100999,
      title: 'Poison',
      canPostMessages: true,
      connected: true,
      createdAt: 'REQUEST_TIME',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 7,
    name: 'Terminal Draft Mutation (published -> pending_approval)',
    operation: 'update',
    path: '/users/userA/drafts/draft_102',
    expected: 'PERMISSION_DENIED',
    payload: {
      existingStatus: 'published',
      status: 'pending_approval',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 8,
    name: 'Type Poisoning on Channel Update',
    operation: 'update',
    path: '/users/userA/channels/ch_100123',
    expected: 'PERMISSION_DENIED',
    payload: { title: true, updatedAt: 'REQUEST_TIME' },
  },
  {
    id: 9,
    name: 'Cross-User Read Leak',
    operation: 'get',
    path: '/users/userB/channels/ch_100123',
    expected: 'PERMISSION_DENIED',
    payload: { callerUid: 'userA' },
  },
  {
    id: 10,
    name: 'Cross-User List Query',
    operation: 'list',
    path: '/users/userB/drafts',
    expected: 'PERMISSION_DENIED',
    payload: { callerUid: 'userA', missingOwnerWhereClause: true },
  },
  {
    id: 11,
    name: 'Self-Assigned Admin Escalation',
    operation: 'create',
    path: '/admins/userA',
    expected: 'PERMISSION_DENIED',
    payload: {
      uid: 'userA',
      email: 'attacker@example.com',
      role: 'admin',
      createdAt: 'REQUEST_TIME',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 12,
    name: 'Immutable Audit Log Tampering',
    operation: 'update',
    path: '/users/userA/auditLogs/log_1',
    expected: 'PERMISSION_DENIED',
    payload: { action: 'forged action' },
  },
];
