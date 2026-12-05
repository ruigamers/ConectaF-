import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DB_PATH = path.resolve(DATA_DIR, 'conectafe.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function hasColumn(table: string, column: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return cols.some((c) => c.name === column);
}

function addColumnIfMissing(table: string, column: string, definition: string): void {
  if (!hasColumn(table, column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      displayName TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      passwordHash TEXT,
      googleSub TEXT UNIQUE,
      avatarUrl TEXT NOT NULL DEFAULT '',
      bannerUrl TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      inviteCode TEXT NOT NULL UNIQUE,
      recoveryCodeHash TEXT,
      role TEXT NOT NULL DEFAULT 'user',
      isBanned INTEGER NOT NULL DEFAULT 0,
      selectedTheme TEXT NOT NULL DEFAULT 'original',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      expiresAt TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS friendships (
      id TEXT PRIMARY KEY,
      requesterId TEXT NOT NULL,
      addresseeId TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending', 'accepted', 'declined')),
      createdAt TEXT NOT NULL,
      UNIQUE(requesterId, addresseeId),
      FOREIGN KEY (requesterId) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (addresseeId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS followers (
      followerId TEXT NOT NULL,
      followingId TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      PRIMARY KEY (followerId, followingId),
      FOREIGN KEY (followerId) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (followingId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      avatarUrl TEXT NOT NULL DEFAULT '',
      bannerUrl TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public', 'private')),
      meetingDay TEXT NOT NULL DEFAULT 'Sábado',
      meetingTime TEXT NOT NULL DEFAULT '19:30',
      creatorId TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (creatorId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS channel_members (
      channelId TEXT NOT NULL,
      userId TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('admin', 'member')),
      participatesInRoulette INTEGER NOT NULL DEFAULT 1,
      joinedAt TEXT NOT NULL,
      PRIMARY KEY (channelId, userId),
      FOREIGN KEY (channelId) REFERENCES channels(id) ON DELETE CASCADE,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS channel_invites (
      id TEXT PRIMARY KEY,
      channelId TEXT NOT NULL,
      inviterId TEXT NOT NULL,
      inviteeId TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'declined')),
      createdAt TEXT NOT NULL,
      UNIQUE(channelId, inviteeId),
      FOREIGN KEY (channelId) REFERENCES channels(id) ON DELETE CASCADE,
      FOREIGN KEY (inviterId) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (inviteeId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS channel_devotional_schedule (
      id TEXT PRIMARY KEY,
      channelId TEXT NOT NULL,
      weekStartDate TEXT NOT NULL,
      scheduledTime TEXT NOT NULL DEFAULT '19:00',
      leaderUserId TEXT NOT NULL,
      assignedById TEXT NOT NULL,
      theme TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'completed')),
      remindedDay INTEGER NOT NULL DEFAULT 0,
      remindedHour INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      UNIQUE(channelId, weekStartDate),
      FOREIGN KEY (channelId) REFERENCES channels(id) ON DELETE CASCADE,
      FOREIGN KEY (leaderUserId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      authorId TEXT NOT NULL,
      channelId TEXT,
      type TEXT NOT NULL CHECK(type IN ('post', 'devotional', 'testimony')),
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      verseRef TEXT NOT NULL DEFAULT '',
      musicSuggestionsJson TEXT NOT NULL DEFAULT '[]',
      imageUrl TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public', 'friends', 'channel', 'draft')),
      status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published', 'draft')),
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      FOREIGN KEY (authorId) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (channelId) REFERENCES channels(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS post_likes (
      postId TEXT NOT NULL,
      userId TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      PRIMARY KEY (postId, userId),
      FOREIGN KEY (postId) REFERENCES posts(id) ON DELETE CASCADE,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS post_comments (
      id TEXT PRIMARY KEY,
      postId TEXT NOT NULL,
      authorId TEXT NOT NULL,
      content TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (postId) REFERENCES posts(id) ON DELETE CASCADE,
      FOREIGN KEY (authorId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      userAId TEXT NOT NULL,
      userBId TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('active', 'pending', 'declined')),
      initiatedBy TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      UNIQUE(userAId, userBId),
      FOREIGN KEY (userAId) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (userBId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversationId TEXT NOT NULL,
      senderId TEXT NOT NULL,
      content TEXT NOT NULL,
      attachmentType TEXT,
      attachmentId TEXT,
      attachmentUrl TEXT,
      readAt TEXT,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (conversationId) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (senderId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS videos (
      id TEXT PRIMARY KEY,
      ownerId TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      thumbnailUrl TEXT NOT NULL DEFAULT '',
      videoFileName TEXT NOT NULL,
      mimeType TEXT NOT NULL DEFAULT 'video/mp4',
      category TEXT NOT NULL DEFAULT 'Ensino Bíblico',
      ageRating TEXT NOT NULL DEFAULT 'Livre',
      visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public', 'private', 'unlisted', 'draft')),
      unlistedToken TEXT,
      chaptersJson TEXT NOT NULL DEFAULT '[]',
      transcript TEXT NOT NULL DEFAULT '',
      christianCheckStatus TEXT NOT NULL DEFAULT 'approved' CHECK(christianCheckStatus IN ('approved', 'rejected', 'review_requested')),
      christianCheckNote TEXT NOT NULL DEFAULT '',
      viewsCount INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (ownerId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS playlists (
      id TEXT PRIMARY KEY,
      ownerId TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public', 'private', 'unlisted')),
      createdAt TEXT NOT NULL,
      FOREIGN KEY (ownerId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS playlist_items (
      id TEXT PRIMARY KEY,
      playlistId TEXT NOT NULL,
      videoId TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      UNIQUE(playlistId, videoId),
      FOREIGN KEY (playlistId) REFERENCES playlists(id) ON DELETE CASCADE,
      FOREIGN KEY (videoId) REFERENCES videos(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY,
      roomCode TEXT NOT NULL UNIQUE,
      hostId TEXT NOT NULL,
      channelId TEXT,
      callType TEXT NOT NULL CHECK(callType IN ('audio', 'video')),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'ended')),
      createdAt TEXT NOT NULL,
      endedAt TEXT,
      FOREIGN KEY (hostId) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (channelId) REFERENCES channels(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS call_participants (
      callId TEXT NOT NULL,
      userId TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('invited', 'joined', 'declined', 'left')),
      joinedAt TEXT,
      PRIMARY KEY (callId, userId),
      FOREIGN KEY (callId) REFERENCES calls(id) ON DELETE CASCADE,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS recordings (
      id TEXT PRIMARY KEY,
      callId TEXT,
      channelId TEXT,
      channelName TEXT NOT NULL DEFAULT '',
      ownerId TEXT NOT NULL,
      title TEXT NOT NULL,
      mediaType TEXT NOT NULL CHECK(mediaType IN ('audio', 'video')),
      fileName TEXT NOT NULL,
      mimeType TEXT NOT NULL DEFAULT 'video/webm',
      durationSec INTEGER NOT NULL DEFAULT 0,
      visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private', 'public')),
      authorizedByJson TEXT NOT NULL DEFAULT '[]',
      participantIdsJson TEXT NOT NULL DEFAULT '[]',
      shareToken TEXT,
      transcript TEXT NOT NULL DEFAULT '',
      aiSummaryJson TEXT,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (ownerId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ebooks (
      id TEXT PRIMARY KEY,
      authorId TEXT NOT NULL,
      authorName TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Devocional',
      coverUrl TEXT NOT NULL DEFAULT '',
      logoUrl TEXT NOT NULL DEFAULT '',
      headerText TEXT NOT NULL DEFAULT '',
      footerText TEXT NOT NULL DEFAULT '',
      chaptersJson TEXT NOT NULL DEFAULT '[]',
      pagesJson TEXT NOT NULL DEFAULT '[]',
      sourcePdfFileName TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public', 'private', 'draft')),
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      FOREIGN KEY (authorId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bible_notes (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      book TEXT NOT NULL,
      chapter INTEGER NOT NULL,
      verse INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      highlightColor TEXT NOT NULL DEFAULT 'gold',
      createdAt TEXT NOT NULL,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS achievements (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      channelId TEXT,
      channelName TEXT NOT NULL DEFAULT '',
      progress INTEGER NOT NULL DEFAULT 1,
      target INTEGER NOT NULL DEFAULT 1,
      earnedAt TEXT NOT NULL,
      UNIQUE(userId, type),
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      linkType TEXT NOT NULL DEFAULT '',
      linkId TEXT NOT NULL DEFAULT '',
      isRead INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notification_preferences (
      userId TEXT PRIMARY KEY,
      calls INTEGER NOT NULL DEFAULT 1,
      channels INTEGER NOT NULL DEFAULT 1,
      friends INTEGER NOT NULL DEFAULT 1,
      messages INTEGER NOT NULL DEFAULT 1,
      devotionals INTEGER NOT NULL DEFAULT 1,
      pushEnabled INTEGER NOT NULL DEFAULT 1,
      updatedAt TEXT NOT NULL,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporterId TEXT NOT NULL,
      targetType TEXT NOT NULL CHECK(targetType IN ('post', 'video', 'channel', 'user')),
      targetId TEXT NOT NULL,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'resolved', 'dismissed')),
      reviewedBy TEXT,
      reviewedAt TEXT,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (reporterId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id TEXT PRIMARY KEY,
      adminId TEXT NOT NULL,
      action TEXT NOT NULL,
      targetType TEXT NOT NULL,
      targetId TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL,
      FOREIGN KEY (adminId) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // Safe incremental column migrations for existing databases
  addColumnIfMissing('users', 'role', `TEXT NOT NULL DEFAULT 'user'`);
  addColumnIfMissing('users', 'isBanned', `INTEGER NOT NULL DEFAULT 0`);
  addColumnIfMissing('users', 'selectedTheme', `TEXT NOT NULL DEFAULT 'original'`);

  addColumnIfMissing('channels', 'visibility', `TEXT NOT NULL DEFAULT 'public'`);
  addColumnIfMissing('channels', 'meetingDay', `TEXT NOT NULL DEFAULT 'Sábado'`);
  addColumnIfMissing('channels', 'meetingTime', `TEXT NOT NULL DEFAULT '19:30'`);

  addColumnIfMissing('channel_devotional_schedule', 'scheduledTime', `TEXT NOT NULL DEFAULT '19:00'`);
  addColumnIfMissing('channel_devotional_schedule', 'remindedDay', `INTEGER NOT NULL DEFAULT 0`);
  addColumnIfMissing('channel_devotional_schedule', 'remindedHour', `INTEGER NOT NULL DEFAULT 0`);

  addColumnIfMissing('achievements', 'progress', `INTEGER NOT NULL DEFAULT 1`);
  addColumnIfMissing('achievements', 'target', `INTEGER NOT NULL DEFAULT 1`);

  // Ensure UNIQUE(userId, type) index on achievements safely
  db.exec(`
    DELETE FROM achievements
    WHERE rowid NOT IN (
      SELECT MIN(rowid) FROM achievements GROUP BY userId, type
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_achievements_user_type ON achievements(userId, type);
  `);

  // Migrate ebooks table if older CHECK constraint lacks 'private' or new columns
  if (!hasColumn('ebooks', 'pagesJson')) {
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE ebooks_v2 (
        id TEXT PRIMARY KEY,
        authorId TEXT NOT NULL,
        authorName TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'Devocional',
        coverUrl TEXT NOT NULL DEFAULT '',
        logoUrl TEXT NOT NULL DEFAULT '',
        headerText TEXT NOT NULL DEFAULT '',
        footerText TEXT NOT NULL DEFAULT '',
        chaptersJson TEXT NOT NULL DEFAULT '[]',
        pagesJson TEXT NOT NULL DEFAULT '[]',
        sourcePdfFileName TEXT NOT NULL DEFAULT '',
        visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public', 'private', 'draft')),
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL,
        FOREIGN KEY (authorId) REFERENCES users(id) ON DELETE CASCADE
      );
      INSERT INTO ebooks_v2 (id, authorId, title, subtitle, description, coverUrl, chaptersJson, visibility, createdAt, updatedAt)
      SELECT id, authorId, title, subtitle, description, coverUrl, chaptersJson, visibility, createdAt, updatedAt FROM ebooks;
      DROP TABLE ebooks;
      ALTER TABLE ebooks_v2 RENAME TO ebooks;
    `);
    db.pragma('foreign_keys = ON');
  } else {
    addColumnIfMissing('ebooks', 'authorName', `TEXT NOT NULL DEFAULT ''`);
    addColumnIfMissing('ebooks', 'category', `TEXT NOT NULL DEFAULT 'Devocional'`);
    addColumnIfMissing('ebooks', 'logoUrl', `TEXT NOT NULL DEFAULT ''`);
    addColumnIfMissing('ebooks', 'headerText', `TEXT NOT NULL DEFAULT ''`);
    addColumnIfMissing('ebooks', 'footerText', `TEXT NOT NULL DEFAULT ''`);
    addColumnIfMissing('ebooks', 'sourcePdfFileName', `TEXT NOT NULL DEFAULT ''`);
  }

  // Remove any previously auto-seeded fake demo records while keeping real user data intact
  cleanupAutoSeededDemoRows();
}

function cleanupAutoSeededDemoRows(): void {
  const demoUserIds = ['usr_lucas_fe', 'usr_mariana_louvor', 'usr_pr_daniel'];
  const placeholders = demoUserIds.map(() => '?').join(',');
  db.prepare(`DELETE FROM users WHERE id IN (${placeholders})`).run(...demoUserIds);
  db.prepare(`DELETE FROM channels WHERE id = ?`).run('chn_juventude_palavra');
  db.prepare(`DELETE FROM posts WHERE id IN ('pst_dev_1', 'pst_test_1', 'pst_post_1')`).run();
  db.prepare(`DELETE FROM ebooks WHERE id = ?`).run('ebk_1');
  db.prepare(`DELETE FROM conversations WHERE id = ?`).run('cnv_lucas_mariana');

  // Remove legacy non-spec achievement types from early builds
  db.prepare(
    `DELETE FROM achievements WHERE type IN ('devotional_leader', 'community_builder', 'ebook_author')`
  ).run();

  // Guarantee the owner email or first registered real user has admin role if no admin exists
  const adminCount = (
    db.prepare(`SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'`).get() as { cnt: number }
  ).cnt;
  if (adminCount === 0) {
    const owner = db
      .prepare(`SELECT id FROM users WHERE LOWER(email) = 'ruigamersoficial@gmail.com' LIMIT 1`)
      .get() as { id: string } | undefined;
    if (owner) {
      db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(owner.id);
    } else {
      const firstUser = db
        .prepare(`SELECT id FROM users ORDER BY createdAt ASC LIMIT 1`)
        .get() as { id: string } | undefined;
      if (firstUser) {
        db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(firstUser.id);
      }
    }
  }
}
