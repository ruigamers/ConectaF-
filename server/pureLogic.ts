import crypto from 'node:crypto';

export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(secret: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(secret, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export function generateInviteCode(seedPrefix = 'CF'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let body = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    body += chars[bytes[i] % chars.length];
  }
  return `${seedPrefix}-${body}`;
}

export function generateSecureToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export type UserRole = 'user' | 'moderator' | 'admin';

export function isAdminOrModerator(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'moderator';
}

export function canManageRoles(role: string | null | undefined): boolean {
  return role === 'admin';
}

export type VideoVisibility = 'public' | 'private' | 'unlisted' | 'draft';

export interface VideoAccessSubject {
  ownerId: string;
  visibility: VideoVisibility;
  unlistedToken?: string | null;
}

export function canAccessVideo(
  video: VideoAccessSubject,
  viewerUserId: string | null,
  providedToken?: string | null
): boolean {
  if (viewerUserId && viewerUserId === video.ownerId) {
    return true;
  }
  if (video.visibility === 'public') {
    return true;
  }
  if (video.visibility === 'unlisted') {
    if (!video.unlistedToken || !providedToken) return false;
    return (
      providedToken.length === video.unlistedToken.length &&
      crypto.timingSafeEqual(Buffer.from(providedToken), Buffer.from(video.unlistedToken))
    );
  }
  return false;
}

export type RecordingVisibility = 'private' | 'public';

export interface RecordingAccessSubject {
  ownerId: string;
  visibility: RecordingVisibility;
  shareToken?: string | null;
  channelMemberIds?: string[];
  participantIds?: string[];
}

export function canAccessRecording(
  recording: RecordingAccessSubject,
  viewerUserId: string | null,
  providedShareToken?: string | null
): boolean {
  if (viewerUserId && viewerUserId === recording.ownerId) {
    return true;
  }
  if (recording.visibility === 'public') {
    return true;
  }
  if (
    viewerUserId &&
    recording.participantIds &&
    recording.participantIds.includes(viewerUserId)
  ) {
    return true;
  }
  if (
    recording.shareToken &&
    providedShareToken &&
    providedShareToken.length === recording.shareToken.length &&
    crypto.timingSafeEqual(Buffer.from(providedShareToken), Buffer.from(recording.shareToken))
  ) {
    return true;
  }
  return false;
}

export interface PostAccessSubject {
  authorId: string;
  visibility: 'public' | 'friends' | 'channel' | 'draft';
  status: 'published' | 'draft';
  channelId?: string | null;
}

export function canAccessPost(
  post: PostAccessSubject,
  viewerUserId: string | null,
  isFriendWithAuthor: boolean,
  isChannelMember: boolean
): boolean {
  if (viewerUserId && viewerUserId === post.authorId) {
    return true;
  }
  if (post.status === 'draft' || post.visibility === 'draft') {
    return false;
  }
  if (post.visibility === 'public') {
    return true;
  }
  if (post.visibility === 'friends') {
    return Boolean(viewerUserId && isFriendWithAuthor);
  }
  if (post.visibility === 'channel') {
    return Boolean(viewerUserId && isChannelMember);
  }
  return false;
}

export interface EbookAccessSubject {
  authorId: string;
  visibility: 'public' | 'private' | 'draft';
}

export function canAccessEbook(ebook: EbookAccessSubject, viewerUserId: string | null): boolean {
  if (viewerUserId && viewerUserId === ebook.authorId) {
    return true;
  }
  return ebook.visibility === 'public';
}

export interface RouletteCandidate {
  userId: string;
  displayName: string;
}

export interface ExistingScheduleEntry {
  weekStartDate: string;
  leaderUserId: string;
}

export interface RouletteAssignment {
  weekStartDate: string;
  leaderUserId: string;
  leaderDisplayName: string;
}

export function spinDevotionalRoulette(
  candidates: RouletteCandidate[],
  availableWeeks: string[],
  existingSchedule: ExistingScheduleEntry[],
  rng: () => number = Math.random
): RouletteAssignment[] {
  if (candidates.length === 0 || availableWeeks.length === 0) {
    return [];
  }

  const assignedWeeks = new Set(existingSchedule.map((s) => s.weekStartDate));
  const openWeeks = availableWeeks.filter((w) => !assignedWeeks.has(w));
  if (openWeeks.length === 0) {
    return [];
  }

  let lastLeaderId: string | null =
    existingSchedule.length > 0
      ? existingSchedule[existingSchedule.length - 1].leaderUserId
      : null;

  const counts = new Map<string, number>();
  for (const c of candidates) counts.set(c.userId, 0);
  for (const entry of existingSchedule) {
    if (counts.has(entry.leaderUserId)) {
      counts.set(entry.leaderUserId, (counts.get(entry.leaderUserId) ?? 0) + 1);
    }
  }

  const assignments: RouletteAssignment[] = [];

  for (const weekStartDate of openWeeks) {
    const minCount = Math.min(...candidates.map((c) => counts.get(c.userId) ?? 0));
    let pool = candidates.filter((c) => (counts.get(c.userId) ?? 0) === minCount);

    if (pool.length > 1 && lastLeaderId) {
      const nonRepeat = pool.filter((c) => c.userId !== lastLeaderId);
      if (nonRepeat.length > 0) pool = nonRepeat;
    } else if (candidates.length > 1 && pool.length === 1 && pool[0].userId === lastLeaderId) {
      const fallback = candidates.filter((c) => c.userId !== lastLeaderId);
      const minFallback = Math.min(...fallback.map((c) => counts.get(c.userId) ?? 0));
      pool = fallback.filter((c) => (counts.get(c.userId) ?? 0) === minFallback);
    }

    const picked = pool[Math.floor(rng() * pool.length) % pool.length];
    counts.set(picked.userId, (counts.get(picked.userId) ?? 0) + 1);
    lastLeaderId = picked.userId;

    assignments.push({
      weekStartDate,
      leaderUserId: picked.userId,
      leaderDisplayName: picked.displayName,
    });
  }

  return assignments;
}

export type AchievementType =
  | 'first_video_call'
  | 'first_friend'
  | 'most_popular'
  | 'discover_channels'
  | 'welcome_channel'
  | 'first_like'
  | 'first_testimony'
  | 'first_devotional'
  | 'the_chosen'
  | 'first_ebook';

export interface AchievementDefinition {
  number: number;
  type: AchievementType;
  title: string;
  description: string;
  target: number;
}

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  {
    number: 1,
    type: 'first_video_call',
    title: 'Primeira chamada',
    description: 'Participar da primeira chamada de vídeo',
    target: 1,
  },
  {
    number: 2,
    type: 'first_friend',
    title: 'Amizade',
    description: 'Ter o primeiro amigo',
    target: 1,
  },
  {
    number: 3,
    type: 'most_popular',
    title: 'O mais popular',
    description: 'Alcançar 10 seguidores ou mais',
    target: 10,
  },
  {
    number: 4,
    type: 'discover_channels',
    title: 'Descubra canais',
    description: 'Abrir a aba de canais pela primeira vez',
    target: 1,
  },
  {
    number: 5,
    type: 'welcome_channel',
    title: 'Bem-vindo',
    description: 'Entrar em um canal',
    target: 1,
  },
  {
    number: 6,
    type: 'first_like',
    title: 'Primeiro',
    description: 'Dar a primeira curtida válida em uma publicação',
    target: 1,
  },
  {
    number: 7,
    type: 'first_testimony',
    title: 'Testemunho',
    description: 'Publicar o primeiro testemunho',
    target: 1,
  },
  {
    number: 8,
    type: 'first_devotional',
    title: 'Primeiro devocional',
    description: 'Publicar o primeiro devocional',
    target: 1,
  },
  {
    number: 9,
    type: 'the_chosen',
    title: 'The Chosen',
    description: 'Ser escolhido para liderar um devocional em um canal',
    target: 1,
  },
  {
    number: 10,
    type: 'first_ebook',
    title: 'Primeiro e-book',
    description: 'Criar e publicar o primeiro e-book',
    target: 1,
  },
];

export interface UnlockedAchievementRow {
  id: string;
  userId: string;
  type: string;
  channelId: string | null;
  channelName: string;
  earnedAt: string;
}

export interface AchievementProgressCounters {
  followersCount: number;
  friendsCount: number;
}

export interface ComputedAchievementState {
  number: number;
  type: AchievementType;
  title: string;
  description: string;
  unlocked: boolean;
  progress: number;
  target: number;
  earnedAt: string | null;
  channelId: string | null;
  channelName: string;
}

export function computeAchievementStates(
  unlockedRows: UnlockedAchievementRow[],
  counters: AchievementProgressCounters
): ComputedAchievementState[] {
  const byType = new Map(unlockedRows.map((r) => [r.type, r]));

  return ACHIEVEMENT_CATALOG.map((def) => {
    const row = byType.get(def.type);
    const unlocked = Boolean(row);

    let progress = unlocked ? def.target : 0;
    if (def.type === 'most_popular') {
      progress = unlocked
        ? Math.max(def.target, counters.followersCount)
        : Math.min(def.target, Math.max(0, counters.followersCount));
    } else if (def.type === 'first_friend' && !unlocked) {
      progress = Math.min(1, Math.max(0, counters.friendsCount));
    }

    return {
      number: def.number,
      type: def.type,
      title: def.title,
      description: def.description,
      unlocked,
      progress,
      target: def.target,
      earnedAt: row?.earnedAt ?? null,
      channelId: row?.channelId ?? null,
      channelName: row?.channelName ?? '',
    };
  });
}

export interface ParsedEbookPageBlock {
  id: string;
  kind: 'heading' | 'subtitle' | 'paragraph' | 'quote' | 'image' | 'link' | 'table';
  text?: string;
  bold?: boolean;
  italic?: boolean;
  url?: string;
  caption?: string;
  rows?: string[][];
}

export interface ParsedEbookPage {
  id: string;
  title: string;
  blocks: ParsedEbookPageBlock[];
}

export function buildPdfPagesFromRawText(rawText: string, charsPerPage = 1600): ParsedEbookPage[] {
  const clean = rawText.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const paragraphs = clean
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n+/g, ' ').trim())
    .filter(Boolean);

  const pages: ParsedEbookPage[] = [];
  let currentBlocks: ParsedEbookPageBlock[] = [];
  let currentChars = 0;

  const flushPage = () => {
    if (currentBlocks.length === 0) return;
    const idx = pages.length + 1;
    pages.push({
      id: `page_${idx}`,
      title: `Página ${idx}`,
      blocks: currentBlocks,
    });
    currentBlocks = [];
    currentChars = 0;
  };

  for (const para of paragraphs) {
    if (currentChars > 0 && currentChars + para.length > charsPerPage) {
      flushPage();
    }
    const isShortHeading = para.length < 72 && !para.endsWith('.') && currentBlocks.length === 0;
    currentBlocks.push({
      id: `blk_${pages.length + 1}_${currentBlocks.length + 1}`,
      kind: isShortHeading ? 'heading' : 'paragraph',
      text: para,
      bold: isShortHeading,
    });
    currentChars += para.length;
  }
  flushPage();
  return pages;
}

export function shouldSendDevotionalReminder(
  weekStartDate: string,
  scheduledTime: string,
  now: Date,
  remindedDay: number,
  remindedHour: number
): 'day' | 'hour' | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStartDate)) return null;
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(scheduledTime || '19:00');
  const hour = timeMatch ? Number(timeMatch[1]) : 19;
  const minute = timeMatch ? Number(timeMatch[2]) : 0;

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const todayStr = `${year}-${month}-${day}`;

  if (weekStartDate !== todayStr) return null;

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const targetMinutes = hour * 60 + minute;

  // Within a 15-minute window around scheduled time -> exact time alert
  if (!remindedHour && nowMinutes >= targetMinutes && nowMinutes <= targetMinutes + 15) {
    return 'hour';
  }
  if (!remindedDay) {
    return 'day';
  }
  return null;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function sanitizeUsername(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._]/g, '')
    .slice(0, 28);
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return url.startsWith('/') && !url.startsWith('//');
  }
}

export const CHRISTIAN_REJECTION_MESSAGE =
  'ISSO NÃO É CRISTÃO, COLOQUE OUTRO VÍDEO CRISTÃO PORFAVOR';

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

export interface ThemeDefinition {
  id: AppThemeId;
  name: string;
  description: string;
  requiredAchievements: number;
  previewGradient: string;
}

export const THEME_CATALOG: ThemeDefinition[] = [
  {
    id: 'original',
    name: 'Tema Original',
    description: 'Visual escuro clássico do ConectaFé inspirado no PS5.',
    requiredAchievements: 0,
    previewGradient: 'linear-gradient(135deg, #06070d 0%, #1e3a8a 60%, #7f1d1d 100%)',
  },
  {
    id: 'red_sea',
    name: 'Mar Vermelho',
    description: 'Ondas animadas do Mar Vermelho com atmosfera carmesim profunda.',
    requiredAchievements: 3,
    previewGradient: 'linear-gradient(135deg, #2b0409 0%, #991b1b 55%, #dc2626 100%)',
  },
  {
    id: 'pink_petals',
    name: 'Pétalas Rosas',
    description: 'Fundo rosa profundo com pétalas rosas caindo suavemente na tela.',
    requiredAchievements: 7,
    previewGradient: 'linear-gradient(135deg, #330c20 0%, #9d174d 55%, #f472b6 100%)',
  },
  {
    id: 'green_leaves',
    name: 'Plantas Verdes',
    description: 'Fundo verde esmeralda com folhas e plantas verdes caindo na tela.',
    requiredAchievements: 7,
    previewGradient: 'linear-gradient(135deg, #052214 0%, #065f46 55%, #34d399 100%)',
  },
  {
    id: 'golden',
    name: 'Tema Dourado',
    description: 'Santuário dourado luminoso com partículas de luz e bordas em ouro.',
    requiredAchievements: 7,
    previewGradient: 'linear-gradient(135deg, #201503 0%, #92400e 50%, #fbbf24 100%)',
  },
  {
    id: 'flying_doves',
    name: 'Pombos Voando',
    description: 'Céu celestial com pombos brancos voando suavemente pela tela.',
    requiredAchievements: 10,
    previewGradient: 'linear-gradient(135deg, #091d3a 0%, #1d4ed8 55%, #bae6fd 100%)',
  },
  {
    id: 'scepter_sea',
    name: 'Cetro Abrindo o Mar',
    description: 'Ao abrir o app, um cetro bate no chão e abre as águas do mar.',
    requiredAchievements: 10,
    previewGradient: 'linear-gradient(135deg, #041c2c 0%, #0369a1 50%, #f59e0b 100%)',
  },
  {
    id: 'tech_red',
    name: 'Vermelho Tecnológico',
    description: 'Grade cibernética em vermelho tecnológico com feixes de varredura.',
    requiredAchievements: 10,
    previewGradient: 'linear-gradient(135deg, #140204 0%, #7f1d1d 50%, #ef4444 100%)',
  },
  {
    id: 'hand_of_god',
    name: 'Mão de Deus',
    description: 'Raios celestiais com a Mão de Deus estendida sobre a comunidade.',
    requiredAchievements: 10,
    previewGradient: 'linear-gradient(135deg, #0d1021 0%, #4338ca 45%, #fde68a 100%)',
  },
];

export interface ComputedThemeState extends ThemeDefinition {
  unlocked: boolean;
}

export function computeAvailableThemes(unlockedCount: number): ComputedThemeState[] {
  const safeCount = Math.max(0, unlockedCount);
  return THEME_CATALOG.map((theme) => ({
    ...theme,
    unlocked: safeCount >= theme.requiredAchievements,
  }));
}

export function canSelectTheme(themeId: string, unlockedCount: number): boolean {
  const def = THEME_CATALOG.find((t) => t.id === themeId);
  if (!def) return false;
  return Math.max(0, unlockedCount) >= def.requiredAchievements;
}

export function canDeleteChannel(channelCreatorId: string, viewerUserId: string | null): boolean {
  if (!viewerUserId || !channelCreatorId) return false;
  return channelCreatorId === viewerUserId;
}
