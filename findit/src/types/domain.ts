export const ITEM_CATEGORIES = [
  'Electronics',
  'ID Cards',
  'Wallets',
  'Books',
  'Bags',
  'Clothing',
  'Accessories',
  'Keys',
  'Other',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export type UserRole = 'user' | 'admin';

export type ItemStatus =
  | 'open'
  | 'matched'
  | 'in_verification'
  | 'recovered'
  | 'archived';

export type MatchStatus =
  | 'pending'
  | 'verification_requested'
  | 'verified'
  | 'rejected'
  | 'flagged';

export type ClaimStatus =
  | 'questions_pending'
  | 'submitted'
  | 'ai_passed'
  | 'flagged_for_admin'
  | 'approved'
  | 'rejected'
  | 'recovered';

export type RecoveryStatus =
  | 'scheduled'
  | 'awaiting_confirmations'
  | 'completed';

export type NotificationType =
  | 'match_alert'
  | 'verification_request'
  | 'claim_update'
  | 'recovery_update'
  | 'admin_flag';

export interface MatchingWeights {
  imageWeight: number;
  descriptionWeight: number;
  categoryWeight: number;
  locationWeight: number;
  datetimeWeight: number;
  brandColorWeight: number;
}

export const DEFAULT_MATCHING_WEIGHTS: MatchingWeights = {
  imageWeight: 30,
  descriptionWeight: 25,
  categoryWeight: 15,
  locationWeight: 10,
  datetimeWeight: 10,
  brandColorWeight: 10,
};

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  campusUnit: string;
  phoneMasked: string | null;
  createdAt: string;
}

export interface LostItem {
  id: string;
  userId: string;
  title: string;
  category: ItemCategory;
  description: string;
  brand: string;
  color: string;
  distinguishingFeatures: string;
  privateClues?: string;
  lastSeenLocation: string;
  lastSeenAt: string;
  imageUrl: string | null;
  status: ItemStatus;
  aiExtractedTags: string[];
  embedding?: number[] | null;
  isDemo: boolean;
  createdAt: string;
  reporterName?: string;
}

export interface FoundItem {
  id: string;
  userId: string;
  title: string;
  category: ItemCategory;
  description: string;
  brand: string;
  color: string;
  distinguishingFeatures: string;
  privateNotes?: string;
  foundLocation: string;
  foundAt: string;
  storedSafely: boolean;
  storageLocationHint?: string;
  imageUrls: string[];
  status: ItemStatus;
  aiExtractedTags: string[];
  embedding?: number[] | null;
  isDemo: boolean;
  createdAt: string;
  finderName?: string;
}

export interface MatchScoreBreakdown {
  overallScore: number;
  imageScore: number;
  descriptionScore: number;
  categoryScore: number;
  locationScore: number;
  datetimeScore: number;
  brandColorScore: number;
  matchingCharacteristics: string[];
  differences: string[];
  explanation: string;
}

export interface PotentialMatch {
  id: string;
  lostItemId: string;
  foundItemId: string;
  overallScore: number;
  imageScore: number;
  descriptionScore: number;
  categoryScore: number;
  locationScore: number;
  datetimeScore: number;
  brandColorScore: number;
  matchingCharacteristics: string[];
  differences: string[];
  explanation: string;
  status: MatchStatus;
  agentFlags: string[];
  createdAt: string;
  lostItem?: LostItem;
  foundItem?: FoundItem;
  claimId?: string | null;
  claimStatus?: ClaimStatus | null;
}

export interface VerificationQuestion {
  id: string;
  matchId: string;
  claimId: string;
  questionText: string;
  sourceClueType: string;
  createdAt: string;
}

export interface VerificationAnswer {
  id: string;
  questionId: string;
  claimId: string;
  claimantId: string;
  answerText: string;
  aiSimilarityScore: number;
  aiEvaluationNotes: string;
  createdAt: string;
}

export interface ClaimRecord {
  id: string;
  matchId: string;
  lostItemId: string;
  foundItemId: string;
  claimantId: string;
  claimantName?: string;
  status: ClaimStatus;
  verificationScore: number;
  isHighValue: boolean;
  adminNotes: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  lostItemTitle?: string;
  foundItemTitle?: string;
  category?: ItemCategory;
  questions?: VerificationQuestion[];
  answers?: VerificationAnswer[];
  recovery?: RecoveryRecord | null;
}

export interface RecoveryRecord {
  id: string;
  claimId: string;
  lostItemId: string;
  foundItemId: string;
  handoverLocation: string;
  scheduledTime: string;
  claimantConfirmed: boolean;
  finderConfirmed: boolean;
  adminConfirmed: boolean;
  status: RecoveryStatus;
  completedAt: string | null;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface PublicStats {
  totalLostReports: number;
  totalFoundReports: number;
  totalMatchesFound: number;
  successfulRecoveries: number;
  recoveryRatePercent: number;
  avgMatchTimeMinutes: number;
}

export interface AgentWorkflowRun {
  agentName: string;
  step: number;
  status: 'completed' | 'flagged' | 'skipped' | 'error';
  summary: string;
  timestamp: string;
}
