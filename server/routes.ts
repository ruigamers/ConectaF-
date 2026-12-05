import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { PDFParse } from 'pdf-parse';
import { db, UPLOADS_DIR } from './db';
import {
  ACHIEVEMENT_CATALOG,
  buildPdfPagesFromRawText,
  canAccessEbook,
  canAccessPost,
  canAccessRecording,
  canAccessVideo,
  canDeleteChannel,
  canManageRoles,
  canSelectTheme,
  CHRISTIAN_REJECTION_MESSAGE,
  computeAchievementStates,
  computeAvailableThemes,
  generateInviteCode,
  generateSecureToken,
  hashSecret,
  isAdminOrModerator,
  sanitizeUsername,
  shouldSendDevotionalReminder,
  spinDevotionalRoulette,
  verifySecret,
  type AchievementType,
  type AppThemeId,
  type RecordingVisibility,
  type UserRole,
  type VideoVisibility,
} from './pureLogic';
import {
  analyzeVideoForChaptersAndMeta,
  assistBibleAndEbook,
  assistDevotional,
  assistEbookStudio,
  summarizeRecordingTranscript,
  transcribeMediaBuffer,
  verifyChristianVideoContent,
} from './gemini';
import { sendToUser } from './realtime';
import { dispatchWebPushToUser, getVapidKeys } from './push';

const COOKIE_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const FIREBASE_CONFIG_PATH = path.resolve(process.cwd(), 'firebase-applet-config.json');

function getFirebaseApiKey(): string | null {
  try {
    if (!fs.existsSync(FIREBASE_CONFIG_PATH)) return null;
    const raw = JSON.parse(fs.readFileSync(FIREBASE_CONFIG_PATH, 'utf8'));
    return raw.apiKey || null;
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  userId?: string;
  userRole?: UserRole;
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      out[k] = v;
    }
  }
  return out;
}

function signDeviceList(ids: string[]): string {
  const payload = Buffer.from(JSON.stringify(ids)).toString('base64url');
  const sig = crypto.createHmac('sha256', COOKIE_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyDeviceList(cookieVal: string | undefined): string[] {
  if (!cookieVal || !cookieVal.includes('.')) return [];
  const [payload, sig] = cookieVal.split('.');
  if (!payload || !sig) return [];
  const expected = crypto.createHmac('sha256', COOKIE_SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length) return [];
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return [];
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function setDeviceCookie(req: Request, res: Response, userIds: string[]): void {
  const unique = Array.from(new Set(userIds)).slice(0, 10);
  const val = signDeviceList(unique);
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `cf_device_accounts=${encodeURIComponent(val)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${60 * 60 * 24 * 30}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function addAccountToDeviceCookie(req: Request, res: Response, userId: string): void {
  const cookies = parseCookies(req);
  const existing = verifyDeviceList(cookies.cf_device_accounts);
  if (!existing.includes(userId)) {
    existing.unshift(userId);
  }
  setDeviceCookie(req, res, existing);
}

function createSessionToken(userId: string): string {
  const token = generateSecureToken(32);
  const now = new Date();
  const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 14);
  db.prepare(`INSERT INTO sessions (token, userId, expiresAt, createdAt) VALUES (?, ?, ?, ?)`).run(
    token,
    userId,
    expires.toISOString(),
    now.toISOString()
  );
  return token;
}

function resolveSessionUser(req: Request): { userId: string; role: UserRole } | null {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const queryToken = typeof req.query.authToken === 'string' ? req.query.authToken : null;
  const token = bearer || queryToken;
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT s.userId, u.role, u.isBanned
       FROM sessions s JOIN users u ON u.id = s.userId
       WHERE s.token = ? AND s.expiresAt > ?`
    )
    .get(token, new Date().toISOString()) as
    | { userId: string; role: UserRole; isBanned: number }
    | undefined;
  if (!row || row.isBanned) return null;
  return { userId: row.userId, role: row.role || 'user' };
}

function attachAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const session = resolveSessionUser(req);
  req.userId = session?.userId;
  req.userRole = session?.role;
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const session = resolveSessionUser(req);
  if (!session) {
    res.status(401).json({ error: 'Autenticação necessária.' });
    return;
  }
  req.userId = session.userId;
  req.userRole = session.role;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const session = resolveSessionUser(req);
  if (!session) {
    res.status(401).json({ error: 'Autenticação necessária.' });
    return;
  }
  if (!isAdminOrModerator(session.role)) {
    res.status(403).json({ error: 'Acesso restrito a administradores e moderadores.' });
    return;
  }
  req.userId = session.userId;
  req.userRole = session.role;
  next();
}

function publicUserProjection(row: any) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    email: row.email,
    avatarUrl: row.avatarUrl,
    bannerUrl: row.bannerUrl,
    bio: row.bio,
    inviteCode: row.inviteCode,
    role: (row.role || 'user') as UserRole,
    isBanned: Boolean(row.isBanned),
    selectedTheme: (row.selectedTheme || 'original') as AppThemeId,
    authProvider: row.googleSub ? 'google' : 'password',
    createdAt: row.createdAt,
  };
}

function areFriends(u1: string, u2: string): boolean {
  const row = db
    .prepare(
      `SELECT id FROM friendships WHERE status = 'accepted' AND ((requesterId = ? AND addresseeId = ?) OR (requesterId = ? AND addresseeId = ?))`
    )
    .get(u1, u2, u2, u1);
  return Boolean(row);
}

function isChannelMember(channelId: string, userId: string): boolean {
  const row = db
    .prepare(`SELECT userId FROM channel_members WHERE channelId = ? AND userId = ?`)
    .get(channelId, userId);
  return Boolean(row);
}

function getNotificationPrefs(userId: string) {
  const row = db
    .prepare('SELECT * FROM notification_preferences WHERE userId = ?')
    .get(userId) as any;
  if (!row) {
    return {
      userId,
      calls: true,
      channels: true,
      friends: true,
      messages: true,
      devotionals: true,
      pushEnabled: true,
    };
  }
  return {
    userId,
    calls: Boolean(row.calls),
    channels: Boolean(row.channels),
    friends: Boolean(row.friends),
    messages: Boolean(row.messages),
    devotionals: Boolean(row.devotionals),
    pushEnabled: Boolean(row.pushEnabled),
  };
}

function isCategoryEnabled(prefs: ReturnType<typeof getNotificationPrefs>, type: string): boolean {
  if (type === 'call_invite') return prefs.calls;
  if (type === 'channel_invite' || type === 'channel_event') return prefs.channels;
  if (type === 'friend_request' || type === 'friend_accepted' || type === 'new_follower') {
    return prefs.friends;
  }
  if (type === 'dm_message' || type === 'dm_request') return prefs.messages;
  if (
    type === 'devotional_assigned' ||
    type === 'devotional_reminder_day' ||
    type === 'devotional_reminder_hour'
  ) {
    return prefs.devotionals;
  }
  return true;
}

function createNotification(
  userId: string,
  type: string,
  title: string,
  body: string,
  linkType = '',
  linkId = ''
): void {
  const prefs = getNotificationPrefs(userId);
  if (!isCategoryEnabled(prefs, type)) return;

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO notifications (id, userId, type, title, body, linkType, linkId, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(id, userId, type, title, body, linkType, linkId, createdAt);
  sendToUser(userId, 'notification:new', { id, type, title, body, linkType, linkId, isRead: 0, createdAt });

  if (prefs.pushEnabled) {
    dispatchWebPushToUser(userId, { title, body, tag: `${type}-${linkId || id}` }).catch(() => {});
  }
}

export function unlockUserAchievement(
  userId: string,
  type: AchievementType,
  channelInfo?: { channelId?: string | null; channelName?: string }
): boolean {
  const def = ACHIEVEMENT_CATALOG.find((a) => a.type === type);
  if (!def) return false;

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const channelId = channelInfo?.channelId ?? null;
  const channelName = channelInfo?.channelName ?? '';

  const info = db
    .prepare(
      `INSERT OR IGNORE INTO achievements (id, userId, type, title, description, channelId, channelName, progress, target, earnedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(id, userId, def.type, def.title, def.description, channelId, channelName, def.target, def.target, now);

  if (info.changes > 0) {
    sendToUser(userId, 'achievement:unlocked', {
      id,
      number: def.number,
      type: def.type,
      title: def.title,
      description: def.description,
      channelId,
      channelName,
      earnedAt: now,
    });

    const totalUnlocked = (
      db.prepare('SELECT COUNT(*) as cnt FROM achievements WHERE userId = ?').get(userId) as {
        cnt: number;
      }
    ).cnt;
    if (totalUnlocked === 3) {
      createNotification(
        userId,
        'theme_unlocked',
        'Novo tema desbloqueado: Mar Vermelho!',
        'Você alcançou 3 conquistas e desbloqueou o tema animado Mar Vermelho.',
        'themes',
        'red_sea'
      );
    } else if (totalUnlocked === 7) {
      createNotification(
        userId,
        'theme_unlocked',
        '3 Novos Temas Desbloqueados!',
        'Com 7 conquistas você desbloqueou Pétalas Rosas, Plantas Verdes e Tema Dourado.',
        'themes',
        'golden'
      );
    } else if (totalUnlocked === 10) {
      createNotification(
        userId,
        'theme_unlocked',
        'Todos os Temas Lendários Desbloqueados!',
        'Parabéns pelas 10 conquistas! Você desbloqueou Pombos Voando, Cetro Abrindo o Mar, Vermelho Tecnológico e Mão de Deus.',
        'themes',
        'scepter_sea'
      );
    }

    return true;
  }
  return false;
}

function getUserAchievementsPayload(userId: string) {
  const rows = db
    .prepare('SELECT id, userId, type, channelId, channelName, earnedAt FROM achievements WHERE userId = ?')
    .all(userId) as any[];
  const followersCount = (
    db.prepare('SELECT COUNT(*) as cnt FROM followers WHERE followingId = ?').get(userId) as { cnt: number }
  ).cnt;
  const friendsCount = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM friendships WHERE status = 'accepted' AND (requesterId = ? OR addresseeId = ?)`
      )
      .get(userId, userId) as { cnt: number }
  ).cnt;
  return computeAchievementStates(rows, { followersCount, friendsCount });
}

function logAdminAction(
  adminId: string,
  action: string,
  targetType: string,
  targetId: string,
  details = ''
): void {
  db.prepare(
    `INSERT INTO admin_audit_logs (id, adminId, action, targetType, targetId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), adminId, action, targetType, targetId, details, new Date().toISOString());
}

function resolveInitialRoleForUser(email: string): UserRole {
  if (email.toLowerCase() === 'ruigamersoficial@gmail.com') return 'admin';
  const existingUsersCount = (
    db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }
  ).cnt;
  return existingUsersCount === 0 ? 'admin' : 'user';
}

export function startNotificationScheduler(
  emitSocket: (userId: string, event: string, payload: unknown) => void
): void {
  const runTick = () => {
    try {
      const now = new Date();
      const rows = db
        .prepare(
          `SELECT s.*, c.name as channelName
           FROM channel_devotional_schedule s
           JOIN channels c ON c.id = s.channelId
           WHERE s.status = 'scheduled'`
        )
        .all() as any[];

      for (const row of rows) {
        const trigger = shouldSendDevotionalReminder(
          row.weekStartDate,
          row.scheduledTime || '19:00',
          now,
          row.remindedDay || 0,
          row.remindedHour || 0
        );
        if (trigger === 'day') {
          db.prepare('UPDATE channel_devotional_schedule SET remindedDay = 1 WHERE id = ?').run(row.id);
          createNotification(
            row.leaderUserId,
            'devotional_reminder_day',
            'Hoje é seu dia de liderar o devocional!',
            `Canal "${row.channelName}": seu devocional (${row.theme || 'Semanal'}) está agendado para hoje às ${row.scheduledTime || '19:00'}.`,
            'channel',
            row.channelId
          );
          emitSocket(row.leaderUserId, 'devotional:reminder', {
            kind: 'day',
            channelId: row.channelId,
            channelName: row.channelName,
            scheduledTime: row.scheduledTime || '19:00',
          });
        } else if (trigger === 'hour') {
          db.prepare('UPDATE channel_devotional_schedule SET remindedHour = 1, remindedDay = 1 WHERE id = ?').run(
            row.id
          );
          createNotification(
            row.leaderUserId,
            'devotional_reminder_hour',
            'Agora é sua Hora de liderar o devocional!',
            `Chegou o horário do seu devocional no canal "${row.channelName}" (${row.scheduledTime || '19:00'}).`,
            'channel',
            row.channelId
          );
          emitSocket(row.leaderUserId, 'devotional:reminder', {
            kind: 'hour',
            channelId: row.channelId,
            channelName: row.channelName,
            scheduledTime: row.scheduledTime || '19:00',
          });
        }
      }
    } catch {
      // Keep scheduler resilient
    }
  };

  setTimeout(runTick, 4000);
  setInterval(runTick, 30000);
}

function safeUploadPath(fileName: string): string | null {
  const clean = path.basename(fileName);
  const resolved = path.resolve(UPLOADS_DIR, clean);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return null;
  return resolved;
}

const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase().slice(0, 10) || '.bin';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const uploadMedia = multer({
  storage: uploadStorage,
  limits: { fileSize: 150 * 1024 * 1024 },
});

export function buildApiRouter(): express.Router {
  const router = express.Router();
  router.use(attachAuth);

  // ---------------- AUTH ----------------
  router.post('/auth/register', (req: Request, res: Response) => {
    const { username, displayName, email, password, bio, avatarUrl } = req.body || {};
    const cleanUser = sanitizeUsername(String(username || ''));
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanDisplay = String(displayName || '').trim();
    const cleanPassword = String(password || '');

    if (!cleanUser || cleanUser.length < 3) {
      res.status(400).json({ error: 'Nome de usuário precisa ter ao menos 3 caracteres válidos.' });
      return;
    }
    if (!cleanEmail.includes('@')) {
      res.status(400).json({ error: 'Informe um e-mail válido.' });
      return;
    }
    if (!cleanDisplay) {
      res.status(400).json({ error: 'Informe seu nome de exibição.' });
      return;
    }
    if (cleanPassword.length < 6) {
      res.status(400).json({ error: 'A senha precisa ter pelo menos 6 caracteres.' });
      return;
    }

    const exists = db
      .prepare('SELECT id FROM users WHERE username = ? OR email = ?')
      .get(cleanUser, cleanEmail);
    if (exists) {
      res.status(409).json({ error: 'Já existe uma conta com este e-mail ou nome de usuário.' });
      return;
    }

    const userId = `usr_${crypto.randomUUID().slice(0, 12)}`;
    const inviteCode = generateInviteCode('CF');
    const recoveryCode = generateInviteCode('REC');
    const role = resolveInitialRoleForUser(cleanEmail);
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO users (id, username, displayName, email, passwordHash, avatarUrl, bannerUrl, bio, inviteCode, recoveryCodeHash, role, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      userId,
      cleanUser,
      cleanDisplay,
      cleanEmail,
      hashSecret(cleanPassword),
      typeof avatarUrl === 'string' && avatarUrl ? avatarUrl : '/assets/aistudio/LOGO_WORLD_WITH_GOD_66d9661f.png',
      '/src/assets/images/auth_hero_sanctuary_1796497607473.jpg',
      String(bio || '').trim(),
      inviteCode,
      hashSecret(recoveryCode),
      role,
      now
    );

    const token = createSessionToken(userId);
    addAccountToDeviceCookie(req, res, userId);
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    res.status(201).json({ token, user: publicUserProjection(userRow), recoveryCode });
  });

  router.post('/auth/login', (req: Request, res: Response) => {
    const { identifier, password } = req.body || {};
    const idClean = String(identifier || '').trim().toLowerCase();
    const pass = String(password || '');
    if (!idClean || !pass) {
      res.status(400).json({ error: 'Informe e-mail/usuário e senha.' });
      return;
    }
    const row = db
      .prepare('SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?')
      .get(idClean, idClean) as any;
    if (!row || !verifySecret(pass, row.passwordHash)) {
      res.status(401).json({ error: 'Credenciais inválidas.' });
      return;
    }
    if (row.isBanned) {
      res.status(403).json({ error: 'Esta conta foi suspensa pela moderação do ConectaFé.' });
      return;
    }
    const token = createSessionToken(row.id);
    addAccountToDeviceCookie(req, res, row.id);
    res.json({ token, user: publicUserProjection(row) });
  });

  router.post('/auth/google', async (req: Request, res: Response) => {
    const { idToken } = req.body || {};
    if (typeof idToken !== 'string' || !idToken) {
      res.status(400).json({ error: 'Token do Google ausente.' });
      return;
    }
    const apiKey = getFirebaseApiKey();
    if (!apiKey) {
      res.status(500).json({ error: 'Configuração de login com Google indisponível.' });
      return;
    }
    try {
      const verifyResp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!verifyResp.ok) {
        res.status(401).json({ error: 'Não foi possível validar sua conta Google.' });
        return;
      }
      const data = (await verifyResp.json()) as {
        users?: Array<{
          localId: string;
          email?: string;
          displayName?: string;
          photoUrl?: string;
        }>;
      };
      const gUser = data.users?.[0];
      if (!gUser || !gUser.email) {
        res.status(401).json({ error: 'Conta Google sem e-mail verificado.' });
        return;
      }

      const emailLower = gUser.email.toLowerCase();
      let userRow = db
        .prepare('SELECT * FROM users WHERE googleSub = ? OR LOWER(email) = ?')
        .get(gUser.localId, emailLower) as any;

      if (!userRow) {
        const userId = `usr_${crypto.randomUUID().slice(0, 12)}`;
        let baseNick = sanitizeUsername(emailLower.split('@')[0] || 'fiel');
        if (baseNick.length < 3) baseNick = `fiel${crypto.randomBytes(2).toString('hex')}`;
        const nickCheck = db.prepare('SELECT id FROM users WHERE username = ?').get(baseNick);
        if (nickCheck) baseNick = `${baseNick}${Math.floor(100 + Math.random() * 900)}`;

        const role = resolveInitialRoleForUser(emailLower);
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO users (id, username, displayName, email, googleSub, avatarUrl, bannerUrl, bio, inviteCode, role, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          userId,
          baseNick,
          gUser.displayName || baseNick,
          emailLower,
          gUser.localId,
          gUser.photoUrl || '/assets/aistudio/LOGO_WORLD_WITH_GOD_66d9661f.png',
          '/src/assets/images/auth_hero_sanctuary_1796497607473.jpg',
          'Membro da comunidade ConectaFé.',
          generateInviteCode('CF'),
          role,
          now
        );
        userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
      } else {
        if (userRow.isBanned) {
          res.status(403).json({ error: 'Esta conta foi suspensa pela moderação do ConectaFé.' });
          return;
        }
        if (!userRow.googleSub) {
          db.prepare('UPDATE users SET googleSub = ? WHERE id = ?').run(gUser.localId, userRow.id);
          userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id);
        }
      }

      const token = createSessionToken(userRow.id);
      addAccountToDeviceCookie(req, res, userRow.id);
      res.json({ token, user: publicUserProjection(userRow) });
    } catch {
      res.status(500).json({ error: 'Erro ao validar autenticação Google.' });
    }
  });

  router.post('/auth/recover', (req: Request, res: Response) => {
    const { identifier, recoveryCode, newPassword } = req.body || {};
    const idClean = String(identifier || '').trim().toLowerCase();
    const code = String(recoveryCode || '').trim().toUpperCase();
    const nextPass = String(newPassword || '');
    if (!idClean || !code || nextPass.length < 6) {
      res.status(400).json({ error: 'Informe usuário/e-mail, código de recuperação e nova senha (mín. 6 caracteres).' });
      return;
    }
    const row = db
      .prepare('SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?')
      .get(idClean, idClean) as any;
    if (!row || !verifySecret(code, row.recoveryCodeHash)) {
      res.status(401).json({ error: 'Código de recuperação inválido para esta conta.' });
      return;
    }
    if (row.isBanned) {
      res.status(403).json({ error: 'Esta conta foi suspensa pela moderação.' });
      return;
    }
    const nextRecovery = generateInviteCode('REC');
    db.prepare('UPDATE users SET passwordHash = ?, recoveryCodeHash = ? WHERE id = ?').run(
      hashSecret(nextPass),
      hashSecret(nextRecovery),
      row.id
    );
    const token = createSessionToken(row.id);
    addAccountToDeviceCookie(req, res, row.id);
    res.json({ token, user: publicUserProjection(row), newRecoveryCode: nextRecovery });
  });

  router.get('/auth/device-accounts', (req: Request, res: Response) => {
    const cookies = parseCookies(req);
    const ids = verifyDeviceList(cookies.cf_device_accounts);
    if (ids.length === 0) {
      res.json({ accounts: [] });
      return;
    }
    const placeholders = ids.map(() => '?').join(',');
    const rows = db
      .prepare(`SELECT * FROM users WHERE id IN (${placeholders}) AND isBanned = 0`)
      .all(...ids) as any[];
    const byId = new Map(rows.map((r) => [r.id, publicUserProjection(r)]));
    const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
    res.json({ accounts: ordered });
  });

  router.post('/auth/switch-device-account', (req: Request, res: Response) => {
    const { userId } = req.body || {};
    const cookies = parseCookies(req);
    const ids = verifyDeviceList(cookies.cf_device_accounts);
    if (!userId || !ids.includes(userId)) {
      res.status(403).json({ error: 'Esta conta não está autenticada neste dispositivo. Faça login novamente.' });
      return;
    }
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any;
    if (!row || row.isBanned) {
      res.status(404).json({ error: 'Conta não encontrada ou indisponível.' });
      return;
    }
    const token = createSessionToken(userId);
    res.json({ token, user: publicUserProjection(row) });
  });

  router.delete('/auth/device-accounts/:userId', (req: Request, res: Response) => {
    const targetId = req.params.userId;
    const cookies = parseCookies(req);
    const ids = verifyDeviceList(cookies.cf_device_accounts).filter((id) => id !== targetId);
    setDeviceCookie(req, res, ids);
    res.json({ ok: true });
  });

  router.post('/auth/logout', (req: AuthedRequest, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    }
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId);
    if (!row) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const unreadNotifications = (
      db
        .prepare('SELECT COUNT(*) as cnt FROM notifications WHERE userId = ? AND isRead = 0')
        .get(req.userId) as { cnt: number }
    ).cnt;
    res.json({ user: publicUserProjection(row), unreadNotifications });
  });

  // ---------------- MEDIA UPLOAD & STREAMING ----------------
  router.post('/upload/image', requireAuth, uploadMedia.single('file'), (req: AuthedRequest, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: 'Nenhuma imagem enviada.' });
      return;
    }
    res.status(201).json({ url: `/api/media/image/${req.file.filename}`, fileName: req.file.filename });
  });

  router.get('/media/image/:fileName', (req: Request, res: Response) => {
    const resolved = safeUploadPath(String(req.params.fileName));
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.sendFile(resolved);
  });

  router.post('/upload/pdf', requireAuth, uploadMedia.single('file'), (req: AuthedRequest, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: 'Nenhum arquivo PDF enviado.' });
      return;
    }
    res.status(201).json({
      fileName: req.file.filename,
      url: `/api/media/pdf/${req.file.filename}`,
    });
  });

  router.get('/media/pdf/:fileName', (req: Request, res: Response) => {
    const resolved = safeUploadPath(String(req.params.fileName));
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline');
    res.sendFile(resolved);
  });

  router.post('/upload/video', requireAuth, uploadMedia.single('file'), (req: AuthedRequest, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: 'Nenhum arquivo de vídeo enviado.' });
      return;
    }
    res.status(201).json({ fileName: req.file.filename, mimeType: req.file.mimetype || 'video/mp4' });
  });

  router.get('/media/video/:videoId', (req: AuthedRequest, res: Response) => {
    const video = db.prepare('SELECT * FROM videos WHERE id = ?').get(req.params.videoId) as any;
    if (!video) {
      res.status(404).json({ error: 'Vídeo não encontrado.' });
      return;
    }
    const token = typeof req.query.token === 'string' ? req.query.token : null;
    if (
      !canAccessVideo(
        { ownerId: video.ownerId, visibility: video.visibility, unlistedToken: video.unlistedToken },
        req.userId || null,
        token
      )
    ) {
      res.status(403).json({ error: 'Acesso negado a este vídeo.' });
      return;
    }
    const resolved = safeUploadPath(video.videoFileName);
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Arquivo de vídeo não encontrado.' });
      return;
    }
    streamFileWithRange(req, res, resolved, video.mimeType || 'video/mp4');
  });

  router.get('/media/recording/:recordingId', (req: AuthedRequest, res: Response) => {
    const rec = db.prepare('SELECT * FROM recordings WHERE id = ?').get(req.params.recordingId) as any;
    if (!rec) {
      res.status(404).json({ error: 'Gravação não encontrada.' });
      return;
    }
    const shareToken = typeof req.query.shareToken === 'string' ? req.query.shareToken : null;
    const participantIds = JSON.parse(rec.participantIdsJson || '[]') as string[];
    if (
      !canAccessRecording(
        {
          ownerId: rec.ownerId,
          visibility: rec.visibility,
          shareToken: rec.shareToken,
          participantIds,
        },
        req.userId || null,
        shareToken
      )
    ) {
      res.status(403).json({ error: 'Esta gravação é privada.' });
      return;
    }
    const resolved = safeUploadPath(rec.fileName);
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Arquivo de gravação indisponível.' });
      return;
    }
    if (req.query.download === '1') {
      const ext = path.extname(rec.fileName) || '.webm';
      res.download(resolved, `${rec.title.replace(/[^a-zA-Z0-9_-]/g, '_')}${ext}`);
      return;
    }
    streamFileWithRange(req, res, resolved, rec.mimeType || 'video/webm');
  });

  // ---------------- ACHIEVEMENTS ----------------
  router.get('/achievements', requireAuth, (req: AuthedRequest, res: Response) => {
    const targetId = typeof req.query.userId === 'string' ? req.query.userId : req.userId!;
    res.json({ achievements: getUserAchievementsPayload(targetId) });
  });

  router.post('/achievements/discover-channels', requireAuth, (req: AuthedRequest, res: Response) => {
    const unlockedNow = unlockUserAchievement(req.userId!, 'discover_channels');
    res.json({ unlockedNow, achievements: getUserAchievementsPayload(req.userId!) });
  });

  // ---------------- ACHIEVEMENT THEMES ----------------
  router.get('/themes', requireAuth, (req: AuthedRequest, res: Response) => {
    const userRow = db
      .prepare('SELECT selectedTheme FROM users WHERE id = ?')
      .get(req.userId) as { selectedTheme?: string } | undefined;
    const unlockedCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM achievements WHERE userId = ?').get(req.userId) as {
        cnt: number;
      }
    ).cnt;
    const themes = computeAvailableThemes(unlockedCount);
    const current =
      userRow?.selectedTheme && canSelectTheme(userRow.selectedTheme, unlockedCount)
        ? (userRow.selectedTheme as AppThemeId)
        : 'original';

    res.json({
      selectedTheme: current,
      unlockedCount,
      themes,
    });
  });

  router.put('/themes/select', requireAuth, (req: AuthedRequest, res: Response) => {
    const themeId = String(req.body?.themeId || 'original');
    const unlockedCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM achievements WHERE userId = ?').get(req.userId) as {
        cnt: number;
      }
    ).cnt;

    if (!canSelectTheme(themeId, unlockedCount)) {
      res.status(403).json({
        error: 'Este tema ainda está bloqueado. Desbloqueie mais conquistas para usá-lo.',
      });
      return;
    }

    db.prepare('UPDATE users SET selectedTheme = ? WHERE id = ?').run(themeId, req.userId);
    const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId);
    res.json({
      selectedTheme: themeId,
      unlockedCount,
      themes: computeAvailableThemes(unlockedCount),
      user: publicUserProjection(updatedUser),
    });
  });

  // ---------------- USERS, PROFILES, FRIENDS & FOLLOWERS ----------------
  router.get('/users/search', requireAuth, (req: AuthedRequest, res: Response) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const rows = q
      ? (db
          .prepare(
            `SELECT * FROM users WHERE isBanned = 0 AND (LOWER(username) LIKE ? OR LOWER(displayName) LIKE ?) ORDER BY displayName LIMIT 25`
          )
          .all(`%${q}%`, `%${q}%`) as any[])
      : (db.prepare(`SELECT * FROM users WHERE isBanned = 0 ORDER BY displayName LIMIT 25`).all() as any[]);
    res.json({ users: rows.map(publicUserProjection) });
  });

  router.put('/users/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const { displayName, username, bio, avatarUrl, bannerUrl } = req.body || {};
    const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId) as any;
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    let nextUsername = current.username;
    if (typeof username === 'string' && username.trim()) {
      const cleaned = sanitizeUsername(username);
      if (cleaned.length < 3) {
        res.status(400).json({ error: 'Nick inválido (mínimo 3 caracteres).' });
        return;
      }
      const conflict = db
        .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
        .get(cleaned, req.userId);
      if (conflict) {
        res.status(409).json({ error: 'Este nick já está em uso.' });
        return;
      }
      nextUsername = cleaned;
    }

    db.prepare(
      `UPDATE users SET displayName = ?, username = ?, bio = ?, avatarUrl = ?, bannerUrl = ? WHERE id = ?`
    ).run(
      typeof displayName === 'string' && displayName.trim() ? displayName.trim() : current.displayName,
      nextUsername,
      typeof bio === 'string' ? bio.trim() : current.bio,
      typeof avatarUrl === 'string' && avatarUrl ? avatarUrl : current.avatarUrl,
      typeof bannerUrl === 'string' && bannerUrl ? bannerUrl : current.bannerUrl,
      req.userId
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId);
    res.json({ user: publicUserProjection(updated) });
  });

  router.get('/users/:id', (req: AuthedRequest, res: Response) => {
    const targetId = String(req.params.id);
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as any;
    if (!userRow) {
      res.status(404).json({ error: 'Perfil não encontrado.' });
      return;
    }
    const followersCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM followers WHERE followingId = ?').get(targetId) as { cnt: number }
    ).cnt;
    const followingCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM followers WHERE followerId = ?').get(targetId) as { cnt: number }
    ).cnt;
    const friendsCount = (
      db
        .prepare(
          `SELECT COUNT(*) as cnt FROM friendships WHERE status = 'accepted' AND (requesterId = ? OR addresseeId = ?)`
        )
        .get(targetId, targetId) as { cnt: number }
    ).cnt;

    const viewerId = req.userId || null;
    const isFollowing = viewerId
      ? Boolean(
          db
            .prepare('SELECT 1 FROM followers WHERE followerId = ? AND followingId = ?')
            .get(viewerId, targetId)
        )
      : false;

    let friendshipStatus: 'none' | 'friends' | 'outgoing_pending' | 'incoming_pending' = 'none';
    if (viewerId && viewerId !== targetId) {
      const fr = db
        .prepare(
          `SELECT * FROM friendships WHERE (requesterId = ? AND addresseeId = ?) OR (requesterId = ? AND addresseeId = ?)`
        )
        .get(viewerId, targetId, targetId, viewerId) as any;
      if (fr) {
        if (fr.status === 'accepted') friendshipStatus = 'friends';
        else if (fr.status === 'pending') {
          friendshipStatus = fr.requesterId === viewerId ? 'outgoing_pending' : 'incoming_pending';
        }
      }
    }

    const achievements = getUserAchievementsPayload(targetId);

    const channels = db
      .prepare(
        `SELECT c.*, cm.role FROM channels c JOIN channel_members cm ON cm.channelId = c.id WHERE cm.userId = ? ORDER BY c.createdAt DESC`
      )
      .all(targetId);

    res.json({
      user: publicUserProjection(userRow),
      stats: { followersCount, followingCount, friendsCount },
      isFollowing,
      friendshipStatus,
      achievements,
      channels,
    });
  });

  router.post('/users/:id/follow', requireAuth, (req: AuthedRequest, res: Response) => {
    const targetId = String(req.params.id);
    if (targetId === req.userId) {
      res.status(400).json({ error: 'Você não pode seguir a si mesmo.' });
      return;
    }
    db.prepare(
      `INSERT OR IGNORE INTO followers (followerId, followingId, createdAt) VALUES (?, ?, ?)`
    ).run(req.userId, targetId, new Date().toISOString());

    const followersCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM followers WHERE followingId = ?').get(targetId) as { cnt: number }
    ).cnt;
    if (followersCount >= 10) {
      unlockUserAchievement(targetId, 'most_popular');
    }

    const actor = db.prepare('SELECT displayName FROM users WHERE id = ?').get(req.userId) as any;
    createNotification(
      targetId,
      'new_follower',
      'Novo seguidor',
      `${actor?.displayName || 'Alguém'} começou a seguir você.`,
      'profile',
      req.userId!
    );
    res.json({ following: true, followersCount });
  });

  router.delete('/users/:id/follow', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM followers WHERE followerId = ? AND followingId = ?').run(
      req.userId,
      req.params.id
    );
    res.json({ following: false });
  });

  router.get('/friends', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.userId!;
    const friendRows = db
      .prepare(
        `SELECT u.*, f.id as friendshipId FROM friendships f
         JOIN users u ON (CASE WHEN f.requesterId = ? THEN f.addresseeId ELSE f.requesterId END) = u.id
         WHERE f.status = 'accepted' AND (f.requesterId = ? OR f.addresseeId = ?)`
      )
      .all(uid, uid, uid) as any[];

    const incomingRows = db
      .prepare(
        `SELECT u.*, f.id as friendshipId, f.createdAt as requestedAt FROM friendships f
         JOIN users u ON f.requesterId = u.id
         WHERE f.status = 'pending' AND f.addresseeId = ?`
      )
      .all(uid) as any[];

    const outgoingRows = db
      .prepare(
        `SELECT u.*, f.id as friendshipId, f.createdAt as requestedAt FROM friendships f
         JOIN users u ON f.addresseeId = u.id
         WHERE f.status = 'pending' AND f.requesterId = ?`
      )
      .all(uid) as any[];

    const followingRows = db
      .prepare(
        `SELECT u.* FROM followers fl JOIN users u ON fl.followingId = u.id WHERE fl.followerId = ?`
      )
      .all(uid) as any[];

    const followerRows = db
      .prepare(
        `SELECT u.* FROM followers fl JOIN users u ON fl.followerId = u.id WHERE fl.followingId = ?`
      )
      .all(uid) as any[];

    res.json({
      friends: friendRows.map((r) => ({ ...publicUserProjection(r), friendshipId: r.friendshipId })),
      incomingRequests: incomingRows.map((r) => ({
        ...publicUserProjection(r),
        friendshipId: r.friendshipId,
        requestedAt: r.requestedAt,
      })),
      outgoingRequests: outgoingRows.map((r) => ({
        ...publicUserProjection(r),
        friendshipId: r.friendshipId,
        requestedAt: r.requestedAt,
      })),
      following: followingRows.map(publicUserProjection),
      followers: followerRows.map(publicUserProjection),
    });
  });

  router.post('/friends/request', requireAuth, (req: AuthedRequest, res: Response) => {
    const { targetUserId, inviteCode } = req.body || {};
    let target: any;
    if (typeof inviteCode === 'string' && inviteCode.trim()) {
      target = db
        .prepare('SELECT * FROM users WHERE UPPER(inviteCode) = ? AND isBanned = 0')
        .get(inviteCode.trim().toUpperCase());
    } else if (typeof targetUserId === 'string') {
      target = db.prepare('SELECT * FROM users WHERE id = ? AND isBanned = 0').get(targetUserId);
    }

    if (!target) {
      res.status(404).json({ error: 'Usuário ou código de convite não encontrado.' });
      return;
    }
    if (target.id === req.userId) {
      res.status(400).json({ error: 'Você não pode adicionar a si mesmo.' });
      return;
    }

    const existing = db
      .prepare(
        `SELECT * FROM friendships WHERE (requesterId = ? AND addresseeId = ?) OR (requesterId = ? AND addresseeId = ?)`
      )
      .get(req.userId, target.id, target.id, req.userId) as any;

    if (existing) {
      if (existing.status === 'accepted') {
        res.status(409).json({ error: 'Vocês já são amigos.' });
        return;
      }
      if (existing.status === 'pending') {
        res.status(409).json({ error: 'Já existe uma solicitação pendente.' });
        return;
      }
      db.prepare(`UPDATE friendships SET requesterId = ?, addresseeId = ?, status = 'pending', createdAt = ? WHERE id = ?`).run(
        req.userId,
        target.id,
        new Date().toISOString(),
        existing.id
      );
    } else {
      db.prepare(
        `INSERT INTO friendships (id, requesterId, addresseeId, status, createdAt) VALUES (?, ?, ?, 'pending', ?)`
      ).run(`fr_${crypto.randomUUID().slice(0, 10)}`, req.userId, target.id, new Date().toISOString());
    }

    const actor = db.prepare('SELECT displayName FROM users WHERE id = ?').get(req.userId) as any;
    createNotification(
      target.id,
      'friend_request',
      'Solicitação de amizade',
      `${actor?.displayName || 'Alguém'} enviou um pedido de amizade.`,
      'friends',
      req.userId!
    );
    res.status(201).json({ ok: true, target: publicUserProjection(target) });
  });

  router.post('/friends/respond', requireAuth, (req: AuthedRequest, res: Response) => {
    const { friendshipId, requesterId, accept } = req.body || {};
    const fr = friendshipId
      ? (db.prepare('SELECT * FROM friendships WHERE id = ? AND addresseeId = ?').get(friendshipId, req.userId) as any)
      : (db
          .prepare(`SELECT * FROM friendships WHERE requesterId = ? AND addresseeId = ? AND status = 'pending'`)
          .get(requesterId, req.userId) as any);

    if (!fr) {
      res.status(404).json({ error: 'Solicitação não encontrada.' });
      return;
    }
    const nextStatus = accept ? 'accepted' : 'declined';
    db.prepare('UPDATE friendships SET status = ? WHERE id = ?').run(nextStatus, fr.id);

    if (accept) {
      unlockUserAchievement(fr.requesterId, 'first_friend');
      unlockUserAchievement(fr.addresseeId, 'first_friend');

      const actor = db.prepare('SELECT displayName FROM users WHERE id = ?').get(req.userId) as any;
      createNotification(
        fr.requesterId,
        'friend_accepted',
        'Amizade aceita',
        `${actor?.displayName || 'Alguém'} aceitou seu pedido de amizade.`,
        'profile',
        req.userId!
      );
      db.prepare(
        `UPDATE conversations SET status = 'active' WHERE (userAId = ? AND userBId = ?) OR (userAId = ? AND userBId = ?)`
      ).run(fr.requesterId, fr.addresseeId, fr.addresseeId, fr.requesterId);
    }
    res.json({ status: nextStatus });
  });

  router.delete('/friends/:friendUserId', requireAuth, (req: AuthedRequest, res: Response) => {
    const other = req.params.friendUserId;
    db.prepare(
      `DELETE FROM friendships WHERE (requesterId = ? AND addresseeId = ?) OR (requesterId = ? AND addresseeId = ?)`
    ).run(req.userId, other, other, req.userId);
    res.json({ ok: true });
  });

  // ---------------- POSTS, DEVOTIONALS & TESTIMONIES ----------------
  router.get('/posts', (req: AuthedRequest, res: Response) => {
    const { type, authorId, channelId, includeDrafts } = req.query;
    const rows = db
      .prepare(
        `SELECT p.*, u.username as authorUsername, u.displayName as authorDisplayName, u.avatarUrl as authorAvatarUrl,
                c.name as channelName,
                (SELECT COUNT(*) FROM post_likes pl WHERE pl.postId = p.id) as likesCount,
                (SELECT COUNT(*) FROM post_comments pc WHERE pc.postId = p.id) as commentsCount
         FROM posts p
         JOIN users u ON u.id = p.authorId
         LEFT JOIN channels c ON c.id = p.channelId
         WHERE u.isBanned = 0
         ORDER BY p.createdAt DESC`
      )
      .all() as any[];

    const viewerId = req.userId || null;
    const filtered = rows.filter((p) => {
      if (type && p.type !== type) return false;
      if (authorId && p.authorId !== authorId) return false;
      if (channelId && p.channelId !== channelId) return false;
      if (p.status === 'draft' && includeDrafts !== '1') return false;

      const isFriend = viewerId && viewerId !== p.authorId ? areFriends(viewerId, p.authorId) : false;
      const inChannel = viewerId && p.channelId ? isChannelMember(p.channelId, viewerId) : false;
      return canAccessPost(
        { authorId: p.authorId, visibility: p.visibility, status: p.status, channelId: p.channelId },
        viewerId,
        isFriend,
        inChannel
      );
    });

    const likedSet = new Set<string>();
    if (viewerId) {
      const liked = db.prepare('SELECT postId FROM post_likes WHERE userId = ?').all(viewerId) as { postId: string }[];
      for (const l of liked) likedSet.add(l.postId);
    }

    res.json({
      posts: filtered.map((p) => ({
        ...p,
        musicSuggestions: JSON.parse(p.musicSuggestionsJson || '[]'),
        likedByMe: likedSet.has(p.id),
      })),
    });
  });

  router.get('/posts/:id', (req: AuthedRequest, res: Response) => {
    const post = db
      .prepare(
        `SELECT p.*, u.username as authorUsername, u.displayName as authorDisplayName, u.avatarUrl as authorAvatarUrl,
                c.name as channelName,
                (SELECT COUNT(*) FROM post_likes pl WHERE pl.postId = p.id) as likesCount
         FROM posts p
         JOIN users u ON u.id = p.authorId
         LEFT JOIN channels c ON c.id = p.channelId
         WHERE p.id = ?`
      )
      .get(req.params.id) as any;

    if (!post) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }
    const viewerId = req.userId || null;
    const isFriend = viewerId && viewerId !== post.authorId ? areFriends(viewerId, post.authorId) : false;
    const inChannel = viewerId && post.channelId ? isChannelMember(post.channelId, viewerId) : false;
    if (
      !canAccessPost(
        { authorId: post.authorId, visibility: post.visibility, status: post.status, channelId: post.channelId },
        viewerId,
        isFriend,
        inChannel
      )
    ) {
      res.status(403).json({ error: 'Sem permissão para visualizar esta publicação.' });
      return;
    }

    const comments = db
      .prepare(
        `SELECT pc.*, u.username as authorUsername, u.displayName as authorDisplayName, u.avatarUrl as authorAvatarUrl
         FROM post_comments pc JOIN users u ON u.id = pc.authorId
         WHERE pc.postId = ? ORDER BY pc.createdAt ASC`
      )
      .all(post.id);

    const likedByMe = viewerId
      ? Boolean(db.prepare('SELECT 1 FROM post_likes WHERE postId = ? AND userId = ?').get(post.id, viewerId))
      : false;

    res.json({
      post: {
        ...post,
        musicSuggestions: JSON.parse(post.musicSuggestionsJson || '[]'),
        likedByMe,
        commentsCount: comments.length,
      },
      comments,
    });
  });

  router.post('/posts', requireAuth, (req: AuthedRequest, res: Response) => {
    const { type, title, content, verseRef, musicSuggestions, imageUrl, visibility, status, channelId } =
      req.body || {};
    const validType = ['post', 'devotional', 'testimony'].includes(type) ? type : 'post';
    const cleanContent = String(content || '').trim();
    if (!cleanContent) {
      res.status(400).json({ error: 'Escreva o conteúdo da publicação.' });
      return;
    }
    if (channelId && !isChannelMember(channelId, req.userId!)) {
      res.status(403).json({ error: 'Entre no canal antes de publicar nele.' });
      return;
    }
    const postStatus = status === 'draft' ? 'draft' : 'published';
    const postVis =
      postStatus === 'draft'
        ? 'draft'
        : ['public', 'friends', 'channel'].includes(visibility)
          ? visibility
          : channelId
            ? 'channel'
            : 'public';

    const id = `pst_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO posts (id, authorId, channelId, type, title, content, verseRef, musicSuggestionsJson, imageUrl, visibility, status, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.userId,
      channelId || null,
      validType,
      String(title || '').trim(),
      cleanContent,
      String(verseRef || '').trim(),
      JSON.stringify(Array.isArray(musicSuggestions) ? musicSuggestions : []),
      String(imageUrl || '').trim(),
      postVis,
      postStatus,
      now,
      now
    );

    if (postStatus === 'published') {
      if (validType === 'devotional') {
        unlockUserAchievement(req.userId!, 'first_devotional');
      } else if (validType === 'testimony') {
        unlockUserAchievement(req.userId!, 'first_testimony');
      }
      if (channelId) {
        const ch = db.prepare('SELECT name FROM channels WHERE id = ?').get(channelId) as any;
        const members = db
          .prepare('SELECT userId FROM channel_members WHERE channelId = ? AND userId != ?')
          .all(channelId, req.userId) as { userId: string }[];
        const actor = db.prepare('SELECT displayName FROM users WHERE id = ?').get(req.userId) as any;
        for (const m of members) {
          createNotification(
            m.userId,
            'channel_event',
            `Nova atividade em ${ch?.name || 'canal'}`,
            `${actor?.displayName || 'Membro'} publicou ${validType === 'devotional' ? 'um devocional' : 'uma mensagem'} no canal.`,
            'channel',
            channelId
          );
        }
      }
    }

    res.status(201).json({ id });
  });

  router.put('/posts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const existing = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }
    if (existing.authorId !== req.userId) {
      res.status(403).json({ error: 'Somente o autor pode editar esta publicação.' });
      return;
    }
    const { title, content, verseRef, musicSuggestions, imageUrl, visibility, status } = req.body || {};
    const nextStatus = status === 'draft' ? 'draft' : status === 'published' ? 'published' : existing.status;
    const nextVis =
      nextStatus === 'draft'
        ? 'draft'
        : ['public', 'friends', 'channel'].includes(visibility)
          ? visibility
          : existing.visibility === 'draft'
            ? 'public'
            : existing.visibility;

    db.prepare(`
      UPDATE posts SET title = ?, content = ?, verseRef = ?, musicSuggestionsJson = ?, imageUrl = ?, visibility = ?, status = ?, updatedAt = ?
      WHERE id = ?
    `).run(
      typeof title === 'string' ? title.trim() : existing.title,
      typeof content === 'string' && content.trim() ? content.trim() : existing.content,
      typeof verseRef === 'string' ? verseRef.trim() : existing.verseRef,
      Array.isArray(musicSuggestions) ? JSON.stringify(musicSuggestions) : existing.musicSuggestionsJson,
      typeof imageUrl === 'string' ? imageUrl.trim() : existing.imageUrl,
      nextVis,
      nextStatus,
      new Date().toISOString(),
      existing.id
    );

    if (nextStatus === 'published') {
      if (existing.type === 'devotional') {
        unlockUserAchievement(req.userId!, 'first_devotional');
      } else if (existing.type === 'testimony') {
        unlockUserAchievement(req.userId!, 'first_testimony');
      }
    }
    res.json({ ok: true });
  });

  router.delete('/posts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const existing = db.prepare('SELECT authorId FROM posts WHERE id = ?').get(req.params.id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }
    if (existing.authorId !== req.userId && !isAdminOrModerator(req.userRole)) {
      res.status(403).json({ error: 'Somente o autor pode excluir.' });
      return;
    }
    db.prepare('DELETE FROM posts WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  router.post('/posts/:id/like', requireAuth, (req: AuthedRequest, res: Response) => {
    const postId = String(req.params.id);
    const post = db.prepare('SELECT id, authorId, title FROM posts WHERE id = ?').get(postId) as any;
    if (!post) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }
    const exists = db.prepare('SELECT 1 FROM post_likes WHERE postId = ? AND userId = ?').get(postId, req.userId);
    if (exists) {
      db.prepare('DELETE FROM post_likes WHERE postId = ? AND userId = ?').run(postId, req.userId);
    } else {
      db.prepare('INSERT INTO post_likes (postId, userId, createdAt) VALUES (?, ?, ?)').run(
        postId,
        req.userId,
        new Date().toISOString()
      );
      unlockUserAchievement(req.userId!, 'first_like');

      if (post.authorId !== req.userId) {
        const actor = db.prepare('SELECT displayName FROM users WHERE id = ?').get(req.userId) as any;
        createNotification(
          post.authorId,
          'post_like',
          'Curtida recebida',
          `${actor?.displayName || 'Alguém'} curtiu sua publicação${post.title ? ` "${post.title}"` : ''}.`,
          'post',
          postId
        );
      }
    }
    const count = (db.prepare('SELECT COUNT(*) as cnt FROM post_likes WHERE postId = ?').get(postId) as any).cnt;
    res.json({ liked: !exists, likesCount: count });
  });

  router.post('/posts/:id/comments', requireAuth, (req: AuthedRequest, res: Response) => {
    const postId = String(req.params.id);
    const content = String(req.body?.content || '').trim();
    if (!content) {
      res.status(400).json({ error: 'Escreva um comentário.' });
      return;
    }
    const id = `cmt_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    db.prepare('INSERT INTO post_comments (id, postId, authorId, content, createdAt) VALUES (?, ?, ?, ?, ?)').run(
      id,
      postId,
      req.userId,
      content,
      now
    );
    const post = db.prepare('SELECT authorId FROM posts WHERE id = ?').get(postId) as any;
    if (post && post.authorId !== req.userId) {
      const actor = db.prepare('SELECT displayName FROM users WHERE id = ?').get(req.userId) as any;
      createNotification(
        post.authorId,
        'post_comment',
        'Novo comentário',
        `${actor?.displayName || 'Alguém'} comentou: "${content.slice(0, 60)}"`,
        'post',
        postId
      );
    }
    const comment = db
      .prepare(
        `SELECT pc.*, u.username as authorUsername, u.displayName as authorDisplayName, u.avatarUrl as authorAvatarUrl
         FROM post_comments pc JOIN users u ON u.id = pc.authorId WHERE pc.id = ?`
      )
      .get(id);
    res.status(201).json({ comment });
  });

  router.post('/ai/devotional', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { mode, topicOrDraft, currentTitle } = req.body || {};
      if (!String(topicOrDraft || '').trim()) {
        res.status(400).json({ error: 'Informe um tema ou texto para o assistente.' });
        return;
      }
      const result = await assistDevotional({
        mode: mode === 'improve' ? 'improve' : 'generate',
        topicOrDraft: String(topicOrDraft),
        currentTitle: currentTitle ? String(currentTitle) : undefined,
      });
      res.json(result);
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Falha ao consultar assistente de IA.' });
    }
  });

  // ---------------- CONVERSATIONS & PRIVATE MESSAGES ----------------
  router.get('/conversations', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.userId!;
    const rows = db
      .prepare(
        `SELECT c.*,
                ua.displayName as userADisplayName, ua.username as userAUsername, ua.avatarUrl as userAAvatarUrl,
                ub.displayName as userBDisplayName, ub.username as userBUsername, ub.avatarUrl as userBAvatarUrl,
                (SELECT content FROM messages m WHERE m.conversationId = c.id ORDER BY m.createdAt DESC LIMIT 1) as lastMessage,
                (SELECT COUNT(*) FROM messages m WHERE m.conversationId = c.id AND m.senderId != ? AND m.readAt IS NULL) as unreadCount
         FROM conversations c
         JOIN users ua ON ua.id = c.userAId
         JOIN users ub ON ub.id = c.userBId
         WHERE c.userAId = ? OR c.userBId = ?
         ORDER BY c.updatedAt DESC`
      )
      .all(uid, uid, uid) as any[];

    const formatted = rows.map((r) => {
      const isA = r.userAId === uid;
      return {
        id: r.id,
        status: r.status,
        initiatedBy: r.initiatedBy,
        isIncomingRequest: r.status === 'pending' && r.initiatedBy !== uid,
        otherUser: {
          id: isA ? r.userBId : r.userAId,
          displayName: isA ? r.userBDisplayName : r.userADisplayName,
          username: isA ? r.userBUsername : r.userAUsername,
          avatarUrl: isA ? r.userBAvatarUrl : r.userAAvatarUrl,
        },
        lastMessage: r.lastMessage || '',
        unreadCount: r.unreadCount || 0,
        updatedAt: r.updatedAt,
      };
    });

    res.json({ conversations: formatted });
  });

  router.get('/conversations/:id/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id) as any;
    if (!conv || (conv.userAId !== req.userId && conv.userBId !== req.userId)) {
      res.status(403).json({ error: 'Acesso negado à conversa.' });
      return;
    }
    db.prepare(`UPDATE messages SET readAt = ? WHERE conversationId = ? AND senderId != ? AND readAt IS NULL`).run(
      new Date().toISOString(),
      conv.id,
      req.userId
    );
    const messages = db
      .prepare(
        `SELECT m.*, u.displayName as senderDisplayName, u.avatarUrl as senderAvatarUrl
         FROM messages m JOIN users u ON u.id = m.senderId
         WHERE m.conversationId = ? ORDER BY m.createdAt ASC`
      )
      .all(conv.id);
    res.json({ conversation: conv, messages });
  });

  router.post('/conversations/send', requireAuth, (req: AuthedRequest, res: Response) => {
    const { recipientId, content, attachmentType, attachmentId, attachmentUrl } = req.body || {};
    const senderId = req.userId!;
    const cleanContent = String(content || '').trim();
    if (!recipientId || !cleanContent) {
      res.status(400).json({ error: 'Destinatário e mensagem são obrigatórios.' });
      return;
    }
    if (recipientId === senderId) {
      res.status(400).json({ error: 'Não é possível enviar mensagem para si mesmo.' });
      return;
    }
    const recipient = db.prepare('SELECT id FROM users WHERE id = ? AND isBanned = 0').get(recipientId);
    if (!recipient) {
      res.status(404).json({ error: 'Usuário destinatário não encontrado.' });
      return;
    }

    const [userAId, userBId] = [senderId, recipientId].sort();
    let conv = db
      .prepare('SELECT * FROM conversations WHERE userAId = ? AND userBId = ?')
      .get(userAId, userBId) as any;

    const friends = areFriends(senderId, recipientId);
    const now = new Date().toISOString();

    if (!conv) {
      const status = friends ? 'active' : 'pending';
      const convId = `cnv_${crypto.randomUUID().slice(0, 12)}`;
      db.prepare(
        `INSERT INTO conversations (id, userAId, userBId, status, initiatedBy, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(convId, userAId, userBId, status, senderId, now, now);
      conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
    } else if (conv.status === 'declined') {
      res.status(403).json({ error: 'O destinatário recusou esta solicitação de conversa.' });
      return;
    } else if (conv.status === 'pending' && !friends) {
      const msgCount = (
        db.prepare('SELECT COUNT(*) as cnt FROM messages WHERE conversationId = ?').get(conv.id) as any
      ).cnt;
      if (msgCount >= 1 && conv.initiatedBy === senderId) {
        res.status(403).json({
          error: 'Aguarde o destinatário aceitar sua primeira mensagem para enviar novas mensagens.',
        });
        return;
      }
    }

    const msgId = `msg_${crypto.randomUUID().slice(0, 12)}`;
    db.prepare(
      `INSERT INTO messages (id, conversationId, senderId, content, attachmentType, attachmentId, attachmentUrl, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      msgId,
      conv.id,
      senderId,
      cleanContent,
      attachmentType || null,
      attachmentId || null,
      attachmentUrl || null,
      now
    );
    db.prepare('UPDATE conversations SET updatedAt = ? WHERE id = ?').run(now, conv.id);

    const fullMsg = db
      .prepare(
        `SELECT m.*, u.displayName as senderDisplayName, u.avatarUrl as senderAvatarUrl
         FROM messages m JOIN users u ON u.id = m.senderId WHERE m.id = ?`
      )
      .get(msgId);

    sendToUser(recipientId, 'dm:message', { conversationId: conv.id, message: fullMsg, status: conv.status });
    sendToUser(senderId, 'dm:message', { conversationId: conv.id, message: fullMsg, status: conv.status });

    const sender = db.prepare('SELECT displayName FROM users WHERE id = ?').get(senderId) as any;
    createNotification(
      recipientId,
      conv.status === 'pending' ? 'dm_request' : 'dm_message',
      conv.status === 'pending' ? 'Nova solicitação de mensagem' : 'Nova mensagem privada',
      `${sender?.displayName || 'Alguém'}: "${cleanContent.slice(0, 60)}"`,
      'messages',
      conv.id
    );

    res.status(201).json({ conversationId: conv.id, status: conv.status, message: fullMsg });
  });

  router.post('/conversations/:id/respond', requireAuth, (req: AuthedRequest, res: Response) => {
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id) as any;
    if (!conv || (conv.userAId !== req.userId && conv.userBId !== req.userId)) {
      res.status(404).json({ error: 'Conversa não encontrada.' });
      return;
    }
    if (conv.initiatedBy === req.userId) {
      res.status(403).json({ error: 'Apenas o destinatário pode aceitar ou recusar.' });
      return;
    }
    const nextStatus = req.body?.accept ? 'active' : 'declined';
    db.prepare('UPDATE conversations SET status = ?, updatedAt = ? WHERE id = ?').run(
      nextStatus,
      new Date().toISOString(),
      conv.id
    );
    sendToUser(conv.initiatedBy, 'dm:request_updated', { conversationId: conv.id, status: nextStatus });
    res.json({ status: nextStatus });
  });

  // ---------------- CHANNELS, INVITES & DEVOTIONAL ROULETTE ----------------
  router.get('/channels', (req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT c.*, u.displayName as creatorName,
                (SELECT COUNT(*) FROM channel_members cm WHERE cm.channelId = c.id) as membersCount
         FROM channels c JOIN users u ON u.id = c.creatorId ORDER BY c.createdAt DESC`
      )
      .all() as any[];

    const mySet = new Set<string>();
    if (req.userId) {
      const mine = db
        .prepare('SELECT channelId FROM channel_members WHERE userId = ?')
        .all(req.userId) as { channelId: string }[];
      for (const m of mine) mySet.add(m.channelId);
    }

    const visible = rows.filter(
      (c) => c.visibility !== 'private' || mySet.has(c.id) || c.creatorId === req.userId
    );

    res.json({
      channels: visible.map((c) => ({ ...c, isMember: mySet.has(c.id) })),
    });
  });

  router.get('/channels/invites/mine', requireAuth, (req: AuthedRequest, res: Response) => {
    const invites = db
      .prepare(
        `SELECT ci.*, c.name as channelName, c.avatarUrl as channelAvatarUrl, u.displayName as inviterName
         FROM channel_invites ci
         JOIN channels c ON c.id = ci.channelId
         JOIN users u ON u.id = ci.inviterId
         WHERE ci.inviteeId = ? AND ci.status = 'pending'
         ORDER BY ci.createdAt DESC`
      )
      .all(req.userId);
    res.json({ invites });
  });

  router.post('/channels/invites/:inviteId/respond', requireAuth, (req: AuthedRequest, res: Response) => {
    const invite = db
      .prepare('SELECT * FROM channel_invites WHERE id = ? AND inviteeId = ?')
      .get(req.params.inviteId, req.userId) as any;
    if (!invite) {
      res.status(404).json({ error: 'Convite não encontrado.' });
      return;
    }
    const accept = Boolean(req.body?.accept);
    const status = accept ? 'accepted' : 'declined';
    db.prepare('UPDATE channel_invites SET status = ? WHERE id = ?').run(status, invite.id);
    if (accept) {
      db.prepare(
        `INSERT OR IGNORE INTO channel_members (channelId, userId, role, participatesInRoulette, joinedAt) VALUES (?, ?, 'member', 1, ?)`
      ).run(invite.channelId, req.userId, new Date().toISOString());
      unlockUserAchievement(req.userId!, 'welcome_channel');
    }
    res.json({ status });
  });

  router.post('/channels', requireAuth, (req: AuthedRequest, res: Response) => {
    const { name, description, avatarUrl, bannerUrl, visibility, meetingDay, meetingTime } =
      req.body || {};
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      res.status(400).json({ error: 'Informe o nome do canal.' });
      return;
    }
    const chVis = visibility === 'private' ? 'private' : 'public';
    const chDay = String(meetingDay || 'Sábado').trim() || 'Sábado';
    const chTime = String(meetingTime || '19:30').trim() || '19:30';
    const id = `chn_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO channels (id, name, description, avatarUrl, bannerUrl, visibility, meetingDay, meetingTime, creatorId, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      cleanName,
      String(description || '').trim(),
      avatarUrl || '/src/assets/images/community_fellowship_cover_1796497608731.jpg',
      bannerUrl || '/src/assets/images/channel_worship_banner_1796497608387.jpg',
      chVis,
      chDay,
      chTime,
      req.userId,
      now
    );
    db.prepare(
      `INSERT INTO channel_members (channelId, userId, role, participatesInRoulette, joinedAt) VALUES (?, ?, 'admin', 1, ?)`
    ).run(id, req.userId, now);

    unlockUserAchievement(req.userId!, 'welcome_channel');
    res.status(201).json({ id });
  });

  router.get('/channels/:id', (req: AuthedRequest, res: Response) => {
    const ch = db
      .prepare(
        `SELECT c.*, u.displayName as creatorName FROM channels c JOIN users u ON u.id = c.creatorId WHERE c.id = ?`
      )
      .get(req.params.id) as any;
    if (!ch) {
      res.status(404).json({ error: 'Canal não encontrado.' });
      return;
    }

    const members = db
      .prepare(
        `SELECT u.id, u.username, u.displayName, u.avatarUrl, cm.role, cm.participatesInRoulette, cm.joinedAt
         FROM channel_members cm JOIN users u ON u.id = cm.userId WHERE cm.channelId = ? ORDER BY cm.role ASC, u.displayName ASC`
      )
      .all(ch.id) as any[];

    const schedule = db
      .prepare(
        `SELECT s.*, u.displayName as leaderName, u.username as leaderUsername, u.avatarUrl as leaderAvatarUrl
         FROM channel_devotional_schedule s JOIN users u ON u.id = s.leaderUserId
         WHERE s.channelId = ? ORDER BY s.weekStartDate ASC`
      )
      .all(ch.id);

    const myMember = req.userId ? members.find((m) => m.id === req.userId) : null;

    res.json({
      channel: {
        ...ch,
        isMember: Boolean(myMember),
        myRole: myMember?.role || null,
        participatesInRoulette: myMember ? Boolean(myMember.participatesInRoulette) : false,
      },
      members,
      schedule,
    });
  });

  router.put('/channels/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const ch = db.prepare('SELECT * FROM channels WHERE id = ?').get(req.params.id) as any;
    if (!ch) {
      res.status(404).json({ error: 'Canal não encontrado.' });
      return;
    }
    const member = db
      .prepare('SELECT role FROM channel_members WHERE channelId = ? AND userId = ?')
      .get(ch.id, req.userId) as any;
    if (!member || (member.role !== 'admin' && ch.creatorId !== req.userId)) {
      res.status(403).json({ error: 'Apenas administradores do canal podem editar.' });
      return;
    }
    const { name, description, avatarUrl, bannerUrl, visibility, meetingDay, meetingTime } =
      req.body || {};
    db.prepare(
      `UPDATE channels SET name = ?, description = ?, avatarUrl = ?, bannerUrl = ?, visibility = ?, meetingDay = ?, meetingTime = ? WHERE id = ?`
    ).run(
      typeof name === 'string' && name.trim() ? name.trim() : ch.name,
      typeof description === 'string' ? description.trim() : ch.description,
      typeof avatarUrl === 'string' && avatarUrl ? avatarUrl : ch.avatarUrl,
      typeof bannerUrl === 'string' && bannerUrl ? bannerUrl : ch.bannerUrl,
      visibility === 'private' || visibility === 'public' ? visibility : ch.visibility || 'public',
      typeof meetingDay === 'string' && meetingDay.trim() ? meetingDay.trim() : ch.meetingDay || 'Sábado',
      typeof meetingTime === 'string' && meetingTime.trim() ? meetingTime.trim() : ch.meetingTime || '19:30',
      ch.id
    );
    res.json({ ok: true });
  });

  router.delete('/channels/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const channelId = String(req.params.id);
    const ch = db.prepare('SELECT id, name, creatorId FROM channels WHERE id = ?').get(channelId) as
      | { id: string; name: string; creatorId: string }
      | undefined;
    if (!ch) {
      res.status(404).json({ error: 'Canal não encontrado.' });
      return;
    }
    if (!canDeleteChannel(ch.creatorId, req.userId ?? null)) {
      res.status(403).json({ error: 'Apenas o dono do canal pode apagar este canal.' });
      return;
    }

    const deleteTx = db.transaction(() => {
      db.prepare('DELETE FROM posts WHERE channelId = ?').run(channelId);
      db.prepare('UPDATE calls SET channelId = NULL WHERE channelId = ?').run(channelId);
      db.prepare('DELETE FROM channel_devotional_schedule WHERE channelId = ?').run(channelId);
      db.prepare('DELETE FROM channel_invites WHERE channelId = ?').run(channelId);
      db.prepare('DELETE FROM channel_members WHERE channelId = ?').run(channelId);
      db.prepare('DELETE FROM channels WHERE id = ?').run(channelId);
    });
    deleteTx();

    res.json({ ok: true, deletedId: channelId });
  });

  router.post('/channels/:id/invite', requireAuth, (req: AuthedRequest, res: Response) => {
    const channelId = String(req.params.id);
    const { targetUserId, usernameOrCode } = req.body || {};
    const ch = db.prepare('SELECT * FROM channels WHERE id = ?').get(channelId) as any;
    if (!ch) {
      res.status(404).json({ error: 'Canal não encontrado.' });
      return;
    }
    if (!isChannelMember(channelId, req.userId!)) {
      res.status(403).json({ error: 'Entre no canal para convidar outras pessoas.' });
      return;
    }

    let target: any;
    if (targetUserId) {
      target = db.prepare('SELECT * FROM users WHERE id = ? AND isBanned = 0').get(targetUserId);
    } else if (usernameOrCode) {
      const clean = String(usernameOrCode).trim().toLowerCase();
      target = db
        .prepare('SELECT * FROM users WHERE (LOWER(username) = ? OR LOWER(inviteCode) = ?) AND isBanned = 0')
        .get(clean.replace(/^@/, ''), clean);
    }
    if (!target) {
      res.status(404).json({ error: 'Usuário não encontrado para convite.' });
      return;
    }
    if (isChannelMember(channelId, target.id)) {
      res.status(409).json({ error: 'Este usuário já faz parte do canal.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO channel_invites (id, channelId, inviterId, inviteeId, status, createdAt)
       VALUES (?, ?, ?, ?, 'pending', ?)
       ON CONFLICT(channelId, inviteeId) DO UPDATE SET inviterId = excluded.inviterId, status = 'pending', createdAt = excluded.createdAt`
    ).run(`chi_${crypto.randomUUID().slice(0, 10)}`, channelId, req.userId, target.id, now);

    const inviter = db.prepare('SELECT displayName FROM users WHERE id = ?').get(req.userId) as any;
    createNotification(
      target.id,
      'channel_invite',
      `Convite para o canal ${ch.name}`,
      `${inviter?.displayName || 'Alguém'} convidou você para participar do canal "${ch.name}".`,
      'channel',
      channelId
    );
    res.status(201).json({ ok: true, invitedUser: publicUserProjection(target) });
  });

  router.post('/channels/:id/join', requireAuth, (req: AuthedRequest, res: Response) => {
    const ch = db.prepare('SELECT id, name FROM channels WHERE id = ?').get(req.params.id) as any;
    if (!ch) {
      res.status(404).json({ error: 'Canal não encontrado.' });
      return;
    }
    db.prepare(
      `INSERT OR IGNORE INTO channel_members (channelId, userId, role, participatesInRoulette, joinedAt) VALUES (?, ?, 'member', 1, ?)`
    ).run(ch.id, req.userId, new Date().toISOString());
    unlockUserAchievement(req.userId!, 'welcome_channel');
    res.json({ joined: true });
  });

  router.post('/channels/:id/leave', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM channel_members WHERE channelId = ? AND userId = ?').run(
      req.params.id,
      req.userId
    );
    res.json({ joined: false });
  });

  router.put('/channels/:id/roulette-opt', requireAuth, (req: AuthedRequest, res: Response) => {
    const participates = req.body?.participates ? 1 : 0;
    db.prepare('UPDATE channel_members SET participatesInRoulette = ? WHERE channelId = ? AND userId = ?').run(
      participates,
      req.params.id,
      req.userId
    );
    res.json({ participates: Boolean(participates) });
  });

  router.post('/channels/:id/roulette', requireAuth, (req: AuthedRequest, res: Response) => {
    const channelId = String(req.params.id);
    const ch = db.prepare('SELECT * FROM channels WHERE id = ?').get(channelId) as any;
    if (!ch) {
      res.status(404).json({ error: 'Canal não encontrado.' });
      return;
    }
    const member = db
      .prepare('SELECT role FROM channel_members WHERE channelId = ? AND userId = ?')
      .get(channelId, req.userId) as any;
    if (!member || (member.role !== 'admin' && ch.creatorId !== req.userId)) {
      res.status(403).json({ error: 'Somente administradores podem girar a roleta de devocionais.' });
      return;
    }

    const candidates = db
      .prepare(
        `SELECT u.id as userId, u.displayName FROM channel_members cm JOIN users u ON u.id = cm.userId
         WHERE cm.channelId = ? AND cm.participatesInRoulette = 1`
      )
      .all(channelId) as { userId: string; displayName: string }[];

    if (candidates.length === 0) {
      res.status(400).json({ error: 'Não há membros participantes da roleta neste canal.' });
      return;
    }

    const weeksInput = Array.isArray(req.body?.weeks) ? (req.body.weeks as string[]) : [];
    const scheduledTime =
      typeof req.body?.scheduledTime === 'string' && /^\d{2}:\d{2}$/.test(req.body.scheduledTime)
        ? req.body.scheduledTime
        : '19:00';
    const weeks = weeksInput.length > 0 ? weeksInput : generateUpcomingDates(4);

    const existing = db
      .prepare('SELECT weekStartDate, leaderUserId FROM channel_devotional_schedule WHERE channelId = ? ORDER BY weekStartDate ASC')
      .all(channelId) as { weekStartDate: string; leaderUserId: string }[];

    const assignments = spinDevotionalRoulette(candidates, weeks, existing);
    if (assignments.length === 0) {
      res.status(409).json({
        error: 'Todas as datas selecionadas já possuem responsáveis definidos.',
      });
      return;
    }

    const now = new Date().toISOString();
    const insertSched = db.prepare(`
      INSERT INTO channel_devotional_schedule (id, channelId, weekStartDate, scheduledTime, leaderUserId, assignedById, theme, status, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?)
    `);

    for (const a of assignments) {
      insertSched.run(
        `sch_${crypto.randomUUID().slice(0, 10)}`,
        channelId,
        a.weekStartDate,
        scheduledTime,
        a.leaderUserId,
        req.userId,
        `Devocional — ${a.weekStartDate}`,
        now
      );

      createNotification(
        a.leaderUserId,
        'devotional_assigned',
        'Você foi escolhido para liderar o devocional!',
        `A roleta do canal "${ch.name}" escolheu você para o dia ${a.weekStartDate} às ${scheduledTime}.`,
        'channel',
        channelId
      );

      unlockUserAchievement(a.leaderUserId, 'the_chosen', {
        channelId,
        channelName: ch.name,
      });
    }

    res.status(201).json({ assignments });
  });

  router.post('/channels/:id/schedule', requireAuth, (req: AuthedRequest, res: Response) => {
    const channelId = String(req.params.id);
    const ch = db.prepare('SELECT * FROM channels WHERE id = ?').get(channelId) as any;
    const member = db
      .prepare('SELECT role FROM channel_members WHERE channelId = ? AND userId = ?')
      .get(channelId, req.userId) as any;
    if (!ch || !member || (member.role !== 'admin' && ch.creatorId !== req.userId)) {
      res.status(403).json({ error: 'Apenas administradores do canal podem agendar devocionais.' });
      return;
    }

    const { date, scheduledTime, leaderUserId, theme } = req.body || {};
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !leaderUserId) {
      res.status(400).json({ error: 'Informe data (AAAA-MM-DD) e líder do devocional.' });
      return;
    }
    const cleanTime =
      typeof scheduledTime === 'string' && /^\d{2}:\d{2}$/.test(scheduledTime)
        ? scheduledTime
        : '19:00';

    const id = `sch_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO channel_devotional_schedule (id, channelId, weekStartDate, scheduledTime, leaderUserId, assignedById, theme, status, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?)
      ON CONFLICT(channelId, weekStartDate) DO UPDATE SET
        scheduledTime = excluded.scheduledTime,
        leaderUserId = excluded.leaderUserId,
        theme = excluded.theme,
        remindedDay = 0,
        remindedHour = 0
    `).run(id, channelId, String(date), cleanTime, leaderUserId, req.userId, String(theme || `Devocional — ${date}`), now);

    createNotification(
      leaderUserId,
      'devotional_assigned',
      'Você foi escolhido para liderar o devocional!',
      `No canal "${ch.name}", você conduzirá o devocional de ${date} às ${cleanTime}.`,
      'channel',
      channelId
    );
    unlockUserAchievement(leaderUserId, 'the_chosen', {
      channelId,
      channelName: ch.name,
    });

    res.status(201).json({ ok: true });
  });

  router.delete('/channels/:id/schedule/:scheduleId', requireAuth, (req: AuthedRequest, res: Response) => {
    const ch = db.prepare('SELECT creatorId FROM channels WHERE id = ?').get(req.params.id) as any;
    const member = db
      .prepare('SELECT role FROM channel_members WHERE channelId = ? AND userId = ?')
      .get(req.params.id, req.userId) as any;
    if (!ch || !member || (member.role !== 'admin' && ch.creatorId !== req.userId)) {
      res.status(403).json({ error: 'Apenas administradores podem gerenciar o calendário.' });
      return;
    }
    db.prepare('DELETE FROM channel_devotional_schedule WHERE id = ? AND channelId = ?').run(
      req.params.scheduleId,
      req.params.id
    );
    res.json({ ok: true });
  });

  // ---------------- YOUTUBE-STYLE VIDEOS & PLAYLISTS ----------------
  router.get('/videos', (req: AuthedRequest, res: Response) => {
    const { ownerId, category, includeMine } = req.query;
    const rows = db
      .prepare(
        `SELECT v.*, u.username as ownerUsername, u.displayName as ownerDisplayName, u.avatarUrl as ownerAvatarUrl
         FROM videos v JOIN users u ON u.id = v.ownerId WHERE u.isBanned = 0 ORDER BY v.createdAt DESC`
      )
      .all() as any[];

    const viewerId = req.userId || null;
    const visible = rows.filter((v) => {
      if (ownerId && v.ownerId !== ownerId) return false;
      if (category && category !== 'Todos' && v.category !== category) return false;
      if (v.ownerId === viewerId && (includeMine === '1' || ownerId === viewerId)) return true;
      return v.visibility === 'public' && v.christianCheckStatus === 'approved';
    });

    res.json({
      videos: visible.map((v) => ({
        ...v,
        chapters: JSON.parse(v.chaptersJson || '[]'),
        videoStreamUrl: `/api/media/video/${v.id}`,
      })),
    });
  });

  router.get('/videos/:id', (req: AuthedRequest, res: Response) => {
    const v = db
      .prepare(
        `SELECT v.*, u.username as ownerUsername, u.displayName as ownerDisplayName, u.avatarUrl as ownerAvatarUrl
         FROM videos v JOIN users u ON u.id = v.ownerId WHERE v.id = ?`
      )
      .get(req.params.id) as any;
    if (!v) {
      res.status(404).json({ error: 'Vídeo não encontrado.' });
      return;
    }
    const token = typeof req.query.token === 'string' ? req.query.token : null;
    if (
      !canAccessVideo(
        { ownerId: v.ownerId, visibility: v.visibility, unlistedToken: v.unlistedToken },
        req.userId || null,
        token
      )
    ) {
      res.status(403).json({ error: 'Você não tem permissão para assistir a este vídeo.' });
      return;
    }
    db.prepare('UPDATE videos SET viewsCount = viewsCount + 1 WHERE id = ?').run(v.id);
    const streamTokenQuery = v.unlistedToken && v.ownerId !== req.userId ? `?token=${encodeURIComponent(v.unlistedToken)}` : '';
    res.json({
      video: {
        ...v,
        chapters: JSON.parse(v.chaptersJson || '[]'),
        videoStreamUrl: `/api/media/video/${v.id}${streamTokenQuery}`,
      },
    });
  });

  router.post('/videos/ai-analyze', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { title, description, transcript } = req.body || {};
      const suggestions = await analyzeVideoForChaptersAndMeta({
        title: String(title || ''),
        description: String(description || ''),
        transcript: String(transcript || ''),
      });
      res.json(suggestions);
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Erro ao analisar vídeo com IA.' });
    }
  });

  router.post('/videos', requireAuth, async (req: AuthedRequest, res: Response) => {
    const {
      title,
      description,
      thumbnailUrl,
      videoFileName,
      mimeType,
      category,
      ageRating,
      visibility,
      chapters,
      transcript,
      playlistId,
      requestHumanReview,
    } = req.body || {};

    if (!title || !videoFileName) {
      res.status(400).json({ error: 'Título e arquivo de vídeo MP4 são obrigatórios.' });
      return;
    }
    const resolved = safeUploadPath(String(videoFileName));
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(400).json({ error: 'Arquivo de vídeo não encontrado no servidor.' });
      return;
    }

    const vis: VideoVisibility = ['public', 'private', 'unlisted', 'draft'].includes(visibility)
      ? visibility
      : 'public';

    let checkStatus: 'approved' | 'rejected' | 'review_requested' = 'approved';
    let checkNote = 'Rascunho salvo.';

    if (vis !== 'draft') {
      if (requestHumanReview) {
        checkStatus = 'review_requested';
        checkNote = 'Enviado para revisão humana antes da exibição pública.';
      } else {
        try {
          const check = await verifyChristianVideoContent({
            title: String(title),
            description: String(description || ''),
            category: String(category || 'Ensino Bíblico'),
            transcript: String(transcript || ''),
          });
          if (!check.approved) {
            res.status(422).json({
              error: CHRISTIAN_REJECTION_MESSAGE,
              reason: check.reason,
              canRequestReview: true,
            });
            return;
          }
          checkNote = check.reason;
        } catch (err: any) {
          res.status(502).json({
            error: err?.message || 'Não foi possível concluir a verificação de conteúdo cristão.',
          });
          return;
        }
      }
    }

    const id = `vid_${crypto.randomUUID().slice(0, 12)}`;
    const unlistedToken = vis === 'unlisted' ? generateSecureToken(12) : null;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO videos (id, ownerId, title, description, thumbnailUrl, videoFileName, mimeType, category, ageRating, visibility, unlistedToken, chaptersJson, transcript, christianCheckStatus, christianCheckNote, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.userId,
      String(title).trim(),
      String(description || '').trim(),
      String(thumbnailUrl || '/src/assets/images/channel_worship_banner_1796497608387.jpg'),
      path.basename(String(videoFileName)),
      String(mimeType || 'video/mp4'),
      String(category || 'Ensino Bíblico'),
      String(ageRating || 'Livre'),
      vis,
      unlistedToken,
      JSON.stringify(Array.isArray(chapters) ? chapters : []),
      String(transcript || ''),
      checkStatus,
      checkNote,
      now
    );

    if (playlistId) {
      const pl = db.prepare('SELECT ownerId FROM playlists WHERE id = ?').get(playlistId) as any;
      if (pl && pl.ownerId === req.userId) {
        const maxPos = (
          db.prepare('SELECT COALESCE(MAX(position), -1) as m FROM playlist_items WHERE playlistId = ?').get(playlistId) as any
        ).m;
        db.prepare('INSERT OR IGNORE INTO playlist_items (id, playlistId, videoId, position) VALUES (?, ?, ?, ?)').run(
          crypto.randomUUID(),
          playlistId,
          id,
          maxPos + 1
        );
      }
    }

    res.status(201).json({ id, unlistedToken, checkStatus, checkNote });
  });

  router.put('/videos/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const v = db.prepare('SELECT * FROM videos WHERE id = ?').get(req.params.id) as any;
    if (!v) {
      res.status(404).json({ error: 'Vídeo não encontrado.' });
      return;
    }
    if (v.ownerId !== req.userId) {
      res.status(403).json({ error: 'Somente o proprietário pode editar este vídeo.' });
      return;
    }
    const { title, description, category, ageRating, visibility, chapters } = req.body || {};
    const nextVis: VideoVisibility = ['public', 'private', 'unlisted', 'draft'].includes(visibility)
      ? visibility
      : v.visibility;
    const nextToken =
      nextVis === 'unlisted' ? v.unlistedToken || generateSecureToken(12) : null;

    db.prepare(`
      UPDATE videos SET title = ?, description = ?, category = ?, ageRating = ?, visibility = ?, unlistedToken = ?, chaptersJson = ?
      WHERE id = ?
    `).run(
      typeof title === 'string' && title.trim() ? title.trim() : v.title,
      typeof description === 'string' ? description.trim() : v.description,
      typeof category === 'string' ? category : v.category,
      typeof ageRating === 'string' ? ageRating : v.ageRating,
      nextVis,
      nextToken,
      Array.isArray(chapters) ? JSON.stringify(chapters) : v.chaptersJson,
      v.id
    );
    res.json({ ok: true, unlistedToken: nextToken });
  });

  router.delete('/videos/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const v = db.prepare('SELECT ownerId FROM videos WHERE id = ?').get(req.params.id) as any;
    if (!v || (v.ownerId !== req.userId && !isAdminOrModerator(req.userRole))) {
      res.status(403).json({ error: 'Sem permissão para excluir este vídeo.' });
      return;
    }
    db.prepare('DELETE FROM videos WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  // Playlists
  router.get('/playlists', (req: AuthedRequest, res: Response) => {
    const { ownerId } = req.query;
    const rows = db
      .prepare(
        `SELECT p.*, u.displayName as ownerDisplayName,
                (SELECT COUNT(*) FROM playlist_items pi WHERE pi.playlistId = p.id) as itemsCount
         FROM playlists p JOIN users u ON u.id = p.ownerId ORDER BY p.createdAt DESC`
      )
      .all() as any[];

    const visible = rows.filter((p) => {
      if (ownerId && p.ownerId !== ownerId) return false;
      if (p.ownerId === req.userId) return true;
      return p.visibility === 'public';
    });

    const enriched = visible.map((p) => {
      const items = db
        .prepare(
          `SELECT pi.position, v.* FROM playlist_items pi JOIN videos v ON v.id = pi.videoId
           WHERE pi.playlistId = ? ORDER BY pi.position ASC`
        )
        .all(p.id) as any[];
      const accessibleItems = items.filter((v) =>
        canAccessVideo(
          { ownerId: v.ownerId, visibility: v.visibility, unlistedToken: v.unlistedToken },
          req.userId || null,
          v.unlistedToken
        )
      );
      return {
        ...p,
        videos: accessibleItems.map((v) => ({
          ...v,
          chapters: JSON.parse(v.chaptersJson || '[]'),
          videoStreamUrl: `/api/media/video/${v.id}`,
        })),
      };
    });

    res.json({ playlists: enriched });
  });

  router.post('/playlists', requireAuth, (req: AuthedRequest, res: Response) => {
    const { name, description, visibility } = req.body || {};
    if (!String(name || '').trim()) {
      res.status(400).json({ error: 'Informe o nome da playlist.' });
      return;
    }
    const id = `pl_${crypto.randomUUID().slice(0, 12)}`;
    db.prepare(
      `INSERT INTO playlists (id, ownerId, name, description, visibility, createdAt) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.userId,
      String(name).trim(),
      String(description || '').trim(),
      ['public', 'private', 'unlisted'].includes(visibility) ? visibility : 'public',
      new Date().toISOString()
    );
    res.status(201).json({ id });
  });

  router.post('/playlists/:id/items', requireAuth, (req: AuthedRequest, res: Response) => {
    const pl = db.prepare('SELECT ownerId FROM playlists WHERE id = ?').get(req.params.id) as any;
    if (!pl || pl.ownerId !== req.userId) {
      res.status(403).json({ error: 'Sem permissão para alterar esta playlist.' });
      return;
    }
    const { videoId } = req.body || {};
    const maxPos = (
      db.prepare('SELECT COALESCE(MAX(position), -1) as m FROM playlist_items WHERE playlistId = ?').get(req.params.id) as any
    ).m;
    db.prepare('INSERT OR IGNORE INTO playlist_items (id, playlistId, videoId, position) VALUES (?, ?, ?, ?)').run(
      crypto.randomUUID(),
      req.params.id,
      videoId,
      maxPos + 1
    );
    res.json({ ok: true });
  });

  router.delete('/playlists/:id/items/:videoId', requireAuth, (req: AuthedRequest, res: Response) => {
    const pl = db.prepare('SELECT ownerId FROM playlists WHERE id = ?').get(req.params.id) as any;
    if (!pl || pl.ownerId !== req.userId) {
      res.status(403).json({ error: 'Sem permissão.' });
      return;
    }
    db.prepare('DELETE FROM playlist_items WHERE playlistId = ? AND videoId = ?').run(
      req.params.id,
      req.params.videoId
    );
    res.json({ ok: true });
  });

  router.put('/playlists/:id/reorder', requireAuth, (req: AuthedRequest, res: Response) => {
    const pl = db.prepare('SELECT ownerId FROM playlists WHERE id = ?').get(req.params.id) as any;
    if (!pl || pl.ownerId !== req.userId) {
      res.status(403).json({ error: 'Sem permissão.' });
      return;
    }
    const videoIds = Array.isArray(req.body?.videoIds) ? (req.body.videoIds as string[]) : [];
    const upd = db.prepare('UPDATE playlist_items SET position = ? WHERE playlistId = ? AND videoId = ?');
    videoIds.forEach((vid, idx) => upd.run(idx, req.params.id, vid));
    res.json({ ok: true });
  });

  // ---------------- CALLS & RECORDINGS ----------------
  router.post('/calls', requireAuth, (req: AuthedRequest, res: Response) => {
    const { callType, channelId, invitedUserIds } = req.body || {};
    const validType = callType === 'audio' ? 'audio' : 'video';
    if (channelId && !isChannelMember(channelId, req.userId!)) {
      res.status(403).json({ error: 'Entre no canal para iniciar uma chamada em grupo.' });
      return;
    }
    const callId = `call_${crypto.randomUUID().slice(0, 12)}`;
    const roomCode = generateInviteCode('CALL');
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO calls (id, roomCode, hostId, channelId, callType, status, createdAt) VALUES (?, ?, ?, ?, ?, 'active', ?)`
    ).run(callId, roomCode, req.userId, channelId || null, validType, now);

    db.prepare(
      `INSERT INTO call_participants (callId, userId, status, joinedAt) VALUES (?, ?, 'joined', ?)`
    ).run(callId, req.userId, now);

    const host = db.prepare('SELECT displayName, avatarUrl FROM users WHERE id = ?').get(req.userId) as any;
    const channel = channelId ? (db.prepare('SELECT name FROM channels WHERE id = ?').get(channelId) as any) : null;

    let targets: string[] = Array.isArray(invitedUserIds) ? invitedUserIds : [];
    if (channelId && targets.length === 0) {
      const mems = db
        .prepare('SELECT userId FROM channel_members WHERE channelId = ? AND userId != ?')
        .all(channelId, req.userId) as { userId: string }[];
      targets = mems.map((m) => m.userId);
    }

    for (const targetId of targets) {
      if (targetId === req.userId) continue;
      db.prepare(`INSERT OR IGNORE INTO call_participants (callId, userId, status) VALUES (?, ?, 'invited')`).run(
        callId,
        targetId
      );
      sendToUser(targetId, 'call:invite', {
        callId,
        roomCode,
        callType: validType,
        channelId: channelId || null,
        channelName: channel?.name || null,
        hostId: req.userId,
        hostName: host?.displayName || 'Usuário',
        hostAvatar: host?.avatarUrl || '',
      });
      createNotification(
        targetId,
        'call_invite',
        validType === 'video' ? 'Convite para chamada de vídeo' : 'Convite para chamada de áudio',
        `${host?.displayName || 'Alguém'} convidou você para uma chamada${channel ? ` em ${channel.name}` : ''}.`,
        'call',
        roomCode
      );
    }

    res.status(201).json({ callId, roomCode, callType: validType, channelId: channelId || null, channelName: channel?.name || null });
  });

  router.get('/calls/join/:roomCode', requireAuth, (req: AuthedRequest, res: Response) => {
    const call = db
      .prepare(
        `SELECT c.*, ch.name as channelName, u.displayName as hostName
         FROM calls c
         LEFT JOIN channels ch ON ch.id = c.channelId
         JOIN users u ON u.id = c.hostId
         WHERE UPPER(c.roomCode) = ? AND c.status = 'active'`
      )
      .get(String(req.params.roomCode).trim().toUpperCase()) as any;
    if (!call) {
      res.status(404).json({ error: 'Chamada não encontrada ou já encerrada.' });
      return;
    }
    if (call.channelId && !isChannelMember(call.channelId, req.userId!)) {
      res.status(403).json({ error: 'Entre no canal correspondente para participar desta chamada.' });
      return;
    }
    res.json({ call });
  });

  router.post('/calls/:id/end', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare(`UPDATE calls SET status = 'ended', endedAt = ? WHERE id = ? AND hostId = ?`).run(
      new Date().toISOString(),
      req.params.id,
      req.userId
    );
    res.json({ ok: true });
  });

  router.post('/recordings', requireAuth, uploadMedia.single('file'), (req: AuthedRequest, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: 'Arquivo da gravação não recebido.' });
      return;
    }
    const { callId, channelId, title, mediaType, durationSec, authorizedBy, participantIds, transcript } =
      req.body || {};

    let chName = '';
    if (channelId) {
      const ch = db.prepare('SELECT name FROM channels WHERE id = ?').get(channelId) as any;
      chName = ch?.name || '';
    }

    const authNames = (() => {
      try {
        return JSON.parse(authorizedBy || '[]');
      } catch {
        return [];
      }
    })();
    const partIds = (() => {
      try {
        return JSON.parse(participantIds || '[]');
      } catch {
        return [req.userId];
      }
    })();

    const id = `rec_${crypto.randomUUID().slice(0, 12)}`;
    db.prepare(`
      INSERT INTO recordings (id, callId, channelId, channelName, ownerId, title, mediaType, fileName, mimeType, durationSec, visibility, authorizedByJson, participantIdsJson, transcript, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'private', ?, ?, ?, ?)
    `).run(
      id,
      callId || null,
      channelId || null,
      chName,
      req.userId,
      String(title || `Gravação ${chName || 'Canal'}`).trim(),
      mediaType === 'audio' ? 'audio' : 'video',
      req.file.filename,
      req.file.mimetype || 'video/webm',
      Number(durationSec) || 0,
      JSON.stringify(authNames),
      JSON.stringify(partIds),
      String(transcript || ''),
      new Date().toISOString()
    );

    res.status(201).json({ id });
  });

  router.get('/recordings', (req: AuthedRequest, res: Response) => {
    const { ownerId, tab } = req.query;
    const rows = db
      .prepare(
        `SELECT r.*, u.displayName as ownerDisplayName, u.username as ownerUsername
         FROM recordings r JOIN users u ON u.id = r.ownerId ORDER BY r.createdAt DESC`
      )
      .all() as any[];

    const viewerId = req.userId || null;
    const visible = rows.filter((r) => {
      if (ownerId && r.ownerId !== ownerId) return false;
      const participantIds = JSON.parse(r.participantIdsJson || '[]') as string[];
      const allowed = canAccessRecording(
        {
          ownerId: r.ownerId,
          visibility: r.visibility,
          shareToken: r.shareToken,
          participantIds,
        },
        viewerId
      );
      if (!allowed) return false;
      if (tab === 'private') return r.visibility === 'private';
      if (tab === 'public') return r.visibility === 'public';
      return true;
    });

    res.json({
      recordings: visible.map((r) => ({
        ...r,
        authorizedBy: JSON.parse(r.authorizedByJson || '[]'),
        aiSummary: r.aiSummaryJson ? JSON.parse(r.aiSummaryJson) : null,
        streamUrl: `/api/media/recording/${r.id}`,
      })),
    });
  });

  router.get('/recordings/:id', (req: AuthedRequest, res: Response) => {
    const r = db
      .prepare(
        `SELECT r.*, u.displayName as ownerDisplayName, u.username as ownerUsername
         FROM recordings r JOIN users u ON u.id = r.ownerId WHERE r.id = ?`
      )
      .get(req.params.id) as any;
    if (!r) {
      res.status(404).json({ error: 'Gravação não encontrada.' });
      return;
    }
    const shareToken = typeof req.query.shareToken === 'string' ? req.query.shareToken : null;
    const participantIds = JSON.parse(r.participantIdsJson || '[]') as string[];
    if (
      !canAccessRecording(
        { ownerId: r.ownerId, visibility: r.visibility, shareToken: r.shareToken, participantIds },
        req.userId || null,
        shareToken
      )
    ) {
      res.status(403).json({ error: 'Esta gravação é privada e requer autorização.' });
      return;
    }
    const tokenQ = shareToken ? `?shareToken=${encodeURIComponent(shareToken)}` : '';
    res.json({
      recording: {
        ...r,
        authorizedBy: JSON.parse(r.authorizedByJson || '[]'),
        aiSummary: r.aiSummaryJson ? JSON.parse(r.aiSummaryJson) : null,
        streamUrl: `/api/media/recording/${r.id}${tokenQ}`,
      },
    });
  });

  router.put('/recordings/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const r = db.prepare('SELECT * FROM recordings WHERE id = ?').get(req.params.id) as any;
    if (!r || r.ownerId !== req.userId) {
      res.status(403).json({ error: 'Sem permissão para alterar esta gravação.' });
      return;
    }
    const { visibility, title, action } = req.body || {};
    let nextVis: RecordingVisibility = r.visibility;
    let nextShareToken = r.shareToken;

    if (visibility === 'public' || visibility === 'private') {
      nextVis = visibility;
    }
    if (action === 'create_share_link') {
      nextShareToken = generateSecureToken(14);
    } else if (action === 'revoke_share_link') {
      nextShareToken = null;
    }

    db.prepare('UPDATE recordings SET visibility = ?, title = ?, shareToken = ? WHERE id = ?').run(
      nextVis,
      typeof title === 'string' && title.trim() ? title.trim() : r.title,
      nextShareToken,
      r.id
    );
    res.json({ ok: true, visibility: nextVis, shareToken: nextShareToken });
  });

  router.delete('/recordings/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const r = db.prepare('SELECT ownerId, fileName FROM recordings WHERE id = ?').get(req.params.id) as any;
    if (!r || r.ownerId !== req.userId) {
      res.status(403).json({ error: 'Somente o proprietário pode excluir esta gravação.' });
      return;
    }
    db.prepare('DELETE FROM recordings WHERE id = ?').run(req.params.id);
    const resolved = safeUploadPath(r.fileName);
    if (resolved && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
    res.json({ ok: true });
  });

  router.post('/recordings/:id/ai-summary', requireAuth, async (req: AuthedRequest, res: Response) => {
    const r = db.prepare('SELECT * FROM recordings WHERE id = ?').get(req.params.id) as any;
    if (!r) {
      res.status(404).json({ error: 'Gravação não encontrada.' });
      return;
    }
    const participantIds = JSON.parse(r.participantIdsJson || '[]') as string[];
    if (
      !canAccessRecording(
        { ownerId: r.ownerId, visibility: r.visibility, shareToken: r.shareToken, participantIds },
        req.userId!
      )
    ) {
      res.status(403).json({ error: 'Sem permissão.' });
      return;
    }

    try {
      let transcriptText = (req.body?.transcriptOverride || r.transcript || '').trim();
      if (!transcriptText) {
        const resolved = safeUploadPath(r.fileName);
        if (!resolved || !fs.existsSync(resolved)) {
          res.status(400).json({ error: 'Mídia indisponível para transcrição.' });
          return;
        }
        const buf = fs.readFileSync(resolved);
        transcriptText = await transcribeMediaBuffer(buf, r.mimeType || 'audio/webm');
        if (transcriptText) {
          db.prepare('UPDATE recordings SET transcript = ? WHERE id = ?').run(transcriptText, r.id);
        }
      }

      if (!transcriptText) {
        res.status(400).json({ error: 'Não foi possível extrair fala desta gravação para resumir.' });
        return;
      }

      const summary = await summarizeRecordingTranscript(transcriptText, r.title);
      db.prepare('UPDATE recordings SET aiSummaryJson = ?, transcript = ? WHERE id = ?').run(
        JSON.stringify(summary),
        transcriptText,
        r.id
      );
      res.json({ transcript: transcriptText, summary });
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Erro ao gerar resumo por IA.' });
    }
  });

  // ---------------- BIBLE NOTES & FULL E-BOOK STUDIO ----------------
  router.get('/bible/notes', requireAuth, (req: AuthedRequest, res: Response) => {
    const notes = db
      .prepare('SELECT * FROM bible_notes WHERE userId = ? ORDER BY createdAt DESC')
      .all(req.userId);
    res.json({ notes });
  });

  router.post('/bible/notes', requireAuth, (req: AuthedRequest, res: Response) => {
    const { book, chapter, verse, note, highlightColor } = req.body || {};
    if (!book || !chapter || !verse) {
      res.status(400).json({ error: 'Informe livro, capítulo e versículo.' });
      return;
    }
    const id = `bn_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO bible_notes (id, userId, book, chapter, verse, note, highlightColor, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, req.userId, String(book), Number(chapter), Number(verse), String(note || '').trim(), String(highlightColor || 'gold'), now);
    res.status(201).json({ id });
  });

  router.delete('/bible/notes/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM bible_notes WHERE id = ? AND userId = ?').run(req.params.id, req.userId);
    res.json({ ok: true });
  });

  router.post('/ai/bible-ebook', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { task, prompt, reference } = req.body || {};
      const out = await assistBibleAndEbook({
        task: task === 'ebook_chapter' ? 'ebook_chapter' : 'bible_study',
        prompt: String(prompt || ''),
        reference: reference ? String(reference) : undefined,
      });
      res.json(out);
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Erro no assistente bíblico/editorial.' });
    }
  });

  router.post('/ai/ebook-assist', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const {
        action,
        themeOrTopic,
        currentTitle,
        currentSubtitle,
        currentDescription,
        currentChapters,
      } = req.body || {};

      const validAction = ['generate_book', 'suggest_chapters', 'organize_and_review', 'suggest_meta'].includes(
        action
      )
        ? action
        : 'generate_book';

      const result = await assistEbookStudio({
        action: validAction,
        themeOrTopic: String(themeOrTopic || currentTitle || ''),
        currentTitle: currentTitle ? String(currentTitle) : undefined,
        currentSubtitle: currentSubtitle ? String(currentSubtitle) : undefined,
        currentDescription: currentDescription ? String(currentDescription) : undefined,
        currentChapters: Array.isArray(currentChapters) ? currentChapters : undefined,
      });
      res.json(result);
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Erro no estúdio editorial de IA.' });
    }
  });

  router.post('/ebooks/import-pdf', requireAuth, uploadMedia.single('file'), async (req: AuthedRequest, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: 'Selecione um arquivo PDF para importar.' });
      return;
    }

    const pdfUrl = `/api/media/pdf/${req.file.filename}`;
    try {
      const buf = fs.readFileSync(req.file.path);
      const parser = new PDFParse({ data: buf });
      const textResult = await parser.getText();
      await parser.destroy().catch(() => {});

      const extractedText = (textResult?.text || '').trim();
      if (!extractedText) {
        res.status(200).json({
          fileName: req.file.filename,
          pdfUrl,
          pageCount: textResult?.total || 0,
          pages: [],
          extractedText: '',
          warning:
            'O PDF foi anexado para visualização, mas não contém texto selecionável extraível (possivelmente PDF digitalizado). Você pode continuar criando as páginas manualmente ou com apoio da IA.',
        });
        return;
      }

      const pages =
        Array.isArray(textResult.pages) && textResult.pages.length > 0
          ? textResult.pages
              .filter((p) => (p.text || '').trim().length > 0)
              .map((p, idx) => {
                const subPages = buildPdfPagesFromRawText(p.text, 2400);
                return {
                  id: `pdf_p_${idx + 1}`,
                  title: `Página ${p.num || idx + 1}`,
                  blocks: subPages[0]?.blocks || [
                    { id: `blk_${idx + 1}`, kind: 'paragraph' as const, text: p.text.trim() },
                  ],
                };
              })
          : buildPdfPagesFromRawText(extractedText);

      res.json({
        fileName: req.file.filename,
        pdfUrl,
        pageCount: textResult.total || pages.length,
        pages,
        extractedText,
      });
    } catch (err: any) {
      res.status(200).json({
        fileName: req.file.filename,
        pdfUrl,
        pageCount: 0,
        pages: [],
        extractedText: '',
        warning:
          err?.message ||
          'O PDF foi anexado para visualização, mas não foi possível extrair texto editável automaticamente.',
      });
    }
  });

  router.get('/ebooks', (req: AuthedRequest, res: Response) => {
    const { authorId } = req.query;
    const rows = db
      .prepare(
        `SELECT e.*, u.displayName as authorDisplayName, u.username as authorUsername, u.avatarUrl as authorAvatarUrl
         FROM ebooks e JOIN users u ON u.id = e.authorId WHERE u.isBanned = 0 ORDER BY e.createdAt DESC`
      )
      .all() as any[];

    const visible = rows.filter((e) => {
      if (authorId && e.authorId !== authorId) return false;
      return canAccessEbook({ authorId: e.authorId, visibility: e.visibility }, req.userId || null);
    });

    res.json({
      ebooks: visible.map((e) => ({
        ...e,
        authorName: e.authorName || e.authorDisplayName,
        chapters: JSON.parse(e.chaptersJson || '[]'),
        pages: JSON.parse(e.pagesJson || '[]'),
        sourcePdfUrl: e.sourcePdfFileName ? `/api/media/pdf/${e.sourcePdfFileName}` : '',
      })),
    });
  });

  router.post('/ebooks', requireAuth, (req: AuthedRequest, res: Response) => {
    const {
      title,
      subtitle,
      authorName,
      description,
      category,
      coverUrl,
      logoUrl,
      headerText,
      footerText,
      chapters,
      pages,
      sourcePdfFileName,
      visibility,
    } = req.body || {};

    if (!String(title || '').trim()) {
      res.status(400).json({ error: 'Informe o título do e-book.' });
      return;
    }

    const id = `ebk_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const vis = ['public', 'private', 'draft'].includes(visibility) ? visibility : 'public';
    const userRow = db.prepare('SELECT displayName FROM users WHERE id = ?').get(req.userId) as any;

    db.prepare(`
      INSERT INTO ebooks (id, authorId, authorName, title, subtitle, description, category, coverUrl, logoUrl, headerText, footerText, chaptersJson, pagesJson, sourcePdfFileName, visibility, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.userId,
      String(authorName || userRow?.displayName || '').trim(),
      String(title).trim(),
      String(subtitle || '').trim(),
      String(description || '').trim(),
      String(category || 'Devocional').trim(),
      String(coverUrl || '/src/assets/images/ebook_faith_cover_1796497607029.jpg'),
      String(logoUrl || '').trim(),
      String(headerText || '').trim(),
      String(footerText || '').trim(),
      JSON.stringify(Array.isArray(chapters) ? chapters : []),
      JSON.stringify(Array.isArray(pages) ? pages : []),
      String(sourcePdfFileName || '').trim(),
      vis,
      now,
      now
    );

    if (vis === 'public') {
      unlockUserAchievement(req.userId!, 'first_ebook');
    }

    res.status(201).json({ id, visibility: vis });
  });

  router.put('/ebooks/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const eb = db.prepare('SELECT * FROM ebooks WHERE id = ?').get(req.params.id) as any;
    if (!eb || eb.authorId !== req.userId) {
      res.status(403).json({ error: 'Somente o autor pode editar este e-book.' });
      return;
    }

    const {
      title,
      subtitle,
      authorName,
      description,
      category,
      coverUrl,
      logoUrl,
      headerText,
      footerText,
      chapters,
      pages,
      sourcePdfFileName,
      visibility,
    } = req.body || {};

    const nextVis = ['public', 'private', 'draft'].includes(visibility) ? visibility : eb.visibility;

    db.prepare(`
      UPDATE ebooks SET authorName = ?, title = ?, subtitle = ?, description = ?, category = ?, coverUrl = ?, logoUrl = ?, headerText = ?, footerText = ?, chaptersJson = ?, pagesJson = ?, sourcePdfFileName = ?, visibility = ?, updatedAt = ?
      WHERE id = ?
    `).run(
      typeof authorName === 'string' ? authorName.trim() : eb.authorName,
      typeof title === 'string' && title.trim() ? title.trim() : eb.title,
      typeof subtitle === 'string' ? subtitle.trim() : eb.subtitle,
      typeof description === 'string' ? description.trim() : eb.description,
      typeof category === 'string' ? category.trim() : eb.category,
      typeof coverUrl === 'string' && coverUrl ? coverUrl : eb.coverUrl,
      typeof logoUrl === 'string' ? logoUrl.trim() : eb.logoUrl,
      typeof headerText === 'string' ? headerText.trim() : eb.headerText,
      typeof footerText === 'string' ? footerText.trim() : eb.footerText,
      Array.isArray(chapters) ? JSON.stringify(chapters) : eb.chaptersJson,
      Array.isArray(pages) ? JSON.stringify(pages) : eb.pagesJson,
      typeof sourcePdfFileName === 'string' ? sourcePdfFileName.trim() : eb.sourcePdfFileName,
      nextVis,
      new Date().toISOString(),
      eb.id
    );

    if (nextVis === 'public') {
      unlockUserAchievement(req.userId!, 'first_ebook');
    }

    res.json({ ok: true, visibility: nextVis });
  });

  router.delete('/ebooks/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const eb = db.prepare('SELECT authorId FROM ebooks WHERE id = ?').get(req.params.id) as any;
    if (!eb || (eb.authorId !== req.userId && !isAdminOrModerator(req.userRole))) {
      res.status(403).json({ error: 'Somente o autor pode excluir este e-book.' });
      return;
    }
    db.prepare('DELETE FROM ebooks WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  // ---------------- NOTIFICATIONS & WEB PUSH ----------------
  router.get('/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    const items = db
      .prepare('SELECT * FROM notifications WHERE userId = ? ORDER BY createdAt DESC LIMIT 50')
      .all(req.userId);
    res.json({ notifications: items });
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('UPDATE notifications SET isRead = 1 WHERE userId = ?').run(req.userId);
    res.json({ ok: true });
  });

  router.get('/notifications/preferences', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ preferences: getNotificationPrefs(req.userId!) });
  });

  router.put('/notifications/preferences', requireAuth, (req: AuthedRequest, res: Response) => {
    const cur = getNotificationPrefs(req.userId!);
    const next = {
      calls: req.body?.calls !== undefined ? Boolean(req.body.calls) : cur.calls,
      channels: req.body?.channels !== undefined ? Boolean(req.body.channels) : cur.channels,
      friends: req.body?.friends !== undefined ? Boolean(req.body.friends) : cur.friends,
      messages: req.body?.messages !== undefined ? Boolean(req.body.messages) : cur.messages,
      devotionals: req.body?.devotionals !== undefined ? Boolean(req.body.devotionals) : cur.devotionals,
      pushEnabled: req.body?.pushEnabled !== undefined ? Boolean(req.body.pushEnabled) : cur.pushEnabled,
    };
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO notification_preferences (userId, calls, channels, friends, messages, devotionals, pushEnabled, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(userId) DO UPDATE SET
        calls = excluded.calls,
        channels = excluded.channels,
        friends = excluded.friends,
        messages = excluded.messages,
        devotionals = excluded.devotionals,
        pushEnabled = excluded.pushEnabled,
        updatedAt = excluded.updatedAt
    `).run(
      req.userId,
      next.calls ? 1 : 0,
      next.channels ? 1 : 0,
      next.friends ? 1 : 0,
      next.messages ? 1 : 0,
      next.devotionals ? 1 : 0,
      next.pushEnabled ? 1 : 0,
      now
    );
    res.json({ preferences: { userId: req.userId!, ...next } });
  });

  router.get('/push/vapid-public-key', (_req: Request, res: Response) => {
    const keys = getVapidKeys();
    res.json({ publicKey: keys.publicKey });
  });

  router.post('/push/subscribe', requireAuth, (req: AuthedRequest, res: Response) => {
    const { endpoint, keys } = req.body || {};
    if (!endpoint || !keys?.p256dh || !keys?.auth) {
      res.status(400).json({ error: 'Dados de inscrição push inválidos.' });
      return;
    }
    db.prepare(`
      INSERT INTO push_subscriptions (id, userId, endpoint, p256dh, auth, createdAt)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET userId = excluded.userId, p256dh = excluded.p256dh, auth = excluded.auth
    `).run(crypto.randomUUID(), req.userId, String(endpoint), String(keys.p256dh), String(keys.auth), new Date().toISOString());
    res.status(201).json({ ok: true });
  });

  router.delete('/push/subscribe', requireAuth, (req: AuthedRequest, res: Response) => {
    const { endpoint } = req.body || {};
    if (endpoint) {
      db.prepare('DELETE FROM push_subscriptions WHERE userId = ? AND endpoint = ?').run(req.userId, endpoint);
    } else {
      db.prepare('DELETE FROM push_subscriptions WHERE userId = ?').run(req.userId);
    }
    res.json({ ok: true });
  });

  // ---------------- REPORTS ----------------
  router.post('/reports', requireAuth, (req: AuthedRequest, res: Response) => {
    const { targetType, targetId, reason, details } = req.body || {};
    if (!['post', 'video', 'channel', 'user'].includes(targetType) || !targetId || !String(reason || '').trim()) {
      res.status(400).json({ error: 'Informe o item denunciado e o motivo.' });
      return;
    }
    const id = `rep_${crypto.randomUUID().slice(0, 10)}`;
    db.prepare(`
      INSERT INTO reports (id, reporterId, targetType, targetId, reason, details, status, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, 'open', ?)
    `).run(id, req.userId, targetType, String(targetId), String(reason).trim(), String(details || '').trim(), new Date().toISOString());
    res.status(201).json({ id });
  });

  // ---------------- ADMIN PANEL (RBAC PROTECTED) ----------------
  router.get('/admin/overview', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const counts = {
      users: (db.prepare('SELECT COUNT(*) as cnt FROM users').get() as any).cnt,
      posts: (db.prepare('SELECT COUNT(*) as cnt FROM posts').get() as any).cnt,
      devotionals: (db.prepare(`SELECT COUNT(*) as cnt FROM posts WHERE type = 'devotional'`).get() as any).cnt,
      testimonies: (db.prepare(`SELECT COUNT(*) as cnt FROM posts WHERE type = 'testimony'`).get() as any).cnt,
      videos: (db.prepare('SELECT COUNT(*) as cnt FROM videos').get() as any).cnt,
      pendingVideos: (
        db.prepare(`SELECT COUNT(*) as cnt FROM videos WHERE christianCheckStatus = 'review_requested'`).get() as any
      ).cnt,
      channels: (db.prepare('SELECT COUNT(*) as cnt FROM channels').get() as any).cnt,
      ebooks: (db.prepare('SELECT COUNT(*) as cnt FROM ebooks').get() as any).cnt,
      openReports: (db.prepare(`SELECT COUNT(*) as cnt FROM reports WHERE status = 'open'`).get() as any).cnt,
    };
    const auditLogs = db
      .prepare(
        `SELECT l.*, u.displayName as adminName, u.username as adminUsername
         FROM admin_audit_logs l JOIN users u ON u.id = l.adminId
         ORDER BY l.createdAt DESC LIMIT 30`
      )
      .all();
    res.json({ counts, auditLogs });
  });

  router.get('/admin/users', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT u.*,
                (SELECT COUNT(*) FROM posts p WHERE p.authorId = u.id) as postsCount,
                (SELECT COUNT(*) FROM videos v WHERE v.ownerId = u.id) as videosCount
         FROM users u ORDER BY u.createdAt DESC`
      )
      .all() as any[];
    res.json({
      users: rows.map((r) => ({
        ...publicUserProjection(r),
        postsCount: r.postsCount,
        videosCount: r.videosCount,
      })),
    });
  });

  router.put('/admin/users/:id/role', requireAdmin, (req: AuthedRequest, res: Response) => {
    if (!canManageRoles(req.userRole)) {
      res.status(403).json({ error: 'Somente administradores principais podem alterar cargos.' });
      return;
    }
    const targetId = String(req.params.id);
    const { role } = req.body || {};
    if (!['user', 'moderator', 'admin'].includes(role)) {
      res.status(400).json({ error: 'Cargo inválido.' });
      return;
    }
    if (targetId === req.userId && role !== 'admin') {
      res.status(400).json({ error: 'Você não pode remover seu próprio cargo de administrador.' });
      return;
    }
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, targetId);
    logAdminAction(req.userId!, 'change_role', 'user', targetId, `Cargo alterado para ${role}`);
    res.json({ ok: true });
  });

  router.put('/admin/users/:id/ban', requireAdmin, (req: AuthedRequest, res: Response) => {
    const targetId = String(req.params.id);
    if (targetId === req.userId) {
      res.status(400).json({ error: 'Você não pode suspender a própria conta.' });
      return;
    }
    const banned = req.body?.banned ? 1 : 0;
    db.prepare('UPDATE users SET isBanned = ? WHERE id = ?').run(banned, targetId);
    if (banned) {
      db.prepare('DELETE FROM sessions WHERE userId = ?').run(targetId);
    }
    logAdminAction(req.userId!, banned ? 'ban_user' : 'unban_user', 'user', targetId);
    res.json({ ok: true, isBanned: Boolean(banned) });
  });

  router.get('/admin/posts', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const posts = db
      .prepare(
        `SELECT p.*, u.displayName as authorDisplayName, u.username as authorUsername
         FROM posts p JOIN users u ON u.id = p.authorId ORDER BY p.createdAt DESC LIMIT 100`
      )
      .all();
    res.json({ posts });
  });

  router.delete('/admin/posts/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const targetId = String(req.params.id);
    db.prepare('DELETE FROM posts WHERE id = ?').run(targetId);
    logAdminAction(req.userId!, 'delete_post', 'post', targetId);
    res.json({ ok: true });
  });

  router.get('/admin/videos', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const videos = db
      .prepare(
        `SELECT v.*, u.displayName as ownerDisplayName, u.username as ownerUsername
         FROM videos v JOIN users u ON u.id = v.ownerId ORDER BY v.createdAt DESC LIMIT 100`
      )
      .all();
    res.json({ videos });
  });

  router.put('/admin/videos/:id/review', requireAdmin, (req: AuthedRequest, res: Response) => {
    const targetId = String(req.params.id);
    const status = req.body?.status === 'approved' ? 'approved' : 'rejected';
    const note = String(req.body?.note || '');
    db.prepare('UPDATE videos SET christianCheckStatus = ?, christianCheckNote = ? WHERE id = ?').run(
      status,
      note || (status === 'approved' ? 'Aprovado pela moderação.' : 'Reprovado pela moderação.'),
      targetId
    );
    logAdminAction(req.userId!, `video_${status}`, 'video', targetId, note);
    res.json({ ok: true });
  });

  router.delete('/admin/videos/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const targetId = String(req.params.id);
    db.prepare('DELETE FROM videos WHERE id = ?').run(targetId);
    logAdminAction(req.userId!, 'delete_video', 'video', targetId);
    res.json({ ok: true });
  });

  router.get('/admin/channels', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const channels = db
      .prepare(
        `SELECT c.*, u.displayName as creatorName,
                (SELECT COUNT(*) FROM channel_members cm WHERE cm.channelId = c.id) as membersCount
         FROM channels c JOIN users u ON u.id = c.creatorId ORDER BY c.createdAt DESC`
      )
      .all();
    res.json({ channels });
  });

  router.delete('/admin/channels/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const targetId = String(req.params.id);
    db.prepare('DELETE FROM channels WHERE id = ?').run(targetId);
    logAdminAction(req.userId!, 'delete_channel', 'channel', targetId);
    res.json({ ok: true });
  });

  router.get('/admin/reports', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const reports = db
      .prepare(
        `SELECT r.*, u.displayName as reporterName, u.username as reporterUsername
         FROM reports r JOIN users u ON u.id = r.reporterId
         ORDER BY CASE WHEN r.status = 'open' THEN 0 ELSE 1 END, r.createdAt DESC`
      )
      .all();
    res.json({ reports });
  });

  router.put('/admin/reports/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const reportId = String(req.params.id);
    const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId) as any;
    if (!report) {
      res.status(404).json({ error: 'Denúncia não encontrada.' });
      return;
    }
    const status = req.body?.status === 'dismissed' ? 'dismissed' : 'resolved';
    const deleteTarget = Boolean(req.body?.deleteTarget);

    if (deleteTarget) {
      if (report.targetType === 'post') db.prepare('DELETE FROM posts WHERE id = ?').run(report.targetId);
      else if (report.targetType === 'video') db.prepare('DELETE FROM videos WHERE id = ?').run(report.targetId);
      else if (report.targetType === 'channel') db.prepare('DELETE FROM channels WHERE id = ?').run(report.targetId);
      else if (report.targetType === 'user') db.prepare('UPDATE users SET isBanned = 1 WHERE id = ?').run(report.targetId);
    }

    db.prepare('UPDATE reports SET status = ?, reviewedBy = ?, reviewedAt = ? WHERE id = ?').run(
      status,
      req.userId,
      new Date().toISOString(),
      reportId
    );
    logAdminAction(
      req.userId!,
      `report_${status}${deleteTarget ? '_deleted_target' : ''}`,
      report.targetType,
      report.targetId,
      report.reason
    );
    res.json({ ok: true });
  });

  return router;
}

function streamFileWithRange(req: Request, res: Response, filePath: string, mimeType: string): void {
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    if (Number.isNaN(start) || start >= fileSize) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': mimeType,
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': mimeType,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(filePath).pipe(res);
  }
}

function generateUpcomingDates(count: number): string[] {
  const out: string[] = [];
  const d = new Date();
  for (let i = 0; i < count; i++) {
    const next = new Date(d);
    next.setDate(d.getDate() + i * 7);
    out.push(next.toISOString().slice(0, 10));
  }
  return out;
}
