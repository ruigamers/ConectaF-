import test from 'node:test';
import assert from 'node:assert/strict';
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
  computeAchievementStates,
  computeAvailableThemes,
  formatDuration,
  generateInviteCode,
  hashSecret,
  isAdminOrModerator,
  isSafeHttpUrl,
  sanitizeUsername,
  shouldSendDevotionalReminder,
  spinDevotionalRoulette,
  THEME_CATALOG,
  verifySecret,
} from './pureLogic';

test('hashSecret and verifySecret validate passwords securely', () => {
  const hash = hashSecret('GraçaEPaz2026!');
  assert.equal(verifySecret('GraçaEPaz2026!', hash), true);
  assert.equal(verifySecret('WrongPassword', hash), false);
  assert.equal(verifySecret('anything', null), false);
});

test('generateInviteCode produces CF-XXXXXX format', () => {
  const code = generateInviteCode('CF');
  assert.match(code, /^CF-[A-Z2-9]{6}$/);
});

test('canAccessVideo enforces public, private, draft, and unlisted token rules', () => {
  assert.equal(canAccessVideo({ ownerId: 'u1', visibility: 'public' }, null), true);
  assert.equal(canAccessVideo({ ownerId: 'u1', visibility: 'private' }, 'u2'), false);
  assert.equal(canAccessVideo({ ownerId: 'u1', visibility: 'private' }, 'u1'), true);
  assert.equal(canAccessVideo({ ownerId: 'u1', visibility: 'draft' }, 'u2'), false);
  assert.equal(
    canAccessVideo({ ownerId: 'u1', visibility: 'unlisted', unlistedToken: 'abc123token' }, null, 'wrong'),
    false
  );
  assert.equal(
    canAccessVideo({ ownerId: 'u1', visibility: 'unlisted', unlistedToken: 'abc123token' }, null, 'abc123token'),
    true
  );
});

test('canAccessRecording protects private recordings and honors revocable share tokens', () => {
  assert.equal(
    canAccessRecording(
      { ownerId: 'u1', visibility: 'private', shareToken: null, participantIds: ['u1', 'u2'] },
      'u3'
    ),
    false
  );
  assert.equal(
    canAccessRecording(
      { ownerId: 'u1', visibility: 'private', shareToken: null, participantIds: ['u1', 'u2'] },
      'u2'
    ),
    true
  );
  assert.equal(
    canAccessRecording({ ownerId: 'u1', visibility: 'private', shareToken: 'share-xyz' }, null, 'share-xyz'),
    true
  );
});

test('canAccessPost and canAccessEbook enforce visibility rules', () => {
  assert.equal(
    canAccessPost({ authorId: 'u1', visibility: 'draft', status: 'draft' }, 'u2', true, true),
    false
  );
  assert.equal(
    canAccessPost({ authorId: 'u1', visibility: 'friends', status: 'published' }, 'u2', true, false),
    true
  );
  assert.equal(canAccessEbook({ authorId: 'u1', visibility: 'private' }, 'u2'), false);
  assert.equal(canAccessEbook({ authorId: 'u1', visibility: 'private' }, 'u1'), true);
  assert.equal(canAccessEbook({ authorId: 'u1', visibility: 'public' }, 'u2'), true);
});

test('spinDevotionalRoulette distributes members fairly and skips already assigned weeks', () => {
  const candidates = [
    { userId: 'u1', displayName: 'Lucas' },
    { userId: 'u2', displayName: 'Mariana' },
    { userId: 'u3', displayName: 'Daniel' },
  ];
  const weeks = ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'];
  const existing = [{ weekStartDate: '2026-12-07', leaderUserId: 'u1' }];

  const result = spinDevotionalRoulette(candidates, weeks, existing, () => 0);
  assert.equal(result.length, 3);
  assert.equal(result.some((r) => r.weekStartDate === '2026-12-07'), false);
  const assignedIds = result.map((r) => r.leaderUserId);
  assert.equal(assignedIds.includes('u2'), true);
  assert.equal(assignedIds.includes('u3'), true);
});

test('ACHIEVEMENT_CATALOG has exact 10 achievements and computeAchievementStates computes progress and channelName', () => {
  assert.equal(ACHIEVEMENT_CATALOG.length, 10);
  assert.deepEqual(
    ACHIEVEMENT_CATALOG.map((a) => a.title),
    [
      'Primeira chamada',
      'Amizade',
      'O mais popular',
      'Descubra canais',
      'Bem-vindo',
      'Primeiro',
      'Testemunho',
      'Primeiro devocional',
      'The Chosen',
      'Primeiro e-book',
    ]
  );

  const states = computeAchievementStates(
    [
      {
        id: 'a1',
        userId: 'u1',
        type: 'the_chosen',
        channelId: 'ch1',
        channelName: 'Juventude Viva',
        earnedAt: '2026-12-05T12:00:00Z',
      },
    ],
    { followersCount: 4, friendsCount: 0 }
  );

  assert.equal(states.length, 10);
  const popular = states.find((s) => s.type === 'most_popular')!;
  assert.equal(popular.unlocked, false);
  assert.equal(popular.progress, 4);
  assert.equal(popular.target, 10);

  const chosen = states.find((s) => s.type === 'the_chosen')!;
  assert.equal(chosen.unlocked, true);
  assert.equal(chosen.channelName, 'Juventude Viva');
});

test('RBAC helpers separate regular users, moderators, and admins', () => {
  assert.equal(isAdminOrModerator('user'), false);
  assert.equal(isAdminOrModerator('moderator'), true);
  assert.equal(isAdminOrModerator('admin'), true);
  assert.equal(canManageRoles('moderator'), false);
  assert.equal(canManageRoles('admin'), true);
});

test('buildPdfPagesFromRawText chunks imported PDF paragraphs cleanly', () => {
  const sample = `Introdução à Oração\n\nPrimeiro parágrafo de texto.\n\nSegundo parágrafo com bastante ensino bíblico para edificar.`;
  const pages = buildPdfPagesFromRawText(sample, 50);
  assert.equal(pages.length >= 2, true);
  assert.equal(pages[0].blocks[0].text, 'Introdução à Oração');
});

test('shouldSendDevotionalReminder fires day and exact hour reminders without duplicates', () => {
  const morning = new Date(2026, 11, 5, 9, 0, 0);
  assert.equal(shouldSendDevotionalReminder('2026-12-05', '19:00', morning, 0, 0), 'day');
  assert.equal(shouldSendDevotionalReminder('2026-12-05', '19:00', morning, 1, 0), null);

  const atTime = new Date(2026, 11, 5, 19, 3, 0);
  assert.equal(shouldSendDevotionalReminder('2026-12-05', '19:00', atTime, 1, 0), 'hour');
  assert.equal(shouldSendDevotionalReminder('2026-12-05', '19:00', atTime, 1, 1), null);
  assert.equal(shouldSendDevotionalReminder('2026-12-06', '19:00', atTime, 0, 0), null);
});

test('formatDuration, sanitizeUsername, and isSafeHttpUrl work as expected', () => {
  assert.equal(formatDuration(125), '02:05');
  assert.equal(formatDuration(3665), '1:01:05');
  assert.equal(sanitizeUsername('  Lucas@Fé! 2026 '), 'lucasfe2026');
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('/api/media/123'), true);
  assert.equal(isSafeHttpUrl('https://youtube.com/watch?v=1'), true);
});

test('achievement-unlocked themes unlock at 3, 7, and 10 achievements and allow switching to original', () => {
  assert.equal(THEME_CATALOG.length, 9);

  const at0 = computeAvailableThemes(0).filter((t) => t.unlocked).map((t) => t.id);
  assert.deepEqual(at0, ['original']);
  assert.equal(canSelectTheme('original', 0), true);
  assert.equal(canSelectTheme('red_sea', 2), false);

  const at3 = computeAvailableThemes(3).filter((t) => t.unlocked).map((t) => t.id);
  assert.deepEqual(at3, ['original', 'red_sea']);
  assert.equal(canSelectTheme('red_sea', 3), true);
  assert.equal(canSelectTheme('pink_petals', 6), false);

  const at7 = computeAvailableThemes(7).filter((t) => t.unlocked).map((t) => t.id);
  assert.deepEqual(at7, ['original', 'red_sea', 'pink_petals', 'green_leaves', 'golden']);
  assert.equal(canSelectTheme('golden', 7), true);
  assert.equal(canSelectTheme('scepter_sea', 9), false);

  const at10 = computeAvailableThemes(10).filter((t) => t.unlocked).map((t) => t.id);
  assert.equal(at10.length, 9);
  assert.equal(canSelectTheme('flying_doves', 10), true);
  assert.equal(canSelectTheme('scepter_sea', 10), true);
  assert.equal(canSelectTheme('tech_red', 10), true);
  assert.equal(canSelectTheme('hand_of_god', 10), true);
  assert.equal(canSelectTheme('original', 10), true);
});

test('canDeleteChannel allows only the channel owner to delete the channel', () => {
  assert.equal(canDeleteChannel('usr_owner', 'usr_owner'), true);
  assert.equal(canDeleteChannel('usr_owner', 'usr_other'), false);
  assert.equal(canDeleteChannel('usr_owner', null), false);
});

