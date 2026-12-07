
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
  visibility TEXT NOT NULL DEFAULT 'public',
  "meetingDay" TEXT NOT NULL DEFAULT 'Sábado',
  "meetingTime" TEXT NOT NULL DEFAULT '19:30',
  "creatorId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS channel_members (
  "channelId" TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  "participatesInRoulette" INTEGER NOT NULL DEFAULT 1,
  "joinedAt" TEXT NOT NULL,
  PRIMARY KEY ("channelId", "userId")
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  "authorId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "channelId" TEXT REFERENCES channels(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  "verseRef" TEXT NOT NULL DEFAULT '',
  "musicSuggestionsJson" TEXT NOT NULL DEFAULT '[]',
  "imageUrl" TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public',
  status TEXT NOT NULL DEFAULT 'published',
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  "userAId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "userBId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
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
`;

export async function initPostgresSchema(): Promise<void> {
  await postgres.query(schema);
  console.log('[PostgreSQL] Estrutura inicial criada.');
}
