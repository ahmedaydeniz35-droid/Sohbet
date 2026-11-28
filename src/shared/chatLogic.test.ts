import test from 'node:test';
import assert from 'node:assert/strict';
import {
  castPollVote,
  filterMessages,
  getDmChannelId,
  getVisibleChannelsForMember,
  joinOrReconnectMember,
  normalizeRoomCode,
  sanitizeChannelSlug,
  toggleReaction,
  upsertMessage,
  validateDisplayName,
} from './chatLogic';
import { buildApiUrl, buildWsUrl, normalizeServerUrl } from '../utils/serverConfig';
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

test('serverConfig normalizes remote HTTPS and LAN HTTP URLs for APK and web', () => {
  assert.equal(normalizeServerUrl('sohbet.onrender.com/'), 'https://sohbet.onrender.com');
  assert.equal(normalizeServerUrl('192.168.1.25:3000/'), 'http://192.168.1.25:3000');
  assert.equal(normalizeServerUrl('https://chat.example.com///'), 'https://chat.example.com');

  assert.equal(buildApiUrl('/api/rooms', ''), '/api/rooms');
  assert.equal(
    buildApiUrl('/api/rooms', 'https://sohbet.onrender.com/'),
    'https://sohbet.onrender.com/api/rooms',
  );
  assert.equal(
    buildWsUrl('/ws', 'https://sohbet.onrender.com'),
    'wss://sohbet.onrender.com/ws',
  );
  assert.equal(
    buildWsUrl('/ws', 'http://192.168.1.25:3000'),
    'ws://192.168.1.25:3000/ws',
  );
});

