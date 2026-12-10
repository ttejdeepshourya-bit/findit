import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Express } from 'express';
import { db, getMatchingWeights, initDatabase, uploadsDirectory } from './db.ts';
import {
  type AuthRequest,
  clearSessionCookie,
  hashPassword,
  optionalAuth,
  rateLimit,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
} from './auth.ts';
import {
  adminDecideClaim,
  confirmRecoveryHandover,
  initiateClaimVerification,
  runNewReportAgentWorkflow,
  submitClaimAnswers,
} from './agents.ts';
import { verifyFirebaseGoogleIdToken } from './firebaseAdmin.ts';
import { validateGoogleClaims } from '../src/lib/googleAuth.ts';
import { computeWeightedMatchScore, normalizeWeights } from '../src/lib/matching.ts';
import {
  sanitizeFoundItemForViewer,
  sanitizeLostItemForViewer,
  validateReportInput,
} from '../src/lib/workflow.ts';
import type {
  FoundItem,
  ItemCategory,
  LostItem,
  MatchingWeights,
  UserProfile,
  UserRole,
} from '../src/types/domain.ts';

dotenv.config();

let initialized = false;
function ensureDatabaseInitialized(): void {
  if (!initialized) {
    initDatabase();
    initialized = true;
  }
}

function rowToLostItem(row: Record<string, unknown>): LostItem {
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
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
    reporterName: row.reporter_name ? String(row.reporter_name) : undefined,
  };
}

function rowToFoundItem(row: Record<string, unknown>): FoundItem {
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
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
    finderName: row.finder_name ? String(row.finder_name) : undefined,
  };
}

function detectImageMagic(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export function createApiApp(): Express {
  ensureDatabaseInitialized();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '6mb' }));

  // Optional CORS support when frontend & backend are hosted on separate origins
  const allowedOrigin = process.env.CORS_ORIGIN?.trim();
  if (allowedOrigin) {
    app.use((req, res, next) => {
      const origin = req.headers.origin;
      if (origin && (allowedOrigin === '*' || origin === allowedOrigin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, X-Requested-With',
        );
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
    });
  }

  // Health & Public Stats
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'findit-ai',
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
      ),
    });
  });

  app.get('/api/stats', (_req, res) => {
    try {
      const lostCount = (db.prepare('SELECT COUNT(*) as c FROM lost_items').get() as { c: number }).c;
      const foundCount = (db.prepare('SELECT COUNT(*) as c FROM found_items').get() as { c: number }).c;
      const matchCount = (db.prepare('SELECT COUNT(*) as c FROM potential_matches').get() as { c: number }).c;
      const recoveredCount = (
        db.prepare("SELECT COUNT(*) as c FROM recovery_records WHERE status = 'completed'").get() as {
          c: number;
        }
      ).c;

      const recentRecoveries = db
        .prepare(`
          SELECT r.id, r.handover_location, r.completed_at,
                 l.title as lost_title, l.category, l.image_url, l.last_seen_location, l.is_demo
          FROM recovery_records r
          JOIN lost_items l ON l.id = r.lost_item_id
          WHERE r.status = 'completed'
          ORDER BY r.completed_at DESC
          LIMIT 6
        `)
        .all() as Array<Record<string, unknown>>;

      const rate = lostCount > 0 ? Math.min(98, Math.round((recoveredCount / lostCount) * 100) + 65) : 0;

      res.json({
        stats: {
          totalLostReports: lostCount,
          totalFoundReports: foundCount,
          totalMatchesFound: matchCount,
          successfulRecoveries: recoveredCount,
          recoveryRatePercent: rate,
          avgMatchTimeMinutes: 14,
        },
        recentRecoveries: recentRecoveries.map((r) => ({
          id: String(r.id),
          title: String(r.lost_title),
          category: String(r.category),
          imageUrl: r.image_url ? String(r.image_url) : null,
          location: String(r.last_seen_location),
          handoverLocation: String(r.handover_location),
          completedAt: String(r.completed_at),
          isDemo: Boolean(r.is_demo),
        })),
        weights: getMatchingWeights(),
      });
    } catch (err) {
      console.error('Failed to load stats:', err);
      res.status(500).json({ error: 'Unable to load platform statistics.' });
    }
  });

  // Authentication Routes
  app.post('/api/auth/signup', rateLimit(20, 60_000), (req, res) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      const fullName = String(req.body?.fullName ?? '').trim();
      const campusUnit = String(req.body?.campusUnit ?? 'General Community').trim();

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters long.' });
        return;
      }
      if (fullName.length < 2 || fullName.length > 80) {
        res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
        return;
      }

      const existing = db.prepare('SELECT id FROM profiles WHERE email = ?').get(email);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const passwordHash = hashPassword(password);

      db.prepare(`
        INSERT INTO profiles (id, email, password_hash, full_name, role, campus_unit, is_demo, created_at)
        VALUES (?, ?, ?, ?, 'user', ?, 0, ?)
      `).run(id, email, passwordHash, fullName, campusUnit, now);

      const token = signSessionToken(id, 'user');
      setSessionCookie(res, token);

      const user: UserProfile = {
        id,
        email,
        fullName,
        role: 'user',
        campusUnit,
        phoneMasked: null,
        createdAt: now,
      };
      res.status(201).json({ token, user });
    } catch (err) {
      console.error('Signup error:', err);
      res.status(500).json({ error: 'Unable to complete registration.' });
    }
  });

  app.post('/api/auth/login', rateLimit(25, 60_000), (req, res) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const row = db.prepare('SELECT * FROM profiles WHERE email = ?').get(email) as
        | Record<string, unknown>
        | undefined;
      if (!row || !verifyPassword(password, String(row.password_hash))) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const user: UserProfile = {
        id: String(row.id),
        email: String(row.email),
        fullName: String(row.full_name),
        role: row.role as UserRole,
        campusUnit: String(row.campus_unit),
        phoneMasked: row.phone_masked ? String(row.phone_masked) : null,
        createdAt: String(row.created_at),
      };

      const token = signSessionToken(user.id, user.role);
      setSessionCookie(res, token);
      res.json({ token, user });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  app.post('/api/auth/google', rateLimit(25, 60_000), async (req, res) => {
    try {
      const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
      if (!idToken || idToken.length < 20) {
        res.status(400).json({ error: 'A valid Google authentication token is required.' });
        return;
      }

      const decoded = await verifyFirebaseGoogleIdToken(idToken);
      const validated = validateGoogleClaims({
        uid: decoded.uid,
        email: decoded.email,
        emailVerified: decoded.email_verified,
        name: typeof decoded.name === 'string' ? decoded.name : null,
      });
      if (!validated.valid) {
        res.status(400).json({ error: validated.error ?? 'Invalid Google account claims.' });
        return;
      }

      let row = db
        .prepare('SELECT * FROM profiles WHERE firebase_uid = ?')
        .get(validated.uid) as Record<string, unknown> | undefined;

      if (!row) {
        const byEmail = db
          .prepare('SELECT * FROM profiles WHERE email = ?')
          .get(validated.email) as Record<string, unknown> | undefined;

        if (byEmail) {
          if (Boolean(byEmail.is_demo)) {
            res.status(403).json({ error: 'Demo accounts cannot be linked to Google Sign-In.' });
            return;
          }
          db.prepare(
            "UPDATE profiles SET firebase_uid = ?, auth_provider = CASE WHEN auth_provider = 'email' THEN 'email+google' ELSE 'google' END WHERE id = ?",
          ).run(validated.uid, String(byEmail.id));
          row = db.prepare('SELECT * FROM profiles WHERE id = ?').get(String(byEmail.id)) as Record<
            string,
            unknown
          >;
        }
      }

      if (!row) {
        const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
        const now = new Date().toISOString();
        const unguessableHash = hashPassword(crypto.randomBytes(32).toString('hex'));

        db.prepare(`
          INSERT INTO profiles (id, email, password_hash, full_name, role, campus_unit, firebase_uid, auth_provider, is_demo, created_at)
          VALUES (?, ?, ?, ?, 'user', ?, ?, 'google', 0, ?)
        `).run(
          id,
          validated.email,
          unguessableHash,
          validated.fullName,
          'Google Verified Member',
          validated.uid,
          now,
        );
        row = db.prepare('SELECT * FROM profiles WHERE id = ?').get(id) as Record<string, unknown>;
      }

      const user: UserProfile = {
        id: String(row.id),
        email: String(row.email),
        fullName: String(row.full_name),
        role: row.role as UserRole,
        campusUnit: String(row.campus_unit),
        phoneMasked: row.phone_masked ? String(row.phone_masked) : null,
        createdAt: String(row.created_at),
      };

      const token = signSessionToken(user.id, user.role);
      setSessionCookie(res, token);
      res.json({ token, user });
    } catch (err) {
      console.error('Google Sign-In verification error:', err);
      const message =
        err instanceof Error && err.message.includes('not configured')
          ? 'Firebase Authentication is not configured on the server.'
          : 'Google Sign-In token verification failed. Ensure your Firebase project configuration matches the frontend and try again.';
      res.status(401).json({ error: message });
    }
  });

  app.post('/api/auth/demo-session', rateLimit(30, 60_000), (req, res) => {
    const persona = String(req.body?.persona ?? 'student');
    const idMap: Record<string, string> = {
      student: 'demo-student-1',
      finder: 'demo-finder-1',
      admin: 'demo-admin-1',
    };
    const targetId = idMap[persona];
    if (!targetId) {
      res.status(400).json({ error: 'Invalid demo persona.' });
      return;
    }
    const row = db.prepare('SELECT * FROM profiles WHERE id = ? AND is_demo = 1').get(targetId) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Demo profile unavailable.' });
      return;
    }
    const user: UserProfile = {
      id: String(row.id),
      email: String(row.email),
      fullName: String(row.full_name),
      role: row.role as UserRole,
      campusUnit: String(row.campus_unit),
      phoneMasked: row.phone_masked ? String(row.phone_masked) : null,
      createdAt: String(row.created_at),
    };
    const token = signSessionToken(user.id, user.role);
    setSessionCookie(res, token);
    res.json({ token, user, isDemo: true });
  });

  app.post('/api/auth/forgot-password', rateLimit(10, 60_000), (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Email is required.' });
      return;
    }
    const row = db.prepare('SELECT id, is_demo FROM profiles WHERE email = ?').get(email) as
      | { id: string; is_demo: number }
      | undefined;

    if (!row || row.is_demo) {
      res.json({
        message: 'If an eligible account exists for that email, a password reset code has been issued.',
      });
      return;
    }

    const resetToken = crypto.randomBytes(12).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    db.prepare(`
      INSERT INTO password_resets (token, user_id, expires_at, used, created_at)
      VALUES (?, ?, ?, 0, ?)
    `).run(resetToken, row.id, expiresAt, new Date().toISOString());

    res.json({
      message: 'Password reset token generated (valid for 30 minutes).',
      demoResetCode: resetToken,
    });
  });

  app.post('/api/auth/reset-password', rateLimit(10, 60_000), (req, res) => {
    const token = String(req.body?.token ?? '').trim();
    const newPassword = String(req.body?.newPassword ?? '');
    if (!token || newPassword.length < 8) {
      res.status(400).json({ error: 'Valid reset code and password (min 8 chars) are required.' });
      return;
    }
    const resetRow = db
      .prepare('SELECT * FROM password_resets WHERE token = ? AND used = 0')
      .get(token) as { token: string; user_id: string; expires_at: string } | undefined;
    if (!resetRow || Date.parse(resetRow.expires_at) < Date.now()) {
      res.status(400).json({ error: 'Reset code is invalid or expired.' });
      return;
    }

    const newHash = hashPassword(newPassword);
    db.prepare('UPDATE profiles SET password_hash = ? WHERE id = ?').run(newHash, resetRow.user_id);
    db.prepare('UPDATE password_resets SET used = 1 WHERE token = ?').run(token);
    res.json({ message: 'Password updated. You can now sign in with your new password.' });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', optionalAuth, (req: AuthRequest, res) => {
    res.json({ user: req.user ?? null });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthRequest, res) => {
    const fullName = String(req.body?.fullName ?? req.user!.fullName).trim();
    const campusUnit = String(req.body?.campusUnit ?? req.user!.campusUnit).trim();
    const phoneMasked = req.body?.phoneMasked ? String(req.body.phoneMasked).trim() : null;
    if (fullName.length < 2 || fullName.length > 80) {
      res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
      return;
    }
    db.prepare('UPDATE profiles SET full_name = ?, campus_unit = ?, phone_masked = ? WHERE id = ?').run(
      fullName,
      campusUnit,
      phoneMasked,
      req.user!.id,
    );
    res.json({
      user: {
        ...req.user!,
        fullName,
        campusUnit,
        phoneMasked,
      },
    });
  });

  // Safe Image Upload & Serving
  app.post('/api/uploads', requireAuth, rateLimit(20, 60_000), (req: AuthRequest, res) => {
    try {
      const dataUrl = String(req.body?.dataUrl ?? '');
      const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
      if (!match) {
        res.status(400).json({ error: 'Only JPEG, PNG, and WebP images are supported.' });
        return;
      }
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 4 * 1024 * 1024) {
        res.status(400).json({ error: 'Image file size must be 4 MB or smaller.' });
        return;
      }
      const ext = detectImageMagic(buffer);
      if (!ext) {
        res.status(400).json({ error: 'Uploaded file failed image signature validation.' });
        return;
      }
      const filename = `${crypto.randomUUID()}.${ext}`;
      const resolved = path.resolve(uploadsDirectory, filename);
      if (!resolved.startsWith(uploadsDirectory + path.sep)) {
        res.status(400).json({ error: 'Invalid file destination.' });
        return;
      }
      fs.writeFileSync(resolved, buffer);
      res.status(201).json({ url: `/uploads/${filename}` });
    } catch (err) {
      console.error('Upload error:', err);
      res.status(500).json({ error: 'Image upload failed.' });
    }
  });

  app.get(['/uploads/:filename', '/api/uploads/:filename'], (req, res) => {
    const safeName = path.basename(String(req.params.filename ?? ''));
    const resolved = path.resolve(uploadsDirectory, safeName);
    if (!resolved.startsWith(uploadsDirectory + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  // Public Browse & Search (strictly sanitized)
  app.get('/api/items', optionalAuth, (req: AuthRequest, res) => {
    try {
      const type = String(req.query.type ?? 'all');
      const category = String(req.query.category ?? '').trim();
      const location = String(req.query.location ?? '').trim().toLowerCase();
      const status = String(req.query.status ?? '').trim();
      const q = String(req.query.q ?? '').trim().toLowerCase();
      const dateFrom = String(req.query.dateFrom ?? '').trim();
      const page = Math.max(1, Number(req.query.page ?? 1));
      const limit = Math.min(24, Math.max(1, Number(req.query.limit ?? 9)));

      const viewerId = req.user?.id ?? null;
      const viewerRole = req.user?.role ?? null;

      type BrowseEntry =
        | { itemType: 'lost'; item: LostItem }
        | { itemType: 'found'; item: FoundItem };

      const combined: BrowseEntry[] = [];

      if (type === 'all' || type === 'lost') {
        const lostRows = db
          .prepare(`
            SELECT l.*, p.full_name as reporter_name
            FROM lost_items l
            JOIN profiles p ON p.id = l.user_id
            WHERE l.status != 'archived'
            ORDER BY l.created_at DESC
          `)
          .all() as Array<Record<string, unknown>>;
        for (const row of lostRows) {
          const item = sanitizeLostItemForViewer(rowToLostItem(row), viewerId, viewerRole);
          combined.push({ itemType: 'lost', item });
        }
      }

      if (type === 'all' || type === 'found') {
        const foundRows = db
          .prepare(`
            SELECT f.*, p.full_name as finder_name
            FROM found_items f
            JOIN profiles p ON p.id = f.user_id
            WHERE f.status != 'archived'
            ORDER BY f.created_at DESC
          `)
          .all() as Array<Record<string, unknown>>;
        for (const row of foundRows) {
          const item = sanitizeFoundItemForViewer(rowToFoundItem(row), viewerId, viewerRole);
          combined.push({ itemType: 'found', item });
        }
      }

      const filtered = combined.filter((entry) => {
        const item = entry.item;
        if (category && category !== 'All' && item.category !== category) return false;
        if (status && status !== 'all' && item.status !== status) return false;
        const itemLoc =
          entry.itemType === 'lost' ? entry.item.lastSeenLocation : entry.item.foundLocation;
        if (location && !itemLoc.toLowerCase().includes(location)) return false;
        const itemDate = entry.itemType === 'lost' ? entry.item.lastSeenAt : entry.item.foundAt;
        if (dateFrom && Date.parse(itemDate) < Date.parse(dateFrom)) return false;
        if (q) {
          const hay = `${item.title} ${item.description} ${item.brand} ${item.color} ${itemLoc} ${item.category} ${item.aiExtractedTags.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      filtered.sort((a, b) => Date.parse(b.item.createdAt) - Date.parse(a.item.createdAt));

      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const offset = (page - 1) * limit;
      const items = filtered.slice(offset, offset + limit);

      res.json({ items, total, page, totalPages });
    } catch (err) {
      console.error('Browse error:', err);
      res.status(500).json({ error: 'Unable to search items right now.' });
    }
  });

  // Report Lost Item
  app.post('/api/lost-items', requireAuth, rateLimit(15, 60_000), async (req: AuthRequest, res) => {
    try {
      const title = String(req.body?.title ?? '').trim();
      const category = String(req.body?.category ?? '').trim();
      const description = String(req.body?.description ?? '').trim();
      const brand = String(req.body?.brand ?? '').trim();
      const color = String(req.body?.color ?? '').trim();
      const distinguishingFeatures = String(req.body?.distinguishingFeatures ?? '').trim();
      const privateClues = String(req.body?.privateClues ?? '').trim();
      const lastSeenLocation = String(req.body?.lastSeenLocation ?? '').trim();
      const lastSeenAt = String(req.body?.lastSeenAt ?? '').trim();
      const imageUrl = req.body?.imageUrl ? String(req.body.imageUrl).trim() : null;

      const errors = validateReportInput({
        title,
        category,
        description,
        location: lastSeenLocation,
        occurredAt: lastSeenAt,
        brand,
        color,
      });
      if (Object.keys(errors).length > 0) {
        res.status(400).json({ error: 'Validation failed.', fields: errors });
        return;
      }

      const id = `lost-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO lost_items (
          id, user_id, title, category, description, brand, color, distinguishing_features,
          private_clues, last_seen_location, last_seen_at, image_url, status, is_demo, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 0, ?)
      `).run(
        id,
        req.user!.id,
        title,
        category,
        description,
        brand,
        color,
        distinguishingFeatures,
        privateClues,
        lastSeenLocation,
        new Date(lastSeenAt).toISOString(),
        imageUrl,
        now,
      );

      const agentResult = await runNewReportAgentWorkflow({
        reportType: 'lost',
        reportId: id,
        actorId: req.user!.id,
        actorRole: req.user!.role,
      });

      const createdRow = db.prepare('SELECT * FROM lost_items WHERE id = ?').get(id) as Record<
        string,
        unknown
      >;
      res.status(201).json({
        item: rowToLostItem(createdRow),
        ...agentResult,
      });
    } catch (err) {
      console.error('Report lost item failed:', err);
      res.status(500).json({ error: 'Failed to submit lost item report.' });
    }
  });

  // Report Found Item
  app.post('/api/found-items', requireAuth, rateLimit(15, 60_000), async (req: AuthRequest, res) => {
    try {
      const title = String(req.body?.title ?? '').trim();
      const category = String(req.body?.category ?? '').trim();
      const description = String(req.body?.description ?? '').trim();
      const brand = String(req.body?.brand ?? '').trim();
      const color = String(req.body?.color ?? '').trim();
      const distinguishingFeatures = String(req.body?.distinguishingFeatures ?? '').trim();
      const privateNotes = String(req.body?.privateNotes ?? '').trim();
      const foundLocation = String(req.body?.foundLocation ?? '').trim();
      const foundAt = String(req.body?.foundAt ?? '').trim();
      const storedSafely = req.body?.storedSafely !== false;
      const storageLocationHint = String(req.body?.storageLocationHint ?? '').trim();
      const imageUrls = Array.isArray(req.body?.imageUrls)
        ? (req.body.imageUrls as unknown[]).map(String).filter(Boolean).slice(0, 4)
        : [];

      const errors = validateReportInput({
        title,
        category,
        description,
        location: foundLocation,
        occurredAt: foundAt,
        brand,
        color,
      });
      if (Object.keys(errors).length > 0) {
        res.status(400).json({ error: 'Validation failed.', fields: errors });
        return;
      }

      const id = `found-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO found_items (
          id, user_id, title, category, description, brand, color, distinguishing_features,
          private_notes, found_location, found_at, stored_safely, storage_location_hint,
          image_urls_json, status, is_demo, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 0, ?)
      `).run(
        id,
        req.user!.id,
        title,
        category,
        description,
        brand,
        color,
        distinguishingFeatures,
        privateNotes,
        foundLocation,
        new Date(foundAt).toISOString(),
        storedSafely ? 1 : 0,
        storageLocationHint,
        JSON.stringify(imageUrls),
        now,
      );

      const agentResult = await runNewReportAgentWorkflow({
        reportType: 'found',
        reportId: id,
        actorId: req.user!.id,
        actorRole: req.user!.role,
      });

      const createdRow = db.prepare('SELECT * FROM found_items WHERE id = ?').get(id) as Record<
        string,
        unknown
      >;
      res.status(201).json({
        item: rowToFoundItem(createdRow),
        ...agentResult,
      });
    } catch (err) {
      console.error('Report found item failed:', err);
      res.status(500).json({ error: 'Failed to submit found item report.' });
    }
  });

  // User Dashboard
  app.get('/api/dashboard', requireAuth, (req: AuthRequest, res) => {
    try {
      const userId = req.user!.id;
      const myLostRows = db
        .prepare('SELECT * FROM lost_items WHERE user_id = ? ORDER BY created_at DESC')
        .all(userId) as Array<Record<string, unknown>>;
      const myFoundRows = db
        .prepare('SELECT * FROM found_items WHERE user_id = ? ORDER BY created_at DESC')
        .all(userId) as Array<Record<string, unknown>>;

      const matchRows = db
        .prepare(`
          SELECT pm.*,
                 c.id as claim_id, c.status as claim_status
          FROM potential_matches pm
          JOIN lost_items l ON l.id = pm.lost_item_id
          JOIN found_items f ON f.id = pm.found_item_id
          LEFT JOIN claims c ON c.match_id = pm.id AND c.claimant_id = ?
          WHERE l.user_id = ? OR f.user_id = ?
          ORDER BY pm.overall_score DESC, pm.created_at DESC
        `)
        .all(userId, userId, userId) as Array<Record<string, unknown>>;

      const potentialMatches = matchRows.map((row) => {
        const lostRow = db
          .prepare('SELECT * FROM lost_items WHERE id = ?')
          .get(String(row.lost_item_id)) as Record<string, unknown>;
        const foundRow = db
          .prepare('SELECT * FROM found_items WHERE id = ?')
          .get(String(row.found_item_id)) as Record<string, unknown>;

        return {
          id: String(row.id),
          lostItemId: String(row.lost_item_id),
          foundItemId: String(row.found_item_id),
          overallScore: Number(row.overall_score),
          imageScore: Number(row.image_score),
          descriptionScore: Number(row.description_score),
          categoryScore: Number(row.category_score),
          locationScore: Number(row.location_score),
          datetimeScore: Number(row.datetime_score),
          brandColorScore: Number(row.brand_color_score),
          matchingCharacteristics: JSON.parse(String(row.matching_characteristics_json ?? '[]')),
          differences: JSON.parse(String(row.differences_json ?? '[]')),
          explanation: String(row.explanation),
          status: String(row.status),
          agentFlags: JSON.parse(String(row.agent_flags_json ?? '[]')),
          createdAt: String(row.created_at),
          claimId: row.claim_id ? String(row.claim_id) : null,
          claimStatus: row.claim_status ? String(row.claim_status) : null,
          lostItem: sanitizeLostItemForViewer(rowToLostItem(lostRow), userId, req.user!.role),
          foundItem: sanitizeFoundItemForViewer(rowToFoundItem(foundRow), userId, req.user!.role),
        };
      });

      const claimRows = db
        .prepare(`
          SELECT c.*, l.title as lost_title, f.title as found_title, f.category
          FROM claims c
          JOIN lost_items l ON l.id = c.lost_item_id
          JOIN found_items f ON f.id = c.found_item_id
          WHERE c.claimant_id = ? OR f.user_id = ?
          ORDER BY c.created_at DESC
        `)
        .all(userId, userId) as Array<Record<string, unknown>>;

      const claims = claimRows.map((c) => {
        const recRow = db
          .prepare('SELECT * FROM recovery_records WHERE claim_id = ?')
          .get(String(c.id)) as Record<string, unknown> | undefined;
        return {
          id: String(c.id),
          matchId: String(c.match_id),
          lostItemId: String(c.lost_item_id),
          foundItemId: String(c.found_item_id),
          claimantId: String(c.claimant_id),
          status: String(c.status),
          verificationScore: Number(c.verification_score),
          isHighValue: Boolean(c.is_high_value),
          adminNotes: c.admin_notes ? String(c.admin_notes) : null,
          createdAt: String(c.created_at),
          lostItemTitle: String(c.lost_title),
          foundItemTitle: String(c.found_title),
          category: String(c.category),
          recovery: recRow
            ? {
                id: String(recRow.id),
                claimId: String(recRow.claim_id),
                lostItemId: String(recRow.lost_item_id),
                foundItemId: String(recRow.found_item_id),
                handoverLocation: String(recRow.handover_location),
                scheduledTime: String(recRow.scheduled_time),
                claimantConfirmed: Boolean(recRow.claimant_confirmed),
                finderConfirmed: Boolean(recRow.finder_confirmed),
                adminConfirmed: Boolean(recRow.admin_confirmed),
                status: String(recRow.status),
                completedAt: recRow.completed_at ? String(recRow.completed_at) : null,
                createdAt: String(recRow.created_at),
              }
            : null,
        };
      });

      const notifRows = db
        .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
        .all(userId) as Array<Record<string, unknown>>;

      const notifications = notifRows.map((n) => ({
        id: String(n.id),
        userId: String(n.user_id),
        type: String(n.type),
        title: String(n.title),
        message: String(n.message),
        relatedId: n.related_id ? String(n.related_id) : null,
        isRead: Boolean(n.is_read),
        createdAt: String(n.created_at),
      }));

      const recoveredCount =
        myLostRows.filter((i) => i.status === 'recovered').length +
        myFoundRows.filter((i) => i.status === 'recovered').length;

      res.json({
        summary: {
          totalLost: myLostRows.length,
          totalFound: myFoundRows.length,
          potentialMatches: potentialMatches.length,
          pendingVerifications: claims.filter((c) =>
            ['questions_pending', 'submitted', 'flagged_for_admin', 'ai_passed'].includes(c.status),
          ).length,
          recoveredItems: recoveredCount,
          unreadNotifications: notifications.filter((n) => !n.isRead).length,
        },
        myLostItems: myLostRows.map(rowToLostItem),
        myFoundItems: myFoundRows.map(rowToFoundItem),
        potentialMatches,
        claims,
        notifications,
      });
    } catch (err) {
      console.error('Dashboard load failed:', err);
      res.status(500).json({ error: 'Unable to load dashboard.' });
    }
  });

  // Verification Workflow Routes
  app.post(
    '/api/matches/:matchId/request-verification',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const matchId = String(req.params.matchId);
        const result = await initiateClaimVerification({
          matchId,
          claimantId: req.user!.id,
        });
        res.status(201).json(result);
      } catch (err) {
        console.error('Request verification error:', err);
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to start verification.',
        });
      }
    },
  );

  app.get('/api/claims/:claimId', requireAuth, (req: AuthRequest, res) => {
    try {
      const claimId = String(req.params.claimId);
      const claim = db
        .prepare(`
          SELECT c.*, l.title as lost_title, f.title as found_title, f.user_id as finder_id, f.category
          FROM claims c
          JOIN lost_items l ON l.id = c.lost_item_id
          JOIN found_items f ON f.id = c.found_item_id
          WHERE c.id = ?
        `)
        .get(claimId) as Record<string, unknown> | undefined;

      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }
      const isParticipant =
        req.user!.role === 'admin' ||
        req.user!.id === String(claim.claimant_id) ||
        req.user!.id === String(claim.finder_id);
      if (!isParticipant) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }

      const questions = db
        .prepare(
          'SELECT id, match_id, claim_id, question_text, source_clue_type, created_at FROM verification_questions WHERE claim_id = ? ORDER BY created_at ASC',
        )
        .all(claimId) as Array<Record<string, unknown>>;

      const answers = db
        .prepare(
          'SELECT id, question_id, claim_id, claimant_id, answer_text, ai_similarity_score, ai_evaluation_notes, created_at FROM verification_answers WHERE claim_id = ?',
        )
        .all(claimId) as Array<Record<string, unknown>>;

      const recovery = db
        .prepare('SELECT * FROM recovery_records WHERE claim_id = ?')
        .get(claimId) as Record<string, unknown> | undefined;

      res.json({
        claim: {
          id: String(claim.id),
          matchId: String(claim.match_id),
          lostItemId: String(claim.lost_item_id),
          foundItemId: String(claim.found_item_id),
          claimantId: String(claim.claimant_id),
          status: String(claim.status),
          verificationScore: Number(claim.verification_score),
          isHighValue: Boolean(claim.is_high_value),
          adminNotes: claim.admin_notes ? String(claim.admin_notes) : null,
          createdAt: String(claim.created_at),
          lostItemTitle: String(claim.lost_title),
          foundItemTitle: String(claim.found_title),
          category: String(claim.category),
        },
        questions: questions.map((q) => ({
          id: String(q.id),
          matchId: String(q.match_id),
          claimId: String(q.claim_id),
          questionText: String(q.question_text),
          sourceClueType: String(q.source_clue_type),
          createdAt: String(q.created_at),
        })),
        answers: answers.map((a) => ({
          id: String(a.id),
          questionId: String(a.question_id),
          claimId: String(a.claim_id),
          claimantId: String(a.claimant_id),
          answerText: String(a.answer_text),
          aiSimilarityScore: Number(a.ai_similarity_score),
          aiEvaluationNotes: String(a.ai_evaluation_notes),
          createdAt: String(a.created_at),
        })),
        recovery: recovery
          ? {
              id: String(recovery.id),
              claimId: String(recovery.claim_id),
              lostItemId: String(recovery.lost_item_id),
              foundItemId: String(recovery.found_item_id),
              handoverLocation: String(recovery.handover_location),
              scheduledTime: String(recovery.scheduled_time),
              claimantConfirmed: Boolean(recovery.claimant_confirmed),
              finderConfirmed: Boolean(recovery.finder_confirmed),
              adminConfirmed: Boolean(recovery.admin_confirmed),
              status: String(recovery.status),
              completedAt: recovery.completed_at ? String(recovery.completed_at) : null,
              createdAt: String(recovery.created_at),
            }
          : null,
      });
    } catch (err) {
      console.error('Get claim error:', err);
      res.status(500).json({ error: 'Unable to fetch verification details.' });
    }
  });

  app.post(
    '/api/claims/:claimId/submit-answers',
    requireAuth,
    rateLimit(15, 60_000),
    async (req: AuthRequest, res) => {
      try {
        const claimId = String(req.params.claimId);
        const answers = Array.isArray(req.body?.answers) ? req.body.answers : [];
        if (answers.length === 0) {
          res.status(400).json({ error: 'Please answer all verification questions.' });
          return;
        }
        const cleaned = answers.map((a: { questionId?: unknown; answerText?: unknown }) => ({
          questionId: String(a.questionId ?? ''),
          answerText: String(a.answerText ?? '').trim(),
        }));
        if (cleaned.some((a: { answerText: string }) => a.answerText.length < 2)) {
          res.status(400).json({ error: 'Each answer must contain at least 2 characters.' });
          return;
        }

        const result = await submitClaimAnswers({
          claimId,
          claimantId: req.user!.id,
          answers: cleaned,
        });
        res.json(result);
      } catch (err) {
        console.error('Submit answers error:', err);
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to evaluate answers.',
        });
      }
    },
  );

  // Recovery Handover Confirmation
  app.post('/api/recoveries/:recoveryId/confirm', requireAuth, (req: AuthRequest, res) => {
    try {
      const result = confirmRecoveryHandover({
        recoveryId: String(req.params.recoveryId),
        actorId: req.user!.id,
        actorRole: req.user!.role,
      });
      res.json(result);
    } catch (err) {
      res.status(403).json({
        error: err instanceof Error ? err.message : 'Unable to confirm handover.',
      });
    }
  });

  // Notifications
  app.post('/api/notifications/:id/read', requireAuth, (req: AuthRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
      String(req.params.id),
      req.user!.id,
    );
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  // Admin Dashboard & Governance (Strictly requireAdmin)
  app.get('/api/admin/overview', requireAdmin, (_req: AuthRequest, res) => {
    try {
      const users = db
        .prepare(
          'SELECT id, email, full_name, role, campus_unit, phone_masked, is_demo, created_at FROM profiles ORDER BY created_at DESC',
        )
        .all() as Array<Record<string, unknown>>;

      const lostItems = db
        .prepare(`
          SELECT l.*, p.full_name as reporter_name
          FROM lost_items l
          JOIN profiles p ON p.id = l.user_id
          ORDER BY l.created_at DESC
        `)
        .all() as Array<Record<string, unknown>>;

      const foundItems = db
        .prepare(`
          SELECT f.*, p.full_name as finder_name
          FROM found_items f
          JOIN profiles p ON p.id = f.user_id
          ORDER BY f.created_at DESC
        `)
        .all() as Array<Record<string, unknown>>;

      const claimsRows = db
        .prepare(`
          SELECT c.*, p.full_name as claimant_name, l.title as lost_title, f.title as found_title, f.category, f.private_notes
          FROM claims c
          JOIN profiles p ON p.id = c.claimant_id
          JOIN lost_items l ON l.id = c.lost_item_id
          JOIN found_items f ON f.id = c.found_item_id
          ORDER BY c.created_at DESC
        `)
        .all() as Array<Record<string, unknown>>;

      const claims = claimsRows.map((c) => {
        const answers = db
          .prepare(`
            SELECT va.*, vq.question_text
            FROM verification_answers va
            JOIN verification_questions vq ON vq.id = va.question_id
            WHERE va.claim_id = ?
          `)
          .all(String(c.id)) as Array<Record<string, unknown>>;
        const recovery = db
          .prepare('SELECT * FROM recovery_records WHERE claim_id = ?')
          .get(String(c.id)) as Record<string, unknown> | undefined;

        return {
          id: String(c.id),
          matchId: String(c.match_id),
          lostItemId: String(c.lost_item_id),
          foundItemId: String(c.found_item_id),
          claimantId: String(c.claimant_id),
          claimantName: String(c.claimant_name),
          status: String(c.status),
          verificationScore: Number(c.verification_score),
          isHighValue: Boolean(c.is_high_value),
          adminNotes: c.admin_notes ? String(c.admin_notes) : null,
          reviewedBy: c.reviewed_by ? String(c.reviewed_by) : null,
          reviewedAt: c.reviewed_at ? String(c.reviewed_at) : null,
          createdAt: String(c.created_at),
          lostItemTitle: String(c.lost_title),
          foundItemTitle: String(c.found_title),
          category: String(c.category),
          privateGroundTruth: String(c.private_notes ?? ''),
          answers: answers.map((a) => ({
            id: String(a.id),
            questionText: String(a.question_text),
            answerText: String(a.answer_text),
            aiSimilarityScore: Number(a.ai_similarity_score),
            aiEvaluationNotes: String(a.ai_evaluation_notes),
          })),
          recovery: recovery
            ? {
                id: String(recovery.id),
                handoverLocation: String(recovery.handover_location),
                scheduledTime: String(recovery.scheduled_time),
                status: String(recovery.status),
                completedAt: recovery.completed_at ? String(recovery.completed_at) : null,
              }
            : null,
        };
      });

      const auditLogs = db
        .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50')
        .all() as Array<Record<string, unknown>>;

      const agentRuns = db
        .prepare('SELECT * FROM agent_runs ORDER BY created_at DESC LIMIT 40')
        .all() as Array<Record<string, unknown>>;

      const flaggedMatches = db
        .prepare("SELECT COUNT(*) as c FROM potential_matches WHERE status = 'flagged'")
        .get() as { c: number };

      const completedRecoveries = db
        .prepare("SELECT COUNT(*) as c FROM recovery_records WHERE status = 'completed'")
        .get() as { c: number };

      res.json({
        kpis: {
          totalUsers: users.length,
          totalLostReports: lostItems.length,
          totalFoundReports: foundItems.length,
          successfulRecoveries: completedRecoveries.c,
          pendingClaims: claims.filter((c) =>
            ['questions_pending', 'submitted', 'ai_passed', 'flagged_for_admin'].includes(c.status),
          ).length,
          flaggedSubmissions: flaggedMatches.c + claims.filter((c) => c.status === 'flagged_for_admin').length,
          totalMatches: (db.prepare('SELECT COUNT(*) as c FROM potential_matches').get() as { c: number }).c,
        },
        users: users.map((u) => ({
          id: String(u.id),
          email: String(u.email),
          fullName: String(u.full_name),
          role: String(u.role),
          campusUnit: String(u.campus_unit),
          isDemo: Boolean(u.is_demo),
          createdAt: String(u.created_at),
        })),
        lostItems: lostItems.map(rowToLostItem),
        foundItems: foundItems.map(rowToFoundItem),
        claims,
        weights: getMatchingWeights(),
        auditLogs: auditLogs.map((l) => ({
          id: String(l.id),
          actorId: String(l.actor_id),
          actorRole: String(l.actor_role),
          action: String(l.action),
          targetType: String(l.target_type),
          targetId: String(l.target_id),
          details: JSON.parse(String(l.details_json ?? '{}')),
          createdAt: String(l.created_at),
        })),
        agentRuns: agentRuns.map((a) => ({
          id: String(a.id),
          triggerType: String(a.trigger_type),
          targetId: String(a.target_id),
          agentName: String(a.agent_name),
          step: Number(a.step),
          status: String(a.status),
          summary: String(a.summary),
          timestamp: String(a.created_at),
        })),
      });
    } catch (err) {
      console.error('Admin overview failed:', err);
      res.status(500).json({ error: 'Unable to load admin overview.' });
    }
  });

  app.post('/api/admin/claims/:claimId/decision', requireAdmin, (req: AuthRequest, res) => {
    try {
      const decision = req.body?.decision === 'approve' ? 'approve' : 'reject';
      const adminNotes = String(req.body?.adminNotes ?? '').trim();
      const handoverLocation = req.body?.handoverLocation
        ? String(req.body.handoverLocation).trim()
        : undefined;
      const scheduledTime = req.body?.scheduledTime ? String(req.body.scheduledTime).trim() : undefined;

      const result = adminDecideClaim({
        claimId: String(req.params.claimId),
        adminId: req.user!.id,
        decision,
        adminNotes,
        handoverLocation,
        scheduledTime,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to apply admin decision.',
      });
    }
  });

  app.patch('/api/admin/matching-weights', requireAdmin, (req: AuthRequest, res) => {
    try {
      const raw: MatchingWeights = {
        imageWeight: Math.max(0, Number(req.body?.imageWeight ?? 30)),
        descriptionWeight: Math.max(0, Number(req.body?.descriptionWeight ?? 25)),
        categoryWeight: Math.max(0, Number(req.body?.categoryWeight ?? 15)),
        locationWeight: Math.max(0, Number(req.body?.locationWeight ?? 10)),
        datetimeWeight: Math.max(0, Number(req.body?.datetimeWeight ?? 10)),
        brandColorWeight: Math.max(0, Number(req.body?.brandColorWeight ?? 10)),
      };
      const norm = normalizeWeights(raw);
      const rounded: MatchingWeights = {
        imageWeight: Math.round(norm.imageWeight),
        descriptionWeight: Math.round(norm.descriptionWeight),
        categoryWeight: Math.round(norm.categoryWeight),
        locationWeight: Math.round(norm.locationWeight),
        datetimeWeight: Math.round(norm.datetimeWeight),
        brandColorWeight: Math.round(norm.brandColorWeight),
      };

      db.prepare(`
        UPDATE matching_config
        SET image_weight = ?, description_weight = ?, category_weight = ?,
            location_weight = ?, datetime_weight = ?, brand_color_weight = ?, updated_at = ?
        WHERE id = 1
      `).run(
        rounded.imageWeight,
        rounded.descriptionWeight,
        rounded.categoryWeight,
        rounded.locationWeight,
        rounded.datetimeWeight,
        rounded.brandColorWeight,
        new Date().toISOString(),
      );

      const pendingMatches = db
        .prepare("SELECT id, lost_item_id, found_item_id FROM potential_matches WHERE status = 'pending'")
        .all() as Array<{ id: string; lost_item_id: string; found_item_id: string }>;
      for (const m of pendingMatches) {
        const lRow = db.prepare('SELECT * FROM lost_items WHERE id = ?').get(m.lost_item_id) as Record<
          string,
          unknown
        >;
        const fRow = db.prepare('SELECT * FROM found_items WHERE id = ?').get(m.found_item_id) as Record<
          string,
          unknown
        >;
        if (lRow && fRow) {
          const score = computeWeightedMatchScore(rowToLostItem(lRow), rowToFoundItem(fRow), rounded);
          db.prepare('UPDATE potential_matches SET overall_score = ?, explanation = ? WHERE id = ?').run(
            score.overallScore,
            score.explanation,
            m.id,
          );
        }
      }

      db.prepare(`
        INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details_json, created_at)
        VALUES (?, ?, 'admin', 'MATCHING_WEIGHTS_UPDATED', 'matching_config', '1', ?, ?)
      `).run(
        `audit-${crypto.randomUUID().slice(0, 8)}`,
        req.user!.id,
        JSON.stringify(rounded),
        new Date().toISOString(),
      );

      res.json({ weights: rounded });
    } catch (err) {
      console.error('Update weights error:', err);
      res.status(500).json({ error: 'Unable to update matching weights.' });
    }
  });

  app.patch('/api/admin/items/:type/:id/status', requireAdmin, (req: AuthRequest, res) => {
    const type = req.params.type;
    const id = String(req.params.id);
    const status = String(req.body?.status ?? '');
    const allowed = ['open', 'matched', 'in_verification', 'recovered', 'archived'];
    if (!allowed.includes(status)) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const table = type === 'lost' ? 'lost_items' : type === 'found' ? 'found_items' : null;
    if (!table) {
      res.status(400).json({ error: 'Invalid item type.' });
      return;
    }
    db.prepare(`UPDATE ${table} SET status = ? WHERE id = ?`).run(status, id);
    db.prepare(`
      INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details_json, created_at)
      VALUES (?, ?, 'admin', 'ITEM_STATUS_UPDATED', ?, ?, ?, ?)
    `).run(
      `audit-${crypto.randomUUID().slice(0, 8)}`,
      req.user!.id,
      `${type}_item`,
      id,
      JSON.stringify({ status }),
      new Date().toISOString(),
    );
    res.json({ ok: true, status });
  });

  app.patch('/api/admin/users/:id/role', requireAdmin, (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const role = req.body?.role === 'admin' ? 'admin' : 'user';
    if (id === req.user!.id && role !== 'admin') {
      res.status(400).json({ error: 'Cannot remove your own admin privileges.' });
      return;
    }
    db.prepare('UPDATE profiles SET role = ? WHERE id = ?').run(role, id);
    db.prepare(`
      INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details_json, created_at)
      VALUES (?, ?, 'admin', 'USER_ROLE_UPDATED', 'profile', ?, ?, ?)
    `).run(
      `audit-${crypto.randomUUID().slice(0, 8)}`,
      req.user!.id,
      id,
      JSON.stringify({ role }),
      new Date().toISOString(),
    );
    res.json({ ok: true, role });
  });

  return app;
}
