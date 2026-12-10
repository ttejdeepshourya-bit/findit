import crypto from 'node:crypto';
import { db, getMatchingWeights } from './db.ts';
import {
  analyzeItemReportWithAI,
  evaluateVerificationAnswersWithAI,
  generateTextEmbeddingWithAI,
  generateVerificationQuestionsWithAI,
} from './gemini.ts';
import { computeWeightedMatchScore } from '../src/lib/matching.ts';
import {
  canTransitionClaimStatus,
  evaluateClaimRouting,
  isHighValueItem,
} from '../src/lib/workflow.ts';
import type {
  AgentWorkflowRun,
  ClaimStatus,
  FoundItem,
  ItemCategory,
  LostItem,
  NotificationType,
} from '../src/types/domain.ts';

function recordAudit(params: {
  actorId: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  details: Record<string, unknown>;
}): void {
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `audit-${crypto.randomUUID().slice(0, 8)}`,
    params.actorId,
    params.actorRole,
    params.action,
    params.targetType,
    params.targetId,
    JSON.stringify(params.details),
    new Date().toISOString(),
  );
}

function recordAgentStep(
  triggerType: string,
  targetId: string,
  agentName: string,
  step: number,
  status: 'completed' | 'flagged' | 'skipped' | 'error',
  summary: string,
): AgentWorkflowRun {
  const timestamp = new Date().toISOString();
  db.prepare(`
    INSERT INTO agent_runs (id, trigger_type, target_id, agent_name, step, status, summary, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `ar-${crypto.randomUUID().slice(0, 8)}`,
    triggerType,
    targetId,
    agentName,
    step,
    status,
    summary,
    timestamp,
  );
  return { agentName, step, status, summary, timestamp };
}

/**
 * Agent 4 — Notification Agent
 */
export function dispatchNotification(params: {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedId?: string;
}): void {
  db.prepare(`
    INSERT INTO notifications (id, user_id, type, title, message, related_id, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    `notif-${crypto.randomUUID().slice(0, 8)}`,
    params.userId,
    params.type,
    params.title,
    params.message,
    params.relatedId ?? null,
    new Date().toISOString(),
  );
}

function mapLostRow(row: Record<string, unknown>): LostItem {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    title: String(row.title),
    category: row.category as ItemCategory,
    description: String(row.description),
    brand: String(row.brand ?? ''),
    color: String(row.color ?? ''),
    distinguishingFeatures: String(row.distinguishing_features ?? ''),
    privateClues: String(row.private_clues ?? ''),
    lastSeenLocation: String(row.last_seen_location),
    lastSeenAt: String(row.last_seen_at),
    imageUrl: row.image_url ? String(row.image_url) : null,
    status: row.status as LostItem['status'],
    aiExtractedTags: JSON.parse(String(row.ai_extracted_tags_json ?? '[]')) as string[],
    embedding: row.embedding_json ? (JSON.parse(String(row.embedding_json)) as number[]) : null,
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
  };
}

function mapFoundRow(row: Record<string, unknown>): FoundItem {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    title: String(row.title),
    category: row.category as ItemCategory,
    description: String(row.description),
    brand: String(row.brand ?? ''),
    color: String(row.color ?? ''),
    distinguishingFeatures: String(row.distinguishing_features ?? ''),
    privateNotes: String(row.private_notes ?? ''),
    foundLocation: String(row.found_location),
    foundAt: String(row.found_at),
    storedSafely: Boolean(row.stored_safely),
    storageLocationHint: String(row.storage_location_hint ?? ''),
    imageUrls: JSON.parse(String(row.image_urls_json ?? '[]')) as string[],
    status: row.status as FoundItem['status'],
    aiExtractedTags: JSON.parse(String(row.ai_extracted_tags_json ?? '[]')) as string[],
    embedding: row.embedding_json ? (JSON.parse(String(row.embedding_json)) as number[]) : null,
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
  };
}

/**
 * Orchestrates Agents 1, 2, 4, and 6 when a new Lost or Found report is submitted.
 */
export async function runNewReportAgentWorkflow(params: {
  reportType: 'lost' | 'found';
  reportId: string;
  actorId: string;
  actorRole: string;
}): Promise<{ workflowRuns: AgentWorkflowRun[]; matchesCreated: number }> {
  const workflowRuns: AgentWorkflowRun[] = [];
  const trigger = `${params.reportType}_report`;

  // Agent 1: Report Analysis Agent
  try {
    if (params.reportType === 'lost') {
      const row = db.prepare('SELECT * FROM lost_items WHERE id = ?').get(params.reportId) as
        | Record<string, unknown>
        | undefined;
      if (!row) throw new Error('Lost report not found');
      const item = mapLostRow(row);
      const analysis = await analyzeItemReportWithAI({
        title: item.title,
        category: item.category,
        description: item.description,
        brand: item.brand,
        color: item.color,
        distinguishingFeatures: item.distinguishingFeatures,
        imageUrl: item.imageUrl,
      });
      const embedding = await generateTextEmbeddingWithAI(
        `${item.title} ${item.category} ${item.description} ${item.brand} ${item.color} ${analysis.tags.join(' ')}`,
      );
      db.prepare(`
        UPDATE lost_items
        SET ai_extracted_tags_json = ?,
            embedding_json = ?,
            brand = CASE WHEN brand = '' AND ? IS NOT NULL THEN ? ELSE brand END,
            color = CASE WHEN color = '' AND ? IS NOT NULL THEN ? ELSE color END
        WHERE id = ?
      `).run(
        JSON.stringify(analysis.tags),
        embedding ? JSON.stringify(embedding) : null,
        analysis.detectedBrand,
        analysis.detectedBrand ?? '',
        analysis.detectedColor,
        analysis.detectedColor ?? '',
        item.id,
      );
      workflowRuns.push(
        recordAgentStep(
          trigger,
          item.id,
          'Report Analysis Agent',
          1,
          'completed',
          `Extracted ${analysis.tags.length} attributes (${analysis.usedGemini ? 'Gemini multimodal' : 'structured parser'}).`,
        ),
      );
    } else {
      const row = db.prepare('SELECT * FROM found_items WHERE id = ?').get(params.reportId) as
        | Record<string, unknown>
        | undefined;
      if (!row) throw new Error('Found report not found');
      const item = mapFoundRow(row);
      const analysis = await analyzeItemReportWithAI({
        title: item.title,
        category: item.category,
        description: item.description,
        brand: item.brand,
        color: item.color,
        distinguishingFeatures: item.distinguishingFeatures,
        imageUrl: item.imageUrls[0] ?? null,
      });
      const embedding = await generateTextEmbeddingWithAI(
        `${item.title} ${item.category} ${item.description} ${item.brand} ${item.color} ${analysis.tags.join(' ')}`,
      );
      db.prepare(`
        UPDATE found_items
        SET ai_extracted_tags_json = ?,
            embedding_json = ?,
            brand = CASE WHEN brand = '' AND ? IS NOT NULL THEN ? ELSE brand END,
            color = CASE WHEN color = '' AND ? IS NOT NULL THEN ? ELSE color END
        WHERE id = ?
      `).run(
        JSON.stringify(analysis.tags),
        embedding ? JSON.stringify(embedding) : null,
        analysis.detectedBrand,
        analysis.detectedBrand ?? '',
        analysis.detectedColor,
        analysis.detectedColor ?? '',
        item.id,
      );
      workflowRuns.push(
        recordAgentStep(
          trigger,
          item.id,
          'Report Analysis Agent',
          1,
          'completed',
          `Extracted ${analysis.tags.length} attributes (${analysis.usedGemini ? 'Gemini multimodal' : 'structured parser'}).`,
        ),
      );
    }
  } catch (err) {
    workflowRuns.push(
      recordAgentStep(
        trigger,
        params.reportId,
        'Report Analysis Agent',
        1,
        'error',
        err instanceof Error ? err.message : 'Report analysis failed gracefully.',
      ),
    );
  }

  // Agent 2: Matching Agent
  const weights = getMatchingWeights();
  let matchesCreated = 0;
  const createdMatchInfos: Array<{
    matchId: string;
    score: number;
    lostOwnerId: string;
    foundOwnerId: string;
    lostTitle: string;
    foundTitle: string;
    isHighValue: boolean;
    hasTimeConflict: boolean;
  }> = [];

  try {
    if (params.reportType === 'lost') {
      const lostRow = db.prepare('SELECT * FROM lost_items WHERE id = ?').get(params.reportId) as Record<
        string,
        unknown
      >;
      const lostItem = mapLostRow(lostRow);
      const candidates = db
        .prepare("SELECT * FROM found_items WHERE status IN ('open', 'matched')")
        .all() as Array<Record<string, unknown>>;

      for (const candRow of candidates) {
        const foundItem = mapFoundRow(candRow);
        if (foundItem.userId === lostItem.userId && !lostItem.isDemo) continue;
        const breakdown = computeWeightedMatchScore(lostItem, foundItem, weights);
        if (breakdown.overallScore >= 48) {
          const matchId = `match-${crypto.randomUUID().slice(0, 8)}`;
          const highValue = isHighValueItem(
            lostItem.category,
            lostItem.title,
            lostItem.description,
          );
          const timeConflict = breakdown.datetimeScore <= 15;
          const flags: string[] = [];
          if (highValue) flags.push(`High-value category (${lostItem.category}) requires Admin review`);
          if (timeConflict) flags.push('Found timestamp precedes lost timestamp by >12 hours');

          db.prepare(`
            INSERT OR IGNORE INTO potential_matches (
              id, lost_item_id, found_item_id, overall_score, image_score, description_score,
              category_score, location_score, datetime_score, brand_color_score,
              matching_characteristics_json, differences_json, explanation, status, agent_flags_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            matchId,
            lostItem.id,
            foundItem.id,
            breakdown.overallScore,
            breakdown.imageScore,
            breakdown.descriptionScore,
            breakdown.categoryScore,
            breakdown.locationScore,
            breakdown.datetimeScore,
            breakdown.brandColorScore,
            JSON.stringify(breakdown.matchingCharacteristics),
            JSON.stringify(breakdown.differences),
            breakdown.explanation,
            timeConflict ? 'flagged' : 'pending',
            JSON.stringify(flags),
            new Date().toISOString(),
          );
          matchesCreated++;
          createdMatchInfos.push({
            matchId,
            score: breakdown.overallScore,
            lostOwnerId: lostItem.userId,
            foundOwnerId: foundItem.userId,
            lostTitle: lostItem.title,
            foundTitle: foundItem.title,
            isHighValue: highValue,
            hasTimeConflict: timeConflict,
          });
        }
      }
    } else {
      const foundRow = db.prepare('SELECT * FROM found_items WHERE id = ?').get(params.reportId) as Record<
        string,
        unknown
      >;
      const foundItem = mapFoundRow(foundRow);
      const candidates = db
        .prepare("SELECT * FROM lost_items WHERE status IN ('open', 'matched')")
        .all() as Array<Record<string, unknown>>;

      for (const candRow of candidates) {
        const lostItem = mapLostRow(candRow);
        if (foundItem.userId === lostItem.userId && !foundItem.isDemo) continue;
        const breakdown = computeWeightedMatchScore(lostItem, foundItem, weights);
        if (breakdown.overallScore >= 48) {
          const matchId = `match-${crypto.randomUUID().slice(0, 8)}`;
          const highValue = isHighValueItem(
            foundItem.category,
            foundItem.title,
            foundItem.description,
          );
          const timeConflict = breakdown.datetimeScore <= 15;
          const flags: string[] = [];
          if (highValue) flags.push(`High-value category (${foundItem.category}) requires Admin review`);
          if (timeConflict) flags.push('Found timestamp precedes lost timestamp by >12 hours');

          db.prepare(`
            INSERT OR IGNORE INTO potential_matches (
              id, lost_item_id, found_item_id, overall_score, image_score, description_score,
              category_score, location_score, datetime_score, brand_color_score,
              matching_characteristics_json, differences_json, explanation, status, agent_flags_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            matchId,
            lostItem.id,
            foundItem.id,
            breakdown.overallScore,
            breakdown.imageScore,
            breakdown.descriptionScore,
            breakdown.categoryScore,
            breakdown.locationScore,
            breakdown.datetimeScore,
            breakdown.brandColorScore,
            JSON.stringify(breakdown.matchingCharacteristics),
            JSON.stringify(breakdown.differences),
            breakdown.explanation,
            timeConflict ? 'flagged' : 'pending',
            JSON.stringify(flags),
            new Date().toISOString(),
          );
          matchesCreated++;
          createdMatchInfos.push({
            matchId,
            score: breakdown.overallScore,
            lostOwnerId: lostItem.userId,
            foundOwnerId: foundItem.userId,
            lostTitle: lostItem.title,
            foundTitle: foundItem.title,
            isHighValue: highValue,
            hasTimeConflict: timeConflict,
          });
        }
      }
    }

    workflowRuns.push(
      recordAgentStep(
        trigger,
        params.reportId,
        'Matching Agent',
        2,
        'completed',
        matchesCreated > 0
          ? `Identified ${matchesCreated} potential match(es) above 48% weighted threshold.`
          : 'Scanned open reports; no matches above 48% threshold yet.',
      ),
    );
  } catch (err) {
    workflowRuns.push(
      recordAgentStep(
        trigger,
        params.reportId,
        'Matching Agent',
        2,
        'error',
        err instanceof Error ? err.message : 'Matching scan error.',
      ),
    );
  }

  // Agent 4: Notification Agent & Agent 6: Admin Review Agent
  if (createdMatchInfos.length > 0) {
    for (const info of createdMatchInfos) {
      dispatchNotification({
        userId: info.lostOwnerId,
        type: 'match_alert',
        title: `Potential Match Found (${info.score}%)`,
        message: `Your lost report "${info.lostTitle}" matched a found report ("${info.foundTitle}"). Request ownership verification to proceed.`,
        relatedId: info.matchId,
      });
      dispatchNotification({
        userId: info.foundOwnerId,
        type: 'match_alert',
        title: `Possible Owner Identified (${info.score}%)`,
        message: `The item you found ("${info.foundTitle}") matched a lost report. Private verification details remain protected.`,
        relatedId: info.matchId,
      });
    }
    workflowRuns.push(
      recordAgentStep(
        trigger,
        params.reportId,
        'Notification Agent',
        4,
        'completed',
        `Sent ${createdMatchInfos.length * 2} match alert notification(s) to affected users.`,
      ),
    );

    const flagged = createdMatchInfos.filter((m) => m.isHighValue || m.hasTimeConflict);
    if (flagged.length > 0) {
      const admins = db.prepare("SELECT id FROM profiles WHERE role = 'admin'").all() as Array<{
        id: string;
      }>;
      for (const admin of admins) {
        dispatchNotification({
          userId: admin.id,
          type: 'admin_flag',
          title: 'High-Value or Flagged Match Queued',
          message: `${flagged.length} new match(es) involve high-value items or timeline anomalies requiring coordinator review.`,
          relatedId: flagged[0].matchId,
        });
      }
      workflowRuns.push(
        recordAgentStep(
          trigger,
          params.reportId,
          'Admin Review Agent',
          6,
          'flagged',
          `Flagged ${flagged.length} match(es) for mandatory administrator oversight.`,
        ),
      );
    }
  }

  recordAudit({
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: `${params.reportType.toUpperCase()}_ITEM_REPORTED`,
    targetType: `${params.reportType}_item`,
    targetId: params.reportId,
    details: { matchesCreated },
  });

  return { workflowRuns, matchesCreated };
}

/**
 * Agent 3 — Verification Agent: initiates claim and generates private ownership questions.
 */
export async function initiateClaimVerification(params: {
  matchId: string;
  claimantId: string;
}): Promise<{ claimId: string; workflowRuns: AgentWorkflowRun[] }> {
  const matchRow = db.prepare('SELECT * FROM potential_matches WHERE id = ?').get(params.matchId) as
    | Record<string, unknown>
    | undefined;
  if (!matchRow) throw new Error('Match not found.');

  const existingClaim = db
    .prepare('SELECT id FROM claims WHERE match_id = ? AND claimant_id = ?')
    .get(params.matchId, params.claimantId) as { id: string } | undefined;
  if (existingClaim) {
    return {
      claimId: existingClaim.id,
      workflowRuns: [],
    };
  }

  const lostRow = db
    .prepare('SELECT * FROM lost_items WHERE id = ?')
    .get(String(matchRow.lost_item_id)) as Record<string, unknown> | undefined;
  const foundRow = db
    .prepare('SELECT * FROM found_items WHERE id = ?')
    .get(String(matchRow.found_item_id)) as Record<string, unknown> | undefined;
  if (!lostRow || !foundRow) throw new Error('Associated item reports not found.');

  const lostItem = mapLostRow(lostRow);
  const foundItem = mapFoundRow(foundRow);
  const highValue = isHighValueItem(foundItem.category, foundItem.title, foundItem.description);
  const claimId = `claim-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO claims (
      id, match_id, lost_item_id, found_item_id, claimant_id, status,
      verification_score, is_high_value, created_at
    ) VALUES (?, ?, ?, ?, ?, 'questions_pending', 0, ?, ?)
  `).run(claimId, params.matchId, lostItem.id, foundItem.id, params.claimantId, highValue ? 1 : 0, now);

  db.prepare("UPDATE potential_matches SET status = 'verification_requested' WHERE id = ?").run(
    params.matchId,
  );
  db.prepare("UPDATE lost_items SET status = 'in_verification' WHERE id = ?").run(lostItem.id);
  db.prepare("UPDATE found_items SET status = 'in_verification' WHERE id = ?").run(foundItem.id);

  const generated = await generateVerificationQuestionsWithAI({
    title: foundItem.title,
    category: foundItem.category,
    privateNotes: foundItem.privateNotes ?? '',
    distinguishingFeatures: foundItem.distinguishingFeatures,
    brand: foundItem.brand,
    color: foundItem.color,
  });

  const insertQ = db.prepare(`
    INSERT INTO verification_questions (id, match_id, claim_id, question_text, source_clue_type, expected_hint, is_private, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const q of generated.questions) {
    insertQ.run(
      `vq-${crypto.randomUUID().slice(0, 8)}`,
      params.matchId,
      claimId,
      q.questionText,
      q.sourceClueType,
      q.expectedHint,
      now,
    );
  }

  const runs: AgentWorkflowRun[] = [
    recordAgentStep(
      'verification_request',
      claimId,
      'Verification Agent',
      3,
      'completed',
      `Generated ${generated.questions.length} private ownership questions (${generated.usedGemini ? 'Gemini AI' : 'structured clues'}).`,
    ),
  ];

  dispatchNotification({
    userId: foundItem.userId,
    type: 'verification_request',
    title: 'Ownership Verification Initiated',
    message: `A claimant requested verification for "${foundItem.title}". Private notes remain sealed until review completes.`,
    relatedId: claimId,
  });

  runs.push(
    recordAgentStep(
      'verification_request',
      claimId,
      'Notification Agent',
      4,
      'completed',
      'Notified finder and queued private questions for claimant.',
    ),
  );

  recordAudit({
    actorId: params.claimantId,
    actorRole: 'user',
    action: 'VERIFICATION_INITIATED',
    targetType: 'claim',
    targetId: claimId,
    details: { matchId: params.matchId, highValue },
  });

  return { claimId, workflowRuns: runs };
}

/**
 * Agent 3 & Agent 6 — Evaluates submitted verification answers and routes deterministically.
 */
export async function submitClaimAnswers(params: {
  claimId: string;
  claimantId: string;
  answers: Array<{ questionId: string; answerText: string }>;
}): Promise<{
  status: ClaimStatus;
  verificationScore: number;
  routingReason: string;
  workflowRuns: AgentWorkflowRun[];
}> {
  const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(params.claimId) as
    | Record<string, unknown>
    | undefined;
  if (!claim) throw new Error('Claim not found.');
  if (String(claim.claimant_id) !== params.claimantId) {
    throw new Error('Only the claimant can submit verification answers.');
  }
  if (!canTransitionClaimStatus(claim.status as ClaimStatus, 'submitted')) {
    throw new Error(`Cannot submit answers when claim status is ${String(claim.status)}.`);
  }

  const questions = db
    .prepare('SELECT * FROM verification_questions WHERE claim_id = ?')
    .all(params.claimId) as Array<Record<string, unknown>>;
  const foundRow = db
    .prepare('SELECT * FROM found_items WHERE id = ?')
    .get(String(claim.found_item_id)) as Record<string, unknown>;
  const matchRow = db
    .prepare('SELECT * FROM potential_matches WHERE id = ?')
    .get(String(claim.match_id)) as Record<string, unknown>;

  const foundItem = mapFoundRow(foundRow);
  const qaPairs = questions.map((q) => {
    const submitted = params.answers.find((a) => a.questionId === String(q.id));
    return {
      questionId: String(q.id),
      questionText: String(q.question_text),
      expectedHint: String(q.expected_hint),
      claimantAnswer: submitted?.answerText.trim() ?? '',
    };
  });

  const evaluation = await evaluateVerificationAnswersWithAI({
    itemTitle: foundItem.title,
    privateGroundTruth: `${foundItem.privateNotes ?? ''} ${foundItem.distinguishingFeatures}`,
    qaPairs,
  });

  const now = new Date().toISOString();
  const insertAns = db.prepare(`
    INSERT INTO verification_answers (id, question_id, claim_id, claimant_id, answer_text, ai_similarity_score, ai_evaluation_notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  qaPairs.forEach((pair, idx) => {
    const res = evaluation.perQuestion[idx] ?? {
      similarityScore: evaluation.overallScore,
      evaluationNotes: 'Evaluated against private record.',
    };
    insertAns.run(
      `va-${crypto.randomUUID().slice(0, 8)}`,
      pair.questionId,
      params.claimId,
      params.claimantId,
      pair.claimantAnswer,
      res.similarityScore,
      res.evaluationNotes,
      now,
    );
  });

  const agentFlags = JSON.parse(String(matchRow?.agent_flags_json ?? '[]')) as string[];
  const hasConflictFlag =
    agentFlags.some((f) => f.toLowerCase().includes('precedes') || f.toLowerCase().includes('conflict')) ||
    evaluation.overallScore < 55;

  const routing = evaluateClaimRouting({
    verificationScore: evaluation.overallScore,
    isHighValue: Boolean(claim.is_high_value),
    hasConflictFlag,
  });

  db.prepare('UPDATE claims SET status = ?, verification_score = ? WHERE id = ?').run(
    routing.nextStatus,
    evaluation.overallScore,
    params.claimId,
  );

  const runs: AgentWorkflowRun[] = [
    recordAgentStep(
      'verification_submission',
      params.claimId,
      'Verification Agent',
      3,
      'completed',
      `Evaluated ${qaPairs.length} answers with overall confidence ${evaluation.overallScore}% (${evaluation.usedGemini ? 'Gemini AI' : 'lexical rubric'}).`,
    ),
    recordAgentStep(
      'verification_submission',
      params.claimId,
      'Admin Review Agent',
      6,
      routing.nextStatus === 'flagged_for_admin' ? 'flagged' : 'completed',
      routing.reason,
    ),
  ];

  // Notify admins & claimant
  const admins = db.prepare("SELECT id FROM profiles WHERE role = 'admin'").all() as Array<{
    id: string;
  }>;
  for (const admin of admins) {
    dispatchNotification({
      userId: admin.id,
      type: 'admin_flag',
      title: `Claim Ready for Review (${evaluation.overallScore}%)`,
      message: `${foundItem.title}: ${routing.reason}`,
      relatedId: params.claimId,
    });
  }
  dispatchNotification({
    userId: params.claimantId,
    type: 'claim_update',
    title: 'Verification Answers Submitted',
    message: `Your answers scored ${evaluation.overallScore}%. ${routing.reason}`,
    relatedId: params.claimId,
  });

  recordAudit({
    actorId: params.claimantId,
    actorRole: 'user',
    action: 'VERIFICATION_SUBMITTED',
    targetType: 'claim',
    targetId: params.claimId,
    details: {
      verificationScore: evaluation.overallScore,
      routedTo: routing.nextStatus,
    },
  });

  return {
    status: routing.nextStatus,
    verificationScore: evaluation.overallScore,
    routingReason: routing.reason,
    workflowRuns: runs,
  };
}

/**
 * Agent 5 & Agent 6 — Admin decision & safe handover coordination.
 */
export function adminDecideClaim(params: {
  claimId: string;
  adminId: string;
  decision: 'approve' | 'reject';
  adminNotes: string;
  handoverLocation?: string;
  scheduledTime?: string;
}): { status: ClaimStatus; recoveryId?: string } {
  const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(params.claimId) as
    | Record<string, unknown>
    | undefined;
  if (!claim) throw new Error('Claim not found.');

  const targetStatus: ClaimStatus = params.decision === 'approve' ? 'approved' : 'rejected';
  if (!canTransitionClaimStatus(claim.status as ClaimStatus, targetStatus)) {
    throw new Error(`Invalid claim transition from ${String(claim.status)} to ${targetStatus}.`);
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE claims
    SET status = ?, admin_notes = ?, reviewed_by = ?, reviewed_at = ?
    WHERE id = ?
  `).run(targetStatus, params.adminNotes, params.adminId, now, params.claimId);

  let recoveryId: string | undefined;

  if (params.decision === 'approve') {
    db.prepare("UPDATE potential_matches SET status = 'verified' WHERE id = ?").run(
      String(claim.match_id),
    );
    recoveryId = `rec-${crypto.randomUUID().slice(0, 8)}`;
    const safeLocation =
      params.handoverLocation?.trim() || 'Campus Safety & Recovery Desk — Student Union Room 104';
    const sched = params.scheduledTime?.trim() || new Date(Date.now() + 24 * 3600 * 1000).toISOString();

    db.prepare(`
      INSERT INTO recovery_records (
        id, claim_id, lost_item_id, found_item_id, handover_location, scheduled_time,
        claimant_confirmed, finder_confirmed, admin_confirmed, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 1, 'awaiting_confirmations', ?)
    `).run(
      recoveryId,
      params.claimId,
      String(claim.lost_item_id),
      String(claim.found_item_id),
      safeLocation,
      sched,
      now,
    );

    recordAgentStep(
      'admin_decision',
      params.claimId,
      'Recovery Coordination Agent',
      5,
      'completed',
      `Scheduled safe handover at ${safeLocation}. Awaiting party confirmations.`,
    );

    dispatchNotification({
      userId: String(claim.claimant_id),
      type: 'recovery_update',
      title: 'Claim Approved — Safe Handover Scheduled',
      message: `Your ownership claim was approved. Collect your item at ${safeLocation} with photo ID.`,
      relatedId: recoveryId,
    });
  } else {
    db.prepare("UPDATE potential_matches SET status = 'rejected' WHERE id = ?").run(
      String(claim.match_id),
    );
    db.prepare("UPDATE lost_items SET status = 'open' WHERE id = ?").run(String(claim.lost_item_id));
    db.prepare("UPDATE found_items SET status = 'open' WHERE id = ?").run(String(claim.found_item_id));

    dispatchNotification({
      userId: String(claim.claimant_id),
      type: 'claim_update',
      title: 'Ownership Claim Declined',
      message: `Your claim was declined by an administrator. Notes: ${params.adminNotes || 'Insufficient verification match.'}`,
      relatedId: params.claimId,
    });
  }

  recordAudit({
    actorId: params.adminId,
    actorRole: 'admin',
    action: params.decision === 'approve' ? 'CLAIM_APPROVED' : 'CLAIM_REJECTED',
    targetType: 'claim',
    targetId: params.claimId,
    details: { adminNotes: params.adminNotes, recoveryId },
  });

  return { status: targetStatus, recoveryId };
}

/**
 * Agent 5 — Party/Admin recovery handover confirmation.
 */
export function confirmRecoveryHandover(params: {
  recoveryId: string;
  actorId: string;
  actorRole: string;
}): { status: string; completedAt: string | null } {
  const rec = db.prepare('SELECT * FROM recovery_records WHERE id = ?').get(params.recoveryId) as
    | Record<string, unknown>
    | undefined;
  if (!rec) throw new Error('Recovery record not found.');

  const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(String(rec.claim_id)) as Record<
    string,
    unknown
  >;
  const found = db.prepare('SELECT * FROM found_items WHERE id = ?').get(String(rec.found_item_id)) as Record<
    string,
    unknown
  >;

  let claimantConfirmed = Boolean(rec.claimant_confirmed);
  let finderConfirmed = Boolean(rec.finder_confirmed);
  let adminConfirmed = Boolean(rec.admin_confirmed);

  if (params.actorRole === 'admin') {
    adminConfirmed = true;
    // Admin desk confirmation alongside claimant/finder completes physical desk release
    claimantConfirmed = true;
    finderConfirmed = true;
  } else if (params.actorId === String(claim.claimant_id)) {
    claimantConfirmed = true;
  } else if (params.actorId === String(found.user_id)) {
    finderConfirmed = true;
  } else {
    throw new Error('You are not a party to this recovery handover.');
  }

  const isCompleted = claimantConfirmed && (finderConfirmed || adminConfirmed);
  const completedAt = isCompleted ? new Date().toISOString() : null;
  const newStatus = isCompleted ? 'completed' : 'awaiting_confirmations';

  db.prepare(`
    UPDATE recovery_records
    SET claimant_confirmed = ?, finder_confirmed = ?, admin_confirmed = ?, status = ?, completed_at = ?
    WHERE id = ?
  `).run(
    claimantConfirmed ? 1 : 0,
    finderConfirmed ? 1 : 0,
    adminConfirmed ? 1 : 0,
    newStatus,
    completedAt,
    params.recoveryId,
  );

  if (isCompleted) {
    db.prepare("UPDATE claims SET status = 'recovered' WHERE id = ?").run(String(rec.claim_id));
    db.prepare("UPDATE lost_items SET status = 'recovered' WHERE id = ?").run(
      String(rec.lost_item_id),
    );
    db.prepare("UPDATE found_items SET status = 'recovered' WHERE id = ?").run(
      String(rec.found_item_id),
    );

    recordAgentStep(
      'recovery_confirmation',
      params.recoveryId,
      'Recovery Coordination Agent',
      5,
      'completed',
      'Handover confirmed by parties/coordinator; item reports closed as recovered.',
    );

    dispatchNotification({
      userId: String(claim.claimant_id),
      type: 'recovery_update',
      title: 'Recovery Complete',
      message: 'Handover confirmed. Your lost item report has been marked as recovered.',
      relatedId: params.recoveryId,
    });
    dispatchNotification({
      userId: String(found.user_id),
      type: 'recovery_update',
      title: 'Item Returned to Owner',
      message: 'Thank you! The item you found has been safely returned to its verified owner.',
      relatedId: params.recoveryId,
    });
  }

  recordAudit({
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: isCompleted ? 'RECOVERY_COMPLETED' : 'RECOVERY_PARTY_CONFIRMED',
    targetType: 'recovery_record',
    targetId: params.recoveryId,
    details: { claimantConfirmed, finderConfirmed, adminConfirmed },
  });

  return { status: newStatus, completedAt };
}
