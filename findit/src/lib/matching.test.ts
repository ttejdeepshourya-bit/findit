import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWeightedMatchScore,
  cosineSimilarity,
  normalizeWeights,
} from './matching';
import {
  canTransitionClaimStatus,
  evaluateClaimRouting,
  sanitizeFoundItemForViewer,
  sanitizeLostItemForViewer,
  validateReportInput,
} from './workflow';
import { DEFAULT_MATCHING_WEIGHTS, type FoundItem, type LostItem } from '../types/domain';

const sampleLostEarbuds: LostItem = {
  id: 'lost-1',
  userId: 'user-1',
  title: 'White Wireless Bluetooth Earbuds',
  category: 'Electronics',
  description: 'Matte white Bluetooth earbuds in compact charging case with small scratch near USB-C port.',
  brand: 'AudioCore',
  color: 'White',
  distinguishingFeatures: 'Tiny initials sticker inside lid',
  privateClues: 'Engraved serial ends in 482A and faint blue ink dot inside lid',
  lastSeenLocation: 'Main Science Library 2nd Floor',
  lastSeenAt: '2026-12-08T14:00:00.000Z',
  imageUrl: '/src/assets/images/demo_earbuds_1796884732459.jpg',
  status: 'open',
  aiExtractedTags: ['white', 'earbuds', 'wireless', 'charging case', 'audiocore'],
  embedding: [0.8, 0.4, 0.2, 0.1],
  isDemo: true,
  createdAt: '2026-12-08T15:00:00.000Z',
};

const sampleFoundEarbuds: FoundItem = {
  id: 'found-1',
  userId: 'user-2',
  title: 'White Bluetooth Earbuds in Case',
  category: 'Electronics',
  description: 'Found white wireless earbuds inside charging case on a study table near Science Library.',
  brand: 'AudioCore',
  color: 'Matte White',
  distinguishingFeatures: 'USB-C charging case with slight scuff and faint dot inside lid',
  privateNotes: 'Serial ends in 482A, blue ink dot inside charging lid',
  foundLocation: 'Science Library Reading Room',
  foundAt: '2026-12-08T16:30:00.000Z',
  storedSafely: true,
  storageLocationHint: 'Campus Safety Desk Drawer B',
  imageUrls: ['/src/assets/images/demo_earbuds_1796884732459.jpg'],
  status: 'open',
  aiExtractedTags: ['white', 'earbuds', 'charging case', 'audiocore', 'bluetooth'],
  embedding: [0.79, 0.42, 0.19, 0.12],
  isDemo: true,
  createdAt: '2026-12-08T17:00:00.000Z',
};

const unrelatedFoundWallet: FoundItem = {
  id: 'found-2',
  userId: 'user-3',
  title: 'Black Leather Bifold Wallet',
  category: 'Wallets',
  description: 'Black pebbled leather bifold wallet found outside Student Union.',
  brand: 'Valor',
  color: 'Black',
  distinguishingFeatures: 'Embossed logo on corner',
  privateNotes: 'Contains transit pass',
  foundLocation: 'Student Union Atrium',
  foundAt: '2026-12-05T09:00:00.000Z',
  storedSafely: true,
  storageLocationHint: 'Student Union Lost Desk',
  imageUrls: ['/src/assets/images/demo_black_wallet_1796884732901.jpg'],
  status: 'open',
  aiExtractedTags: ['black', 'leather', 'wallet', 'bifold'],
  embedding: [0.1, 0.1, 0.9, 0.8],
  isDemo: true,
  createdAt: '2026-12-05T10:00:00.000Z',
};

test('weighted matching scores matching earbuds significantly higher than unrelated wallet', () => {
  const earbudsMatch = computeWeightedMatchScore(
    sampleLostEarbuds,
    sampleFoundEarbuds,
    DEFAULT_MATCHING_WEIGHTS,
  );
  const walletMatch = computeWeightedMatchScore(
    sampleLostEarbuds,
    unrelatedFoundWallet,
    DEFAULT_MATCHING_WEIGHTS,
  );

  assert.ok(earbudsMatch.overallScore >= 75, `Expected >= 75, got ${earbudsMatch.overallScore}`);
  assert.ok(walletMatch.overallScore < 35, `Expected < 35, got ${walletMatch.overallScore}`);
  assert.equal(earbudsMatch.categoryScore, 100);
  assert.ok(earbudsMatch.matchingCharacteristics.length >= 2);
});

test('normalizeWeights normalizes custom weights to sum to 100', () => {
  const normalized = normalizeWeights({
    imageWeight: 60,
    descriptionWeight: 50,
    categoryWeight: 30,
    locationWeight: 20,
    datetimeWeight: 20,
    brandColorWeight: 20,
  });
  const total =
    normalized.imageWeight +
    normalized.descriptionWeight +
    normalized.categoryWeight +
    normalized.locationWeight +
    normalized.datetimeWeight +
    normalized.brandColorWeight;
  assert.ok(Math.abs(total - 100) < 0.001);
});

test('cosineSimilarity computes expected bounds', () => {
  assert.equal(cosineSimilarity([1, 0], [1, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
});

test('high-value claims always route to admin review even with 95% score', () => {
  const routing = evaluateClaimRouting({
    verificationScore: 95,
    isHighValue: true,
    hasConflictFlag: false,
  });
  assert.equal(routing.nextStatus, 'flagged_for_admin');
});

test('standard-value claims >= 80% without conflict pass AI check', () => {
  const routing = evaluateClaimRouting({
    verificationScore: 86,
    isHighValue: false,
    hasConflictFlag: false,
  });
  assert.equal(routing.nextStatus, 'ai_passed');
});

test('claim status state machine enforces deterministic transitions', () => {
  assert.equal(canTransitionClaimStatus('questions_pending', 'submitted'), true);
  assert.equal(canTransitionClaimStatus('questions_pending', 'recovered'), false);
  assert.equal(canTransitionClaimStatus('approved', 'recovered'), true);
  assert.equal(canTransitionClaimStatus('rejected', 'approved'), false);
});

test('privacy sanitizer hides privateClues and privateNotes from unrelated users', () => {
  const safeLost = sanitizeLostItemForViewer(sampleLostEarbuds, 'other-user', 'user');
  assert.equal(safeLost.privateClues, undefined);

  const safeFound = sanitizeFoundItemForViewer(sampleFoundEarbuds, 'other-user', 'user');
  assert.equal(safeFound.privateNotes, undefined);
  assert.equal(safeFound.storageLocationHint, undefined);

  const adminFound = sanitizeFoundItemForViewer(sampleFoundEarbuds, 'admin-1', 'admin');
  assert.equal(adminFound.privateNotes, sampleFoundEarbuds.privateNotes);
});

test('validateReportInput catches invalid fields and accepts valid input', () => {
  const invalid = validateReportInput({
    title: 'ab',
    category: 'InvalidCat',
    description: 'short',
    location: 'x',
    occurredAt: 'not-a-date',
  });
  assert.ok(invalid.title && invalid.category && invalid.description && invalid.location && invalid.occurredAt);

  const valid = validateReportInput({
    title: 'Black Leather Wallet',
    category: 'Wallets',
    description: 'Lost a black pebbled leather wallet near the Student Union.',
    location: 'Student Union Atrium',
    occurredAt: '2026-12-09T12:00:00.000Z',
  });
  assert.deepEqual(valid, {});
});

import {
  buildGoogleAuthHelp,
  deriveDisplayNameFromGoogle,
  formatGoogleAuthError,
  validateGoogleClaims,
} from './googleAuth';

test('validateGoogleClaims requires verified email and valid uid', () => {
  const unverified = validateGoogleClaims({
    uid: 'google-uid-123',
    email: 'student@campus.edu',
    emailVerified: false,
    name: 'Sam Patel',
  });
  assert.equal(unverified.valid, false);
  assert.ok(unverified.error?.includes('verified'));

  const valid = validateGoogleClaims({
    uid: 'google-uid-123',
    email: 'Student@Campus.EDU',
    emailVerified: true,
    name: 'Sam Patel',
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.email, 'student@campus.edu');
  assert.equal(valid.fullName, 'Sam Patel');
});

test('deriveDisplayNameFromGoogle falls back cleanly when display name is missing', () => {
  assert.equal(deriveDisplayNameFromGoogle(null, 'alex.rivera@campus.edu'), 'Alex Rivera');
  assert.equal(deriveDisplayNameFromGoogle('  Jordan Vance  ', 'jv@campus.edu'), 'Jordan Vance');
});

test('formatGoogleAuthError returns friendly messages for popup closures and blocks', () => {
  assert.ok(
    formatGoogleAuthError({ code: 'auth/popup-closed-by-user' }).includes('closed before completing'),
  );
  assert.ok(formatGoogleAuthError({ code: 'auth/popup-blocked' }).includes('blocked'));
});

test('buildGoogleAuthHelp provides exact Vercel hostname and Firebase steps for unauthorized-domain and 404', () => {
  const domainHelp = buildGoogleAuthHelp(
    { code: 'auth/unauthorized-domain' },
    { hostname: 'findit-hackathon.vercel.app', projectId: 'gen-lang-client-0818777958' },
  );
  assert.ok(domainHelp.message.includes('findit-hackathon.vercel.app'));
  assert.ok(domainHelp.steps.some((s) => s.includes('Authorized domains')));
  assert.ok(domainHelp.steps.some((s) => s.includes('findit-hackathon.vercel.app')));

  const api404Help = buildGoogleAuthHelp(
    { code: 'API_UNREACHABLE', status: 404 },
    { hostname: 'findit-hackathon.vercel.app' },
  );
  assert.ok(api404Help.message.includes('/api/auth/google'));
  assert.ok(api404Help.steps.some((s) => s.includes('vercel.json')));
});
