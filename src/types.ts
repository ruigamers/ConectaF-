export type UserRole = 'user' | 'moderator' | 'admin';

export type AppThemeId =
  | 'original'
  | 'red_sea'
  | 'pink_petals'
  | 'green_leaves'
  | 'golden'
  | 'flying_doves'
  | 'scepter_sea'
  | 'tech_red'
  | 'hand_of_god';

export interface ThemeStateItem {
  id: AppThemeId;
  name: string;
  description: string;
  requiredAchievements: number;
  previewGradient: string;
  unlocked: boolean;
}

export interface User {
  id: string;
  username: string;
  displayName: string;
  email: string;
  avatarUrl: string;
  bannerUrl: string;
  bio: string;
  inviteCode: string;
  role: UserRole;
  isBanned?: boolean;
  selectedTheme?: AppThemeId;
  authProvider: 'google' | 'password';
  createdAt: string;
}

export interface WorshipSong {
  title: string;
  artist: string;
  youtubeUrl: string;
  letrasUrl: string;
}

export interface PostItem {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  channelId: string | null;
  channelName: string | null;
  type: 'post' | 'devotional' | 'testimony';
  title: string;
  content: string;
  verseRef: string;
  musicSuggestions: WorshipSong[];
  imageUrl: string;
  visibility: 'public' | 'friends' | 'channel' | 'draft';
  status: 'published' | 'draft';
  likesCount: number;
  commentsCount: number;
  likedByMe: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  content: string;
  createdAt: string;
}

export interface ChannelItem {
  id: string;
  name: string;
  description: string;
  avatarUrl: string;
  bannerUrl: string;
  visibility?: 'public' | 'private';
  meetingDay?: string;
  meetingTime?: string;
  creatorId: string;
  creatorName?: string;
  membersCount?: number;
  isMember: boolean;
  myRole?: 'admin' | 'member' | null;
  participatesInRoulette?: boolean;
  createdAt: string;
}

export interface ChannelInviteItem {
  id: string;
  channelId: string;
  channelName: string;
  channelAvatarUrl: string;
  inviterId: string;
  inviterName: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export interface ChannelMember {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  role: 'admin' | 'member';
  participatesInRoulette: number;
  joinedAt: string;
}

export interface ScheduleEntry {
  id: string;
  channelId: string;
  weekStartDate: string;
  scheduledTime: string;
  leaderUserId: string;
  leaderName: string;
  leaderUsername: string;
  leaderAvatarUrl: string;
  theme: string;
  status: 'scheduled' | 'completed';
}

export interface VideoChapter {
  timestampSec: number;
  title: string;
}

export interface VideoItem {
  id: string;
  ownerId: string;
  ownerUsername: string;
  ownerDisplayName: string;
  ownerAvatarUrl: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  videoFileName: string;
  videoStreamUrl: string;
  category: string;
  ageRating: string;
  visibility: 'public' | 'private' | 'unlisted' | 'draft';
  unlistedToken: string | null;
  chapters: VideoChapter[];
  transcript: string;
  christianCheckStatus: 'approved' | 'rejected' | 'review_requested';
  christianCheckNote: string;
  viewsCount: number;
  createdAt: string;
}

export interface PlaylistItem {
  id: string;
  ownerId: string;
  ownerDisplayName: string;
  name: string;
  description: string;
  visibility: 'public' | 'private' | 'unlisted';
  itemsCount: number;
  videos: VideoItem[];
  createdAt: string;
}

export interface RecordingSummary {
  mainTopics: string[];
  teachings: string[];
  bibleVerses: string[];
  conclusions: string[];
  keyMoments: { timestampSec: number; label: string; summary: string }[];
}

export interface RecordingItem {
  id: string;
  callId: string | null;
  channelId: string | null;
  channelName: string;
  ownerId: string;
  ownerDisplayName: string;
  ownerUsername: string;
  title: string;
  mediaType: 'audio' | 'video';
  durationSec: number;
  visibility: 'private' | 'public';
  authorizedBy: string[];
  shareToken: string | null;
  transcript: string;
  aiSummary: RecordingSummary | null;
  streamUrl: string;
  createdAt: string;
}

export interface EbookChapter {
  title: string;
  verseRef: string;
  content: string;
}

export interface EbookPageBlock {
  id: string;
  kind: 'heading' | 'subtitle' | 'paragraph' | 'quote' | 'image' | 'link' | 'table';
  text?: string;
  bold?: boolean;
  italic?: boolean;
  url?: string;
  caption?: string;
  rows?: string[][];
}

export interface EbookPage {
  id: string;
  title: string;
  blocks: EbookPageBlock[];
}

export interface EbookItem {
  id: string;
  authorId: string;
  authorName: string;
  authorDisplayName: string;
  authorUsername: string;
  authorAvatarUrl: string;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  coverUrl: string;
  logoUrl: string;
  headerText: string;
  footerText: string;
  chapters: EbookChapter[];
  pages: EbookPage[];
  sourcePdfFileName: string;
  sourcePdfUrl: string;
  visibility: 'public' | 'private' | 'draft';
  createdAt: string;
  updatedAt?: string;
}

export interface BibleNote {
  id: string;
  book: string;
  chapter: number;
  verse: number;
  note: string;
  highlightColor: string;
  createdAt: string;
}

export interface ConversationItem {
  id: string;
  status: 'active' | 'pending' | 'declined';
  initiatedBy: string;
  isIncomingRequest: boolean;
  otherUser: {
    id: string;
    displayName: string;
    username: string;
    avatarUrl: string;
  };
  lastMessage: string;
  unreadCount: number;
  updatedAt: string;
}

export interface MessageItem {
  id: string;
  conversationId: string;
  senderId: string;
  senderDisplayName: string;
  senderAvatarUrl: string;
  content: string;
  attachmentType?: string | null;
  attachmentId?: string | null;
  attachmentUrl?: string | null;
  createdAt: string;
}

export interface AchievementItem {
  id?: string;
  number: number;
  type: string;
  title: string;
  description: string;
  unlocked: boolean;
  progress: number;
  target: number;
  earnedAt: string | null;
  channelId: string | null;
  channelName: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  linkType: string;
  linkId: string;
  isRead: number;
  createdAt: string;
}

export interface NotificationPreferences {
  userId: string;
  calls: boolean;
  channels: boolean;
  friends: boolean;
  messages: boolean;
  devotionals: boolean;
  pushEnabled: boolean;
}

export interface ReportItem {
  id: string;
  reporterId: string;
  reporterName: string;
  reporterUsername: string;
  targetType: 'post' | 'video' | 'channel' | 'user';
  targetId: string;
  reason: string;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface ActiveCallSession {
  callId: string;
  roomCode: string;
  callType: 'audio' | 'video';
  channelId: string | null;
  channelName: string | null;
  isHost: boolean;
}
