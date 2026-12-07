
import { postgres } from './postgres';

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  "displayName" TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  "passwordHash" TEXT,
  "googleSub" TEXT UNIQUE,
  "avatarUrl" TEXT NOT NULL DEFAULT '',
  "bannerUrl" TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  "inviteCode" TEXT NOT NULL UNIQUE,
  "recoveryCodeHash" TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  "isBanned" INTEGER NOT NULL DEFAULT 0,
  "selectedTheme" TEXT NOT NULL DEFAULT 'original',
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "expiresAt" TEXT NOT NULL,
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS friendships (
  id TEXT PRIMARY KEY,
  "requesterId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "addresseeId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('pending', 'accepted', 'declined')),
  "createdAt" TEXT NOT NULL,
  UNIQUE("requesterId", "addresseeId")
);

CREATE TABLE IF NOT EXISTS followers (
  "followerId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "followingId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "createdAt" TEXT NOT NULL,
  PRIMARY KEY ("followerId", "followingId")
);

CREATE TABLE IF NOT EXISTS channels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  "avatarUrl" TEXT NOT NULL DEFAULT '',
  "bannerUrl" TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public'
    CHECK(visibility IN ('public', 'private')),
  "meetingDay" TEXT NOT NULL DEFAULT 'Sábado',
  "meetingTime" TEXT NOT NULL DEFAULT '19:30',
  "creatorId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS channel_members (
  "channelId" TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member'
    CHECK(role IN ('admin', 'member')),
  "participatesInRoulette" INTEGER NOT NULL DEFAULT 1,
  "joinedAt" TEXT NOT NULL,
  PRIMARY KEY ("channelId", "userId")
);

CREATE TABLE IF NOT EXISTS channel_invites (
  id TEXT PRIMARY KEY,
  "channelId" TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  "inviterId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "inviteeId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending', 'accepted', 'declined')),
  "createdAt" TEXT NOT NULL,
  UNIQUE("channelId", "inviteeId")
);

CREATE TABLE IF NOT EXISTS channel_devotional_schedule (
  id TEXT PRIMARY KEY,
  "channelId" TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  "weekStartDate" TEXT NOT NULL,
  "scheduledTime" TEXT NOT NULL DEFAULT '19:00',
  "leaderUserId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "assignedById" TEXT NOT NULL,
  theme TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK(status IN ('scheduled', 'completed')),
  "remindedDay" INTEGER NOT NULL DEFAULT 0,
  "remindedHour" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TEXT NOT NULL,
  UNIQUE("channelId", "weekStartDate")
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  "authorId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "channelId" TEXT REFERENCES channels(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK(type IN ('post', 'devotional', 'testimony')),
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  "verseRef" TEXT NOT NULL DEFAULT '',
  "musicSuggestionsJson" TEXT NOT NULL DEFAULT '[]',
  "imageUrl" TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public'
    CHECK(visibility IN ('public', 'friends', 'channel', 'draft')),
  status TEXT NOT NULL DEFAULT 'published'
    CHECK(status IN ('published', 'draft')),
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS post_likes (
  "postId" TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "createdAt" TEXT NOT NULL,
  PRIMARY KEY ("postId", "userId")
);

CREATE TABLE IF NOT EXISTS post_comments (
  id TEXT PRIMARY KEY,
  "postId" TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  "authorId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  "userAId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "userBId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('active', 'pending', 'declined')),
  "initiatedBy" TEXT NOT NULL,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL,
  UNIQUE("userAId", "userBId")
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  "conversationId" TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  "senderId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  "attachmentType" TEXT,
  "attachmentId" TEXT,
  "attachmentUrl" TEXT,
  "readAt" TEXT,
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  "thumbnailUrl" TEXT NOT NULL DEFAULT '',
  "videoFileName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL DEFAULT 'video/mp4',
  category TEXT NOT NULL DEFAULT 'Ensino Bíblico',
  "ageRating" TEXT NOT NULL DEFAULT 'Livre',
  visibility TEXT NOT NULL DEFAULT 'public'
    CHECK(visibility IN ('public', 'private', 'unlisted', 'draft')),
  "unlistedToken" TEXT,
  "chaptersJson" TEXT NOT NULL DEFAULT '[]',
  transcript TEXT NOT NULL DEFAULT '',
  "christianCheckStatus" TEXT NOT NULL DEFAULT 'approved'
    CHECK("christianCheckStatus" IN ('approved', 'rejected', 'review_requested')),
  "christianCheckNote" TEXT NOT NULL DEFAULT '',
  "viewsCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS playlists (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public'
    CHECK(visibility IN ('public', 'private', 'unlisted')),
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS playlist_items (
  id TEXT PRIMARY KEY,
  "playlistId" TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  "videoId" TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  UNIQUE("playlistId", "videoId")
);

CREATE TABLE IF NOT EXISTS calls (
  id TEXT PRIMARY KEY,
  "roomCode" TEXT NOT NULL UNIQUE,
  "hostId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "channelId" TEXT REFERENCES channels(id) ON DELETE SET NULL,
  "callType" TEXT NOT NULL CHECK("callType" IN ('audio', 'video')),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'ended')),
  "createdAt" TEXT NOT NULL,
  "endedAt" TEXT
);

CREATE TABLE IF NOT EXISTS call_participants (
  "callId" TEXT NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('invited', 'joined', 'declined', 'left')),
  "joinedAt" TEXT,
  PRIMARY KEY ("callId", "userId")
);

CREATE TABLE IF NOT EXISTS recordings (
  id TEXT PRIMARY KEY,
  "callId" TEXT,
  "channelId" TEXT,
  "channelName" TEXT NOT NULL DEFAULT '',
  "ownerId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  "mediaType" TEXT NOT NULL CHECK("mediaType" IN ('audio', 'video')),
  "fileName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL DEFAULT 'video/webm',
  "durationSec" INTEGER NOT NULL DEFAULT 0,
  visibility TEXT NOT NULL DEFAULT 'private'
    CHECK(visibility IN ('private', 'public')),
  "authorizedByJson" TEXT NOT NULL DEFAULT '[]',
  "participantIdsJson" TEXT NOT NULL DEFAULT '[]',
  "shareToken" TEXT,
  transcript TEXT NOT NULL DEFAULT '',
  "aiSummaryJson" TEXT,
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ebooks (
  id TEXT PRIMARY KEY,
  "authorId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "authorName" TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Devocional',
  "coverUrl" TEXT NOT NULL DEFAULT '',
  "logoUrl" TEXT NOT NULL DEFAULT '',
  "headerText" TEXT NOT NULL DEFAULT '',
  "footerText" TEXT NOT NULL DEFAULT '',
  "chaptersJson" TEXT NOT NULL DEFAULT '[]',
  "pagesJson" TEXT NOT NULL DEFAULT '[]',
  "sourcePdfFileName" TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public'
    CHECK(visibility IN ('public', 'private', 'draft')),
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bible_notes (
  id TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book TEXT NOT NULL,
  chapter INTEGER NOT NULL,
  verse INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  "highlightColor" TEXT NOT NULL DEFAULT 'gold',
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS achievements (
  id TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  "channelId" TEXT,
  "channelName" TEXT NOT NULL DEFAULT '',
  progress INTEGER NOT NULL DEFAULT 1,
  target INTEGER NOT NULL DEFAULT 1,
  "earnedAt" TEXT NOT NULL,
  UNIQUE("userId", type)
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  "linkType" TEXT NOT NULL DEFAULT '',
  "linkId" TEXT NOT NULL DEFAULT '',
  "isRead" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_preferences (
  "userId" TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  calls INTEGER NOT NULL DEFAULT 1,
  channels INTEGER NOT NULL DEFAULT 1,
  friends INTEGER NOT NULL DEFAULT 1,
  messages INTEGER NOT NULL DEFAULT 1,
  devotionals INTEGER NOT NULL DEFAULT 1,
  "pushEnabled" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  "reporterId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "targetType" TEXT NOT NULL CHECK("targetType" IN ('post', 'video', 'channel', 'user')),
  "targetId" TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open'
    CHECK(status IN ('open', 'resolved', 'dismissed')),
  "reviewedBy" TEXT,
  "reviewedAt" TEXT,
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id TEXT PRIMARY KEY,
  "adminId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  "createdAt" TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_achievements_user_type
ON achievements("userId", type);
`;

export async function initPostgresSchema(): Promise<void> {
  await postgres.query(schema);
  console.log('[PostgreSQL] Estrutura completa criada.');
}
