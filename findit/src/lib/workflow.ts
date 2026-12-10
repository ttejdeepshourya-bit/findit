import {
  ITEM_CATEGORIES,
  type ClaimStatus,
  type FoundItem,
  type ItemCategory,
  type LostItem,
} from '../types/domain';

export const HIGH_VALUE_CATEGORIES: ReadonlySet<ItemCategory> = new Set([
  'Electronics',
  'ID Cards',
  'Wallets',
]);

export function isHighValueItem(category: ItemCategory, title: string, description: string): boolean {
  if (HIGH_VALUE_CATEGORIES.has(category)) {
    return true;
  }
  const combined = `${title} ${description}`.toLowerCase();
  return /\b(laptop|macbook|iphone|ipad|airpods|watch|passport|license|wallet|credit card|keycard)\b/.test(
    combined,
  );
}

const VALID_CLAIM_TRANSITIONS: Record<ClaimStatus, readonly ClaimStatus[]> = {
  questions_pending: ['submitted', 'rejected'],
  submitted: ['ai_passed', 'flagged_for_admin', 'rejected'],
  ai_passed: ['approved', 'flagged_for_admin', 'rejected'],
  flagged_for_admin: ['approved', 'rejected'],
  approved: ['recovered', 'rejected'],
  rejected: [],
  recovered: [],
};

export function canTransitionClaimStatus(from: ClaimStatus, to: ClaimStatus): boolean {
  return VALID_CLAIM_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Deterministic verification routing rule:
 * - AI never independently approves high-value claims (always routes to admin review).
 * - Low or uncertain scores (< 80) always flag for admin review.
 * - Scores < 35 are flagged/rejected for insufficient verification match.
 */
export function evaluateClaimRouting(params: {
  verificationScore: number;
  isHighValue: boolean;
  hasConflictFlag: boolean;
}): {
  nextStatus: 'ai_passed' | 'flagged_for_admin';
  reason: string;
} {
  const { verificationScore, isHighValue, hasConflictFlag } = params;

  if (hasConflictFlag) {
    return {
      nextStatus: 'flagged_for_admin',
      reason: 'Conflicting timeline or location metadata detected by Admin Review Agent.',
    };
  }
  if (isHighValue) {
    return {
      nextStatus: 'flagged_for_admin',
      reason: 'High-value category requires mandatory administrator sign-off before handover.',
    };
  }
  if (verificationScore < 80) {
    return {
      nextStatus: 'flagged_for_admin',
      reason: `Verification score (${verificationScore}%) is below automatic clearance threshold (80%).`,
    };
  }
  return {
    nextStatus: 'ai_passed',
    reason: 'Standard-value item passed private ownership checks (>= 80%); ready for coordinator approval.',
  };
}

export interface ReportValidationInput {
  title?: string;
  category?: string;
  description?: string;
  location?: string;
  occurredAt?: string;
  brand?: string;
  color?: string;
}

export function validateReportInput(input: ReportValidationInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const title = (input.title ?? '').trim();
  const description = (input.description ?? '').trim();
  const location = (input.location ?? '').trim();
  const occurredAt = (input.occurredAt ?? '').trim();
  const category = (input.category ?? '').trim();

  if (title.length < 3 || title.length > 120) {
    errors.title = 'Item name must be between 3 and 120 characters.';
  }
  if (!ITEM_CATEGORIES.includes(category as ItemCategory)) {
    errors.category = 'Please select a valid item category.';
  }
  if (description.length < 12 || description.length > 2000) {
    errors.description = 'Description must be between 12 and 2,000 characters.';
  }
  if (location.length < 3 || location.length > 160) {
    errors.location = 'Location must be between 3 and 160 characters.';
  }
  if (!occurredAt || Number.isNaN(Date.parse(occurredAt))) {
    errors.occurredAt = 'Please enter a valid date and time.';
  }
  return errors;
}

/**
 * Enforces privacy boundaries before returning items to public or non-owner callers.
 */
export function sanitizeLostItemForViewer(
  item: LostItem,
  viewerId: string | null,
  viewerRole: string | null,
): LostItem {
  const isPrivileged = viewerRole === 'admin' || (viewerId !== null && viewerId === item.userId);
  if (isPrivileged) {
    return item;
  }
  const { privateClues: _omitted, embedding: _emb, ...safe } = item;
  return safe;
}

export function sanitizeFoundItemForViewer(
  item: FoundItem,
  viewerId: string | null,
  viewerRole: string | null,
): FoundItem {
  const isPrivileged = viewerRole === 'admin' || (viewerId !== null && viewerId === item.userId);
  if (isPrivileged) {
    return item;
  }
  const {
    privateNotes: _omittedNotes,
    storageLocationHint: _omittedStorage,
    distinguishingFeatures: _omittedFeatures,
    embedding: _emb,
    ...safe
  } = item;
  return {
    ...safe,
    // Keep only non-sensitive summary on public view; private clues remain hidden for verification
    distinguishingFeatures: 'Protected for ownership verification',
  };
}
