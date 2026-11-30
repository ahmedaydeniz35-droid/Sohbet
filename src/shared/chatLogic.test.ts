import test from 'node:test';
import assert from 'node:assert/strict';
import {
  castPollVote,
  classifyAttachmentFile,
  filterMessages,
  formatDurationSec,
  formatFileSize,
  formatMessageNotificationPreview,
  getDmChannelId,
  getVisibleChannelsForMember,
  isMemberDmChannel,
  joinOrReconnectMember,
  normalizeAudioDataUrl,
  normalizeInlineDataUrl,
  normalizeRoomCode,
  sanitizeChannelSlug,
  shouldNotifyForMessage,
  toggleReaction,
  upsertMessage,
  validateDisplayName,
} from './chatLogic';
import { MAX_ROOM_MEMBERS, Message, PollData, Room } from './types';

function makeRoomWithMembers(count: number): Room {
  const members = Array.from({ length: count }, (_, idx) => ({
    id: `m_${idx + 1}`,
    name: `Üye ${idx + 1}`,
    color: 'indigo' as const,
    seat: idx + 1,
    joinedAt: '2026-11-26T10:00:00.000Z',
    online: true,
  }));

  return {
    code: 'TEST06',
    name: 'Test Altılı',
    createdAt: '2026-11-26T10:00:00.000Z',
    members,
    channels: [
      { id: 'genel', name: 'genel', type: 'channel', createdAt: '2026-11-26T10:00:00.000Z' },
      {
        id: 'dm_m_1__m_2',
        name: 'DM',
        type: 'dm',
        dmParticipants: ['m_1', 'm_2'],
        createdAt: '2026-11-26T10:00:00.000Z',
      },
    ],
    messages: [],
  };
}

test('enforces strict 6-person room limit', () => {
  const room = makeRoomWithMembers(MAX_ROOM_MEMBERS);
  const seventh = joinOrReconnectMember(room, { name: 'Yedinci Kişi' });
  assert.equal(seventh.ok, false);
  assert.match(seventh.error ?? '', /6 kişi kapasitesine ulaştı/);
  assert.equal(room.members.length, 6);
});

test('allows existing member to reconnect even when room has 6 members', () => {
  const room = makeRoomWithMembers(MAX_ROOM_MEMBERS);
  room.members[2].online = false;
  const reconnecting = joinOrReconnectMember(room, { memberId: 'm_3', name: 'Üye 3' });
  assert.equal(reconnecting.ok, true);
  assert.equal(reconnecting.member?.seat, 3);
  assert.equal(reconnecting.member?.online, true);
  assert.equal(room.members.length, 6);
});

test('assigns next free seat when someone joins below capacity', () => {
  const room = makeRoomWithMembers(3);
  const fourth = joinOrReconnectMember(room, { name: 'Zeynep' });
  assert.equal(fourth.ok, true);
  assert.equal(fourth.member?.seat, 4);
  assert.equal(room.members.length, 4);
});

test('upsertMessage is idempotent on reconnect and updates existing messages', () => {
  const msg: Message = {
    id: 'msg_1',
    channelId: 'genel',
    senderId: 'm_1',
    senderName: 'Ahmet',
    senderColor: 'indigo',
    content: 'Selam',
    createdAt: '2026-11-26T12:00:00.000Z',
    reactions: {},
  };

  let list = upsertMessage([], msg);
  list = upsertMessage(list, msg);
  assert.equal(list.length, 1);

  list = upsertMessage(list, { ...msg, content: 'Selamlar!' });
  assert.equal(list.length, 1);
  assert.equal(list[0].content, 'Selamlar!');
});

test('toggleReaction adds and removes member emoji reactions cleanly', () => {
  let reactions: Record<string, string[]> = {};
  reactions = toggleReaction(reactions, '🔥', 'm_1');
  assert.deepEqual(reactions, { '🔥': ['m_1'] });

  reactions = toggleReaction(reactions, '🔥', 'm_2');
  assert.deepEqual(reactions, { '🔥': ['m_1', 'm_2'] });

  reactions = toggleReaction(reactions, '🔥', 'm_1');
  assert.deepEqual(reactions, { '🔥': ['m_2'] });

  reactions = toggleReaction(reactions, '🔥', 'm_2');
  assert.deepEqual(reactions, {});
});

test('castPollVote moves vote between options and allows unvoting', () => {
  let poll: PollData = {
    question: 'Akşam nerede buluşalım?',
    options: [
      { id: 'o1', label: 'Kadıköy', voterIds: [] },
      { id: 'o2', label: 'Beşiktaş', voterIds: [] },
    ],
  };

  poll = castPollVote(poll, 'o1', 'm_1');
  assert.deepEqual(poll.options[0].voterIds, ['m_1']);
  assert.deepEqual(poll.options[1].voterIds, []);

  // Switch vote
  poll = castPollVote(poll, 'o2', 'm_1');
  assert.deepEqual(poll.options[0].voterIds, []);
  assert.deepEqual(poll.options[1].voterIds, ['m_1']);

  // Toggle off
  poll = castPollVote(poll, 'o2', 'm_1');
  assert.deepEqual(poll.options[1].voterIds, []);
});

test('DM visibility and channel helpers filter accurately', () => {
  const room = makeRoomWithMembers(4);
  assert.equal(getDmChannelId('m_2', 'm_1'), 'dm_m_1__m_2');

  const visibleForM1 = getVisibleChannelsForMember(room.channels, 'm_1');
  assert.equal(visibleForM1.length, 2);

  const visibleForM3 = getVisibleChannelsForMember(room.channels, 'm_3');
  assert.equal(visibleForM3.length, 1);
  assert.equal(visibleForM3[0].id, 'genel');
});

test('validation, slugification, and message search work with Turkish characters', () => {
  assert.equal(normalizeRoomCode(' halka-6! '), 'HALKA6');
  assert.equal(validateDisplayName(' A ').valid, false);
  assert.equal(validateDisplayName('  Çağrı   Yılmaz ').value, 'Çağrı Yılmaz');
  assert.equal(sanitizeChannelSlug('Akşam Buluşması!'), 'aksam-bulusmasi');

  const msgs: Message[] = [
    {
      id: '1',
      channelId: 'genel',
      senderId: 'm_1',
      senderName: 'Elif',
      senderColor: 'rose',
      content: 'Kahve içmeye gidelim mi?',
      createdAt: '2026-11-26T12:00:00.000Z',
      reactions: {},
    },
    {
      id: '2',
      channelId: 'genel',
      senderId: 'm_2',
      senderName: 'Mert',
      senderColor: 'emerald',
      content: 'Saat 20:00 uygun.',
      createdAt: '2026-11-26T12:01:00.000Z',
      reactions: {},
    },
  ];

  const found = filterMessages(msgs, 'genel', 'kahve');
  assert.equal(found.length, 1);
  assert.equal(found[0].id, '1');
});

test('normalizeAudioDataUrl strips codec params and formatDurationSec formats mm:ss', () => {
  assert.equal(
    normalizeAudioDataUrl('data:audio/webm;codecs=opus;base64,GkXfo59ChoEBQveBAULygQ=='),
    'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQ==',
  );
  assert.equal(
    normalizeAudioDataUrl('data:audio/mp4;base64,AAAA'),
    'data:audio/mp4;base64,AAAA',
  );
  assert.equal(normalizeAudioDataUrl('not-a-data-url'), '');
  assert.equal(formatDurationSec(0), '0:00');
  assert.equal(formatDurationSec(9), '0:09');
  assert.equal(formatDurationSec(75), '1:15');
});

test('classifyAttachmentFile, formatFileSize, and attachment search work for apk, pdf, video, photo, audio', () => {
  assert.deepEqual(classifyAttachmentFile('altili-v2.apk', ''), {
    category: 'apk',
    mimeType: 'application/vnd.android.package-archive',
  });
  assert.deepEqual(classifyAttachmentFile('rapor.pdf', 'application/pdf'), {
    category: 'pdf',
    mimeType: 'application/pdf',
  });
  assert.deepEqual(classifyAttachmentFile('tatil.MOV', 'video/quicktime'), {
    category: 'video',
    mimeType: 'video/quicktime',
  });
  assert.deepEqual(classifyAttachmentFile('foto.JPG', ''), {
    category: 'image',
    mimeType: 'image/jpeg',
  });
  assert.deepEqual(classifyAttachmentFile('muzik.mp3', ''), {
    category: 'audio',
    mimeType: 'audio/mpeg',
  });
  assert.deepEqual(classifyAttachmentFile('arsiv.zip', 'application/zip'), {
    category: 'file',
    mimeType: 'application/zip',
  });

  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(5 * 1024 * 1024), '5.0 MB');
  assert.equal(
    normalizeInlineDataUrl('data:image/jpeg;charset=utf-8;base64,AAAA', 'image/jpeg'),
    'data:image/jpeg;base64,AAAA',
  );

  const msgs: Message[] = [
    {
      id: 'a1',
      channelId: 'genel',
      senderId: 'm_1',
      senderName: 'Ahmet',
      senderColor: 'indigo',
      content: '',
      createdAt: '2026-11-28T10:00:00.000Z',
      reactions: {},
      attachment: {
        name: 'altili-release.apk',
        mimeType: 'application/vnd.android.package-archive',
        category: 'apk',
        sizeBytes: 4200000,
        chunkCount: 12,
        fileId: 'file_abc123',
      },
    },
  ];
  assert.equal(filterMessages(msgs, 'genel', 'apk').length, 1);
  assert.equal(filterMessages(msgs, 'genel', 'release').length, 1);
  assert.equal(filterMessages(msgs, 'genel', 'pdf').length, 0);
});

test('notification preview formatting and DM/timestamp filtering work accurately', () => {
  assert.equal(isMemberDmChannel('dm_m_1__m_2', 'm_1'), true);
  assert.equal(isMemberDmChannel('dm_m_1__m_2', 'm_2'), true);
  assert.equal(isMemberDmChannel('dm_m_1__m_2', 'm_3'), false);
  assert.equal(isMemberDmChannel('genel', 'm_1'), false);

  const apkMsg: Message = {
    id: 'n1',
    channelId: 'genel',
    senderId: 'm_2',
    senderName: 'Mert',
    senderColor: 'emerald',
    content: 'Yeni sürüm',
    createdAt: '2026-11-28T12:05:00.000Z',
    reactions: {},
    attachment: {
      name: 'altili.apk',
      mimeType: 'application/vnd.android.package-archive',
      category: 'apk',
      sizeBytes: 1024000,
      chunkCount: 3,
      fileId: 'file_1',
    },
  };

  assert.deepEqual(formatMessageNotificationPreview(apkMsg, 'genel'), {
    title: 'Mert · #genel',
    body: 'Android APK: altili.apk — Yeni sürüm',
  });

  // Notify when backgrounded, even on active channel
  assert.equal(
    shouldNotifyForMessage({
      message: apkMsg,
      selfMemberId: 'm_1',
      lastSeenIso: '2026-11-28T12:04:00.000Z',
      appInForeground: false,
      activeChannelId: 'genel',
    }),
    true,
  );

  // Do not notify for own messages or when foreground on same channel
  assert.equal(
    shouldNotifyForMessage({
      message: apkMsg,
      selfMemberId: 'm_2',
      lastSeenIso: '2026-11-28T12:04:00.000Z',
      appInForeground: false,
      activeChannelId: 'genel',
    }),
    false,
  );
  assert.equal(
    shouldNotifyForMessage({
      message: apkMsg,
      selfMemberId: 'm_1',
      lastSeenIso: '2026-11-28T12:04:00.000Z',
      appInForeground: true,
      activeChannelId: 'genel',
    }),
    false,
  );
});


