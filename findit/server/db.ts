import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { DEFAULT_MATCHING_WEIGHTS, type MatchingWeights } from '../src/types/domain.ts';

function resolveDataDir(): string {
  if (process.env.VERCEL === '1' || process.env.VERCEL === 'true') {
    return path.join(os.tmpdir(), 'findit-data');
  }
  const localDir = path.resolve(process.cwd(), 'data');
  try {
    fs.mkdirSync(localDir, { recursive: true });
    fs.accessSync(localDir, fs.constants.W_OK);
    return localDir;
  } catch {
    return path.join(os.tmpdir(), 'findit-data');
  }
}

const DATA_DIR = resolveDataDir();
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'findit.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const uploadsDirectory = UPLOAD_DIR;

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function hashPasswordSync(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      campus_unit TEXT NOT NULL DEFAULT 'General Campus',
      phone_masked TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lost_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      brand TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '',
      distinguishing_features TEXT NOT NULL DEFAULT '',
      private_clues TEXT NOT NULL DEFAULT '',
      last_seen_location TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      image_url TEXT,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'matched', 'in_verification', 'recovered', 'archived')),
      ai_extracted_tags_json TEXT NOT NULL DEFAULT '[]',
      embedding_json TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS found_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      brand TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '',
      distinguishing_features TEXT NOT NULL DEFAULT '',
      private_notes TEXT NOT NULL DEFAULT '',
      found_location TEXT NOT NULL,
      found_at TEXT NOT NULL,
      stored_safely INTEGER NOT NULL DEFAULT 1,
      storage_location_hint TEXT NOT NULL DEFAULT '',
      image_urls_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'matched', 'in_verification', 'recovered', 'archived')),
      ai_extracted_tags_json TEXT NOT NULL DEFAULT '[]',
      embedding_json TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS potential_matches (
      id TEXT PRIMARY KEY,
      lost_item_id TEXT NOT NULL REFERENCES lost_items(id) ON DELETE CASCADE,
      found_item_id TEXT NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
      overall_score INTEGER NOT NULL,
      image_score INTEGER NOT NULL,
      description_score INTEGER NOT NULL,
      category_score INTEGER NOT NULL,
      location_score INTEGER NOT NULL,
      datetime_score INTEGER NOT NULL,
      brand_color_score INTEGER NOT NULL,
      matching_characteristics_json TEXT NOT NULL DEFAULT '[]',
      differences_json TEXT NOT NULL DEFAULT '[]',
      explanation TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verification_requested', 'verified', 'rejected', 'flagged')),
      agent_flags_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      UNIQUE(lost_item_id, found_item_id)
    );

    CREATE TABLE IF NOT EXISTS claims (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES potential_matches(id) ON DELETE CASCADE,
      lost_item_id TEXT NOT NULL REFERENCES lost_items(id) ON DELETE CASCADE,
      found_item_id TEXT NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
      claimant_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'questions_pending' CHECK (status IN ('questions_pending', 'submitted', 'ai_passed', 'flagged_for_admin', 'approved', 'rejected', 'recovered')),
      verification_score INTEGER NOT NULL DEFAULT 0,
      is_high_value INTEGER NOT NULL DEFAULT 0,
      admin_notes TEXT,
      reviewed_by TEXT REFERENCES profiles(id),
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verification_questions (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES potential_matches(id) ON DELETE CASCADE,
      claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
      question_text TEXT NOT NULL,
      source_clue_type TEXT NOT NULL,
      expected_hint TEXT NOT NULL,
      is_private INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verification_answers (
      id TEXT PRIMARY KEY,
      question_id TEXT NOT NULL REFERENCES verification_questions(id) ON DELETE CASCADE,
      claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
      claimant_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      answer_text TEXT NOT NULL,
      ai_similarity_score INTEGER NOT NULL DEFAULT 0,
      ai_evaluation_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      related_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recovery_records (
      id TEXT PRIMARY KEY,
      claim_id TEXT NOT NULL UNIQUE REFERENCES claims(id) ON DELETE CASCADE,
      lost_item_id TEXT NOT NULL REFERENCES lost_items(id) ON DELETE CASCADE,
      found_item_id TEXT NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
      handover_location TEXT NOT NULL,
      scheduled_time TEXT NOT NULL,
      claimant_confirmed INTEGER NOT NULL DEFAULT 0,
      finder_confirmed INTEGER NOT NULL DEFAULT 0,
      admin_confirmed INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'awaiting_confirmations', 'completed')),
      completed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS matching_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      image_weight INTEGER NOT NULL,
      description_weight INTEGER NOT NULL,
      category_weight INTEGER NOT NULL,
      location_weight INTEGER NOT NULL,
      datetime_weight INTEGER NOT NULL,
      brand_color_weight INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      trigger_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      step INTEGER NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_lost_items_category ON lost_items(category);
    CREATE INDEX IF NOT EXISTS idx_lost_items_status ON lost_items(status);
    CREATE INDEX IF NOT EXISTS idx_found_items_category ON found_items(category);
    CREATE INDEX IF NOT EXISTS idx_found_items_status ON found_items(status);
    CREATE INDEX IF NOT EXISTS idx_matches_score ON potential_matches(overall_score DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
  `);

  const profileCols = db.prepare('PRAGMA table_info(profiles)').all() as Array<{ name: string }>;
  const colNames = new Set(profileCols.map((c) => c.name));
  if (!colNames.has('firebase_uid')) {
    db.exec('ALTER TABLE profiles ADD COLUMN firebase_uid TEXT;');
  }
  if (!colNames.has('auth_provider')) {
    db.exec("ALTER TABLE profiles ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'email';");
  }
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_firebase_uid ON profiles(firebase_uid) WHERE firebase_uid IS NOT NULL;',
  );

  const configCount = db.prepare('SELECT COUNT(*) as c FROM matching_config').get() as { c: number };
  if (configCount.c === 0) {
    db.prepare(`
      INSERT INTO matching_config (id, image_weight, description_weight, category_weight, location_weight, datetime_weight, brand_color_weight, updated_at)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      DEFAULT_MATCHING_WEIGHTS.imageWeight,
      DEFAULT_MATCHING_WEIGHTS.descriptionWeight,
      DEFAULT_MATCHING_WEIGHTS.categoryWeight,
      DEFAULT_MATCHING_WEIGHTS.locationWeight,
      DEFAULT_MATCHING_WEIGHTS.datetimeWeight,
      DEFAULT_MATCHING_WEIGHTS.brandColorWeight,
      new Date().toISOString(),
    );
  }

  seedDemoData();
}

export function getMatchingWeights(): MatchingWeights {
  const row = db
    .prepare(
      'SELECT image_weight, description_weight, category_weight, location_weight, datetime_weight, brand_color_weight FROM matching_config WHERE id = 1',
    )
    .get() as {
    image_weight: number;
    description_weight: number;
    category_weight: number;
    location_weight: number;
    datetime_weight: number;
    brand_color_weight: number;
  };
  return {
    imageWeight: row.image_weight,
    descriptionWeight: row.description_weight,
    categoryWeight: row.category_weight,
    locationWeight: row.location_weight,
    datetimeWeight: row.datetime_weight,
    brandColorWeight: row.brand_color_weight,
  };
}

function seedDemoData(): void {
  const existing = db.prepare('SELECT COUNT(*) as c FROM profiles').get() as { c: number };
  if (existing.c > 0) return;

  const now = new Date().toISOString();
  const demoStudentHash = hashPasswordSync(crypto.randomBytes(24).toString('hex'));
  const demoFinderHash = hashPasswordSync(crypto.randomBytes(24).toString('hex'));
  const demoAdminHash = hashPasswordSync(crypto.randomBytes(24).toString('hex'));

  // Demo users
  const insertProfile = db.prepare(`
    INSERT INTO profiles (id, email, password_hash, full_name, role, campus_unit, phone_masked, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  insertProfile.run(
    'demo-student-1',
    'alex.rivera@demo.findit.edu',
    demoStudentHash,
    'Alex Rivera (Demo Student)',
    'user',
    'Computer Science Dept',
    '***-***-4821',
    now,
  );
  insertProfile.run(
    'demo-finder-1',
    'maya.chen@demo.findit.edu',
    demoFinderHash,
    'Maya Chen (Demo Finder)',
    'user',
    'Student Union Operations',
    '***-***-9104',
    now,
  );
  insertProfile.run(
    'demo-admin-1',
    'safety.admin@demo.findit.edu',
    demoAdminHash,
    'Jordan Vance (Demo Admin)',
    'admin',
    'Campus Safety & Recovery Desk',
    '***-***-0112',
    now,
  );

  // Seed Lost Items (including Lost college ID card, Lost Bluetooth earbuds, Lost notebook, plus recovered wallet match)
  const insertLost = db.prepare(`
    INSERT INTO lost_items (
      id, user_id, title, category, description, brand, color, distinguishing_features,
      private_clues, last_seen_location, last_seen_at, image_url, status, ai_extracted_tags_json,
      is_demo, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  insertLost.run(
    'lost-demo-idcard',
    'demo-student-1',
    'University Academic Access ID Card on Navy Lanyard',
    'ID Cards',
    'Excelsior University student access card attached to a woven navy blue lanyard with metal lobster clasp.',
    'Excelsior Access',
    'Gray / Navy Blue',
    'Geometric silver pattern on bottom right corner and navy woven strap',
    'Student ID ends in 7391, tiny sticker from Engineering Hackathon 2026 on back magnetic stripe',
    'Engineering Hall Room 204',
    '2026-12-08T10:30:00.000Z',
    '/src/assets/images/demo_id_card_1796884732974.jpg',
    'open',
    JSON.stringify(['id card', 'lanyard', 'navy blue', 'university access', 'clasp']),
    '2026-12-08T11:00:00.000Z',
  );

  insertLost.run(
    'lost-demo-earbuds',
    'demo-student-1',
    'White Wireless Bluetooth Earbuds in Charging Case',
    'Electronics',
    'Matte white wireless Bluetooth earbuds inside compact USB-C charging case. Left on study desk near window.',
    'AudioCore',
    'White',
    'Subtle hairline scratch next to the USB-C charging port on the right side',
    'Bluetooth pairing name is "Alex-Pods-Pro" and tiny blue ink dot inside lid hinge',
    'Main Science Library 2nd Floor',
    '2026-12-08T15:15:00.000Z',
    '/src/assets/images/demo_earbuds_1796884732459.jpg',
    'matched',
    JSON.stringify(['earbuds', 'white', 'bluetooth', 'charging case', 'audiocore']),
    '2026-12-08T15:45:00.000Z',
  );

  insertLost.run(
    'lost-demo-notebook',
    'demo-student-1',
    'Hardcover Dot-Grid Engineering Notebook',
    'Books',
    'A5 slate navy hardcover notebook with elastic closure band containing linear algebra lecture notes and circuit diagrams.',
    'Leuchtturm1917',
    'Dark Navy',
    'Two bookmarks (one gray, one striped) and brass pen loop attached to back cover',
    'First page has handwritten title "EE-302 Signals Lab" and coffee ring on page 14',
    'North Campus Coffee Commons',
    '2026-12-07T17:20:00.000Z',
    null,
    'open',
    JSON.stringify(['notebook', 'hardcover', 'navy', 'lecture notes', 'a5']),
    '2026-12-07T18:00:00.000Z',
  );

  insertLost.run(
    'lost-demo-wallet-recovered',
    'demo-student-1',
    'Black Pebbled Leather Bifold Wallet',
    'Wallets',
    'Minimalist black pebbled leather bifold wallet with embossed corner mark.',
    'Valor',
    'Black',
    'Embossed logo on bottom right corner and stitched interior card slots',
    'Contains green metro pass and library receipt dated Dec 2',
    'Student Union Atrium',
    '2026-12-03T13:10:00.000Z',
    '/src/assets/images/demo_black_wallet_1796884732901.jpg',
    'recovered',
    JSON.stringify(['wallet', 'black', 'leather', 'bifold', 'valor']),
    '2026-12-03T14:00:00.000Z',
  );

  // Seed Found Items (Found black wallet, Found blue backpack, Found smartwatch, plus Found earbuds counterpart)
  const insertFound = db.prepare(`
    INSERT INTO found_items (
      id, user_id, title, category, description, brand, color, distinguishing_features,
      private_notes, found_location, found_at, stored_safely, storage_location_hint,
      image_urls_json, status, ai_extracted_tags_json, is_demo, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  insertFound.run(
    'found-demo-wallet',
    'demo-finder-1',
    'Black Leather Bifold Wallet',
    'Wallets',
    'Found a sleek black pebbled leather bifold wallet near the Student Union main entrance bench.',
    'Valor',
    'Black',
    'Embossed corner mark and 6 card sleeves',
    'Inside holds a green metro transit card and a library receipt from Dec 2',
    'Student Union Main Atrium Bench',
    '2026-12-03T14:05:00.000Z',
    1,
    'Campus Safety Desk Vault Shelf A2',
    JSON.stringify(['/src/assets/images/demo_black_wallet_1796884732901.jpg']),
    'recovered',
    JSON.stringify(['wallet', 'black', 'leather', 'bifold', 'valor']),
    '2026-12-03T14:20:00.000Z',
  );

  insertFound.run(
    'found-demo-backpack',
    'demo-finder-1',
    'Structured Navy Blue Commuter Backpack',
    'Bags',
    'Deep navy blue nylon commuter backpack with matte black waterproof zippers left beside bike rack.',
    'Aer',
    'Navy Blue',
    'Vertical front pocket zipper and padded top grab handle',
    'Front zip pocket holds a silver graphing calculator and red umbrella',
    'West Transit Shuttle Stop',
    '2026-12-08T18:10:00.000Z',
    1,
    'Student Union Lost & Found Locker 4',
    JSON.stringify(['/src/assets/images/demo_blue_backpack_1796884733674.jpg']),
    'open',
    JSON.stringify(['backpack', 'navy blue', 'commuter', 'zipper', 'bag']),
    '2026-12-08T18:30:00.000Z',
  );

  insertFound.run(
    'found-demo-smartwatch',
    'demo-finder-1',
    'Dark Slate Aluminum Smartwatch with Black Strap',
    'Electronics',
    'Modern dark gray aluminum smartwatch with black sport strap found on locker room bench.',
    'ApexWatch',
    'Dark Slate / Black',
    'Red ring accent around digital crown and curved glass bezel',
    'Lock screen displays a mountain peak wallpaper and step goal of 10,000',
    'Recreation Center Men Locker Bench',
    '2026-12-09T09:15:00.000Z',
    1,
    'Campus Safety Electronics Safe Drawer 1',
    JSON.stringify(['/src/assets/images/demo_smartwatch_1796884732973.jpg']),
    'open',
    JSON.stringify(['smartwatch', 'dark slate', 'watch', 'black strap', 'electronics']),
    '2026-12-09T09:40:00.000Z',
  );

  insertFound.run(
    'found-demo-earbuds',
    'demo-finder-1',
    'White Bluetooth Wireless Earbuds in Case',
    'Electronics',
    'Picked up matte white wireless Bluetooth earbuds inside charging case on 2nd floor study desk.',
    'AudioCore',
    'Matte White',
    'Small scuff near USB-C charging port and blue mark inside lid',
    'Device pairs as "Alex-Pods-Pro" and has a faint blue ink dot inside lid hinge',
    'Science Library 2nd Floor Quiet Study',
    '2026-12-08T16:40:00.000Z',
    1,
    'Campus Safety Desk Electronics Tray 3',
    JSON.stringify(['/src/assets/images/demo_earbuds_1796884732459.jpg']),
    'matched',
    JSON.stringify(['earbuds', 'white', 'bluetooth', 'charging case', 'audiocore']),
    '2026-12-08T17:00:00.000Z',
  );

  // Seed Potential Match for Earbuds (ready for Verification demo!)
  db.prepare(`
    INSERT INTO potential_matches (
      id, lost_item_id, found_item_id, overall_score, image_score, description_score,
      category_score, location_score, datetime_score, brand_color_score,
      matching_characteristics_json, differences_json, explanation, status, agent_flags_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'match-demo-earbuds',
    'lost-demo-earbuds',
    'found-demo-earbuds',
    91,
    92,
    88,
    100,
    90,
    95,
    92,
    JSON.stringify([
      'Exact category match (Electronics)',
      'Matching brand/color attributes (White / AudioCore)',
      'Close campus location proximity (Main Science Library 2nd Floor / Science Library 2nd Floor Quiet Study)',
      'Consistent timeline between last-seen and found timestamps',
      'High semantic overlap in item descriptions and visual tags',
    ]),
    JSON.stringify([]),
    'Weighted AI ranking score of 91% across visual features, semantics, category, location, and timeline. Ranking indicator only — private ownership verification is required.',
    'pending',
    JSON.stringify(['High-value category (Electronics) — Admin sign-off required before handover']),
    '2026-12-08T17:01:00.000Z',
  );

  // Seed Recovered Match + Claim + Recovery Record for Black Wallet (for landing page "Recent recovered items" & KPIs)
  db.prepare(`
    INSERT INTO potential_matches (
      id, lost_item_id, found_item_id, overall_score, image_score, description_score,
      category_score, location_score, datetime_score, brand_color_score,
      matching_characteristics_json, differences_json, explanation, status, agent_flags_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'match-demo-wallet',
    'lost-demo-wallet-recovered',
    'found-demo-wallet',
    94,
    95,
    92,
    100,
    95,
    96,
    95,
    JSON.stringify([
      'Exact category match (Wallets)',
      'Matching brand/color attributes (Black / Valor)',
      'Close campus location proximity (Student Union Atrium)',
    ]),
    JSON.stringify([]),
    'Weighted AI ranking score of 94%. Verified and returned to owner.',
    'verified',
    JSON.stringify([]),
    '2026-12-03T14:25:00.000Z',
  );

  db.prepare(`
    INSERT INTO claims (
      id, match_id, lost_item_id, found_item_id, claimant_id, status,
      verification_score, is_high_value, admin_notes, reviewed_by, reviewed_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'claim-demo-wallet',
    'match-demo-wallet',
    'lost-demo-wallet-recovered',
    'found-demo-wallet',
    'demo-student-1',
    'recovered',
    96,
    1,
    'Claimant accurately identified metro transit card color and library receipt date. Handover verified with Campus ID.',
    'demo-admin-1',
    '2026-12-03T16:15:00.000Z',
    '2026-12-03T15:00:00.000Z',
  );

  db.prepare(`
    INSERT INTO recovery_records (
      id, claim_id, lost_item_id, found_item_id, handover_location, scheduled_time,
      claimant_confirmed, finder_confirmed, admin_confirmed, status, completed_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, 1, 1, 'completed', ?, ?)
  `).run(
    'recovery-demo-wallet',
    'claim-demo-wallet',
    'lost-demo-wallet-recovered',
    'found-demo-wallet',
    'Student Union Safety Desk — Room 104',
    '2026-12-03T16:45:00.000Z',
    '2026-12-03T16:52:00.000Z',
    '2026-12-03T16:20:00.000Z',
  );

  // Additional completed historical demo recoveries to balance the 3-column showcase
  insertLost.run(
    'lost-demo-lanyard-rec',
    'demo-student-1',
    'Campus Library Study Keycard & Brass Tag',
    'Keys',
    'Brass key tag and study room card recovered after verification.',
    'Excelsior',
    'Brass / Navy',
    'Stamped room tag',
    'Engraved room 3B',
    'Science Library Atrium',
    '2026-12-01T11:00:00.000Z',
    '/src/assets/images/demo_id_card_1796884732974.jpg',
    'recovered',
    JSON.stringify(['keys', 'brass', 'card', 'recovered']),
    '2026-12-01T11:20:00.000Z',
  );
  insertFound.run(
    'found-demo-lanyard-rec',
    'demo-finder-1',
    'Campus Library Keycard on Lanyard',
    'Keys',
    'Returned to Science Library welcome desk.',
    'Excelsior',
    'Navy',
    'Brass tag',
    'Room 3B tag',
    'Science Library Atrium',
    '2026-12-01T11:45:00.000Z',
    1,
    'Science Library Desk',
    JSON.stringify(['/src/assets/images/demo_id_card_1796884732974.jpg']),
    'recovered',
    JSON.stringify(['keys', 'lanyard']),
    '2026-12-01T11:50:00.000Z',
  );
  db.prepare(`
    INSERT INTO potential_matches (
      id, lost_item_id, found_item_id, overall_score, image_score, description_score,
      category_score, location_score, datetime_score, brand_color_score,
      matching_characteristics_json, differences_json, explanation, status, agent_flags_json, created_at
    ) VALUES (?, ?, ?, 92, 90, 90, 100, 95, 95, 90, '["Exact category match"]', '[]', 'Verified historical demo match.', 'verified', '[]', ?)
  `).run('match-demo-lanyard-rec', 'lost-demo-lanyard-rec', 'found-demo-lanyard-rec', '2026-12-01T12:00:00.000Z');
  db.prepare(`
    INSERT INTO claims (
      id, match_id, lost_item_id, found_item_id, claimant_id, status,
      verification_score, is_high_value, admin_notes, reviewed_by, reviewed_at, created_at
    ) VALUES (?, ?, ?, ?, 'demo-student-1', 'recovered', 94, 0, 'Verified engraved room tag.', 'demo-admin-1', ?, ?)
  `).run('claim-demo-lanyard-rec', 'match-demo-lanyard-rec', 'lost-demo-lanyard-rec', 'found-demo-lanyard-rec', '2026-12-01T14:00:00.000Z', '2026-12-01T13:30:00.000Z');
  db.prepare(`
    INSERT INTO recovery_records (
      id, claim_id, lost_item_id, found_item_id, handover_location, scheduled_time,
      claimant_confirmed, finder_confirmed, admin_confirmed, status, completed_at, created_at
    ) VALUES (?, ?, ?, ?, 'Science Library Welcome Desk', ?, 1, 1, 1, 'completed', ?, ?)
  `).run('recovery-demo-lanyard', 'claim-demo-lanyard-rec', 'lost-demo-lanyard-rec', 'found-demo-lanyard-rec', '2026-12-01T14:15:00.000Z', '2026-12-01T14:20:00.000Z', '2026-12-01T14:05:00.000Z');

  insertLost.run(
    'lost-demo-watch-rec',
    'demo-student-1',
    'Anodized Slate Fitness Watch',
    'Accessories',
    'Dark aluminum fitness watch recovered with verified lock-screen PIN check.',
    'ApexWatch',
    'Dark Slate',
    'Red crown ring',
    'Mountain wallpaper',
    'Recreation Center Track',
    '2026-12-02T08:30:00.000Z',
    '/src/assets/images/demo_smartwatch_1796884732973.jpg',
    'recovered',
    JSON.stringify(['watch', 'slate', 'recovered']),
    '2026-12-02T09:00:00.000Z',
  );
  insertFound.run(
    'found-demo-watch-rec',
    'demo-finder-1',
    'Dark Aluminum Watch',
    'Accessories',
    'Turned into Recreation Center Front Desk.',
    'ApexWatch',
    'Dark Slate',
    'Red crown accent',
    'Mountain wallpaper',
    'Recreation Center Track',
    '2026-12-02T09:15:00.000Z',
    1,
    'Rec Center Desk',
    JSON.stringify(['/src/assets/images/demo_smartwatch_1796884732973.jpg']),
    'recovered',
    JSON.stringify(['watch', 'slate']),
    '2026-12-02T09:20:00.000Z',
  );
  db.prepare(`
    INSERT INTO potential_matches (
      id, lost_item_id, found_item_id, overall_score, image_score, description_score,
      category_score, location_score, datetime_score, brand_color_score,
      matching_characteristics_json, differences_json, explanation, status, agent_flags_json, created_at
    ) VALUES (?, ?, ?, 95, 96, 92, 100, 95, 95, 94, '["Exact brand and color match"]', '[]', 'Verified historical demo match.', 'verified', '[]', ?)
  `).run('match-demo-watch-rec', 'lost-demo-watch-rec', 'found-demo-watch-rec', '2026-12-02T09:25:00.000Z');
  db.prepare(`
    INSERT INTO claims (
      id, match_id, lost_item_id, found_item_id, claimant_id, status,
      verification_score, is_high_value, admin_notes, reviewed_by, reviewed_at, created_at
    ) VALUES (?, ?, ?, ?, 'demo-student-1', 'recovered', 95, 1, 'Verified watch wallpaper and crown detail.', 'demo-admin-1', ?, ?)
  `).run('claim-demo-watch-rec', 'match-demo-watch-rec', 'lost-demo-watch-rec', 'found-demo-watch-rec', '2026-12-02T11:00:00.000Z', '2026-12-02T10:30:00.000Z');
  db.prepare(`
    INSERT INTO recovery_records (
      id, claim_id, lost_item_id, found_item_id, handover_location, scheduled_time,
      claimant_confirmed, finder_confirmed, admin_confirmed, status, completed_at, created_at
    ) VALUES (?, ?, ?, ?, 'Recreation Center Front Desk', ?, 1, 1, 1, 'completed', ?, ?)
  `).run('recovery-demo-watch', 'claim-demo-watch-rec', 'lost-demo-watch-rec', 'found-demo-watch-rec', '2026-12-02T11:15:00.000Z', '2026-12-02T11:25:00.000Z', '2026-12-02T11:05:00.000Z');

  // Seed Notifications for demo student & demo admin
  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, user_id, type, title, message, related_id, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertNotif.run(
    'notif-1',
    'demo-student-1',
    'match_alert',
    'Potential AI Match Found (91%)',
    'A found item ("White Bluetooth Wireless Earbuds in Case") closely matches your lost earbuds report at Science Library. Request ownership verification to proceed.',
    'match-demo-earbuds',
    0,
    '2026-12-08T17:02:00.000Z',
  );
  insertNotif.run(
    'notif-2',
    'demo-student-1',
    'recovery_update',
    'Item Successfully Recovered',
    'Your Black Pebbled Leather Bifold Wallet handover was confirmed at Student Union Safety Desk — Room 104.',
    'recovery-demo-wallet',
    1,
    '2026-12-03T16:53:00.000Z',
  );
  insertNotif.run(
    'notif-3',
    'demo-admin-1',
    'admin_flag',
    'High-Value Match Queued',
    'High-value Electronics match (AudioCore Earbuds, 91% score) identified between Demo Student and Demo Finder. Awaiting verification submission.',
    'match-demo-earbuds',
    0,
    '2026-12-08T17:02:00.000Z',
  );

  // Seed Audit Log & Agent Runs
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'audit-demo-1',
    'demo-admin-1',
    'admin',
    'CLAIM_APPROVED_AND_RECOVERED',
    'claim',
    'claim-demo-wallet',
    JSON.stringify({ score: 96, handoverLocation: 'Student Union Safety Desk — Room 104' }),
    '2026-12-03T16:52:00.000Z',
  );

  const insertAgentRun = db.prepare(`
    INSERT INTO agent_runs (id, trigger_type, target_id, agent_name, step, status, summary, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertAgentRun.run('ar-1', 'found_report', 'found-demo-earbuds', 'Report Analysis Agent', 1, 'completed', 'Extracted 5 visual & semantic tags (AudioCore, Matte White, USB-C scuff) and flagged high-value Electronics category.', '2026-12-08T17:00:10.000Z');
  insertAgentRun.run('ar-2', 'found_report', 'found-demo-earbuds', 'Matching Agent', 2, 'completed', 'Evaluated 3 open lost reports; identified 91% match with lost-demo-earbuds.', '2026-12-08T17:00:40.000Z');
  insertAgentRun.run('ar-3', 'found_report', 'found-demo-earbuds', 'Notification Agent', 4, 'completed', 'Dispatched match alert to report owner Alex Rivera (Demo Student).', '2026-12-08T17:01:05.000Z');
  insertAgentRun.run('ar-4', 'found_report', 'found-demo-earbuds', 'Admin Review Agent', 6, 'flagged', 'Marked Electronics match for mandatory human coordinator approval prior to handover.', '2026-12-08T17:01:20.000Z');
}
