import fs from 'fs';
import path from 'path';
import {
  castPollVote,
  generateRoomCode,
  getDmChannelId,
  getVisibleChannelsForMember,
  joinOrReconnectMember,
  normalizeRoomCode,
  sanitizeChannelSlug,
  toggleReaction,
  upsertMessage,
  validateRoomName,
} from '../shared/chatLogic';
import {
  AvatarColor,
  Channel,
  MAX_ROOM_MEMBERS,
  Member,
  Message,
  Room,
  RoomSummary,
} from '../shared/types';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'rooms.json');

function createSeedRoom(): Room {
  const baseTime = Date.now() - 1000 * 60 * 45;
  const t = (minsOffset: number) => new Date(baseTime + minsOffset * 60 * 1000).toISOString();

  const members: Member[] = [
    {
      id: 'seed_elif',
      name: 'Elif',
      color: 'rose',
      seat: 1,
      joinedAt: t(0),
      online: false,
    },
    {
      id: 'seed_mert',
      name: 'Mert',
      color: 'indigo',
      seat: 2,
      joinedAt: t(2),
      online: false,
    },
    {
      id: 'seed_defne',
      name: 'Defne',
      color: 'emerald',
      seat: 3,
      joinedAt: t(5),
      online: false,
    },
  ];

  const channels: Channel[] = [
    {
      id: 'genel',
      name: 'genel',
      topic: 'Altılı grubumuzun ana sohbet kanalı',
      type: 'channel',
      createdAt: t(0),
    },
    {
      id: 'planlama',
      name: 'planlama',
      topic: 'Buluşmalar, hafta sonu planları ve kararlar',
      type: 'channel',
      createdAt: t(0),
    },
    {
      id: 'paylasim',
      name: 'paylasim',
      topic: 'Müzik, film, makale ve link arşivi',
      type: 'channel',
      createdAt: t(0),
    },
  ];

  const messages: Message[] = [
    {
      id: 'seed_msg_1',
      channelId: 'genel',
      senderId: 'seed_elif',
      senderName: 'Elif',
      senderColor: 'rose',
      content: 'Selam herkes! Bu hafta sonu buluşma işini artık buradan netleştirelim dedim.',
      createdAt: t(8),
      pinned: true,
      reactions: { '👍': ['seed_mert', 'seed_defne'], '🔥': ['seed_mert'] },
    },
    {
      id: 'seed_msg_2',
      channelId: 'genel',
      senderId: 'seed_mert',
      senderName: 'Mert',
      senderColor: 'indigo',
      content: 'Harika fikir. Kalan 3 kişi de davet koduyla katılınca tam 6 kişi oluruz.',
      createdAt: t(12),
      replyToId: 'seed_msg_1',
      reactions: { '❤️': ['seed_elif'] },
    },
    {
      id: 'seed_msg_3',
      channelId: 'genel',
      senderId: 'seed_defne',
      senderName: 'Defne',
      senderColor: 'emerald',
      content: 'Cumartesi akşamı için mekan anketi açtım, oyunuzu verin lütfen:',
      createdAt: t(18),
      reactions: {},
      poll: {
        question: 'Cumartesi akşamı nerede buluşalım?',
        options: [
          { id: 'opt_1', label: 'Moda Sahil — Kahve & Sohbet', voterIds: ['seed_elif', 'seed_defne'] },
          { id: 'opt_2', label: 'Karaköy — Akşam Yemeği', voterIds: ['seed_mert'] },
          { id: 'opt_3', label: 'Evde Masa Oyunu Gecesi', voterIds: [] },
        ],
      },
    },
    {
      id: 'seed_msg_4',
      channelId: 'planlama',
      senderId: 'seed_mert',
      senderName: 'Mert',
      senderColor: 'indigo',
      content: 'Saat 19:30 herkes için uygun mu? Masa rezervasyonunu ona göre yaptırayım.',
      createdAt: t(25),
      pinned: true,
      reactions: { '👏': ['seed_defne'] },
    },
    {
      id: 'seed_msg_5',
      channelId: 'paylasim',
      senderId: 'seed_defne',
      senderName: 'Defne',
      senderColor: 'emerald',
      content: 'Yolculuk listesi için ortak çalma listesi notlarını buraya bırakıyorum.',
      createdAt: t(31),
      reactions: {},
    },
  ];

  return {
    code: 'HALKA6',
    name: 'Bizim Altılı',
    createdAt: t(0),
    members,
    channels,
    messages,
  };
}

export class RoomStore {
  private rooms = new Map<string, Room>();
  private saveTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.load();
  }

  private load() {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Room[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          for (const room of parsed) {
            // Reset online flags on fresh server start until sockets reconnect
            room.members = room.members.map((m) => ({ ...m, online: false }));
            this.rooms.set(room.code, room);
          }
        }
      }
    } catch (err) {
      console.error('Oda verileri yüklenemedi:', err);
    }

    if (!this.rooms.has('HALKA6')) {
      this.rooms.set('HALKA6', createSeedRoom());
      this.persistNow();
    }
  }

  private schedulePersist() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
    }
    this.saveTimer = setTimeout(() => {
      this.persistNow();
    }, 150);
  }

  private persistNow() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const snapshot = Array.from(this.rooms.values());
      fs.writeFileSync(DATA_FILE, JSON.stringify(snapshot, null, 2), 'utf-8');
    } catch (err) {
      console.error('Oda verileri kaydedilemedi:', err);
    }
  }

  getRoom(codeRaw: string): Room | undefined {
    const code = normalizeRoomCode(codeRaw);
    return this.rooms.get(code);
  }

  getRoomSummary(codeRaw: string): RoomSummary | null {
    const room = this.getRoom(codeRaw);
    if (!room) return null;
    return {
      code: room.code,
      name: room.name,
      memberCount: room.members.length,
      maxMembers: MAX_ROOM_MEMBERS,
      onlineCount: room.members.filter((m) => m.online).length,
    };
  }

  createRoom(params: {
    roomName: string;
    displayName: string;
    color?: AvatarColor;
  }): { ok: boolean; room?: Room; member?: Member; error?: string } {
    const roomNameCheck = validateRoomName(params.roomName);
    if (!roomNameCheck.valid) {
      return { ok: false, error: roomNameCheck.error };
    }

    let code = generateRoomCode();
    while (this.rooms.has(code)) {
      code = generateRoomCode();
    }

    const now = new Date().toISOString();
    const room: Room = {
      code,
      name: roomNameCheck.value,
      createdAt: now,
      members: [],
      channels: [
        {
          id: 'genel',
          name: 'genel',
          topic: '6 kişilik ana sohbet kanalı',
          type: 'channel',
          createdAt: now,
        },
        {
          id: 'planlama',
          name: 'planlama',
          topic: 'Kararlar, saatler ve anketler',
          type: 'channel',
          createdAt: now,
        },
      ],
      messages: [],
    };

    const joinRes = joinOrReconnectMember(room, {
      name: params.displayName,
      color: params.color,
      now,
    });
    if (!joinRes.ok || !joinRes.member) {
      return { ok: false, error: joinRes.error };
    }

    this.rooms.set(code, room);
    this.schedulePersist();
    return { ok: true, room, member: joinRes.member };
  }

  joinRoom(
    codeRaw: string,
    params: { memberId?: string; name: string; color?: AvatarColor },
  ): { ok: boolean; room?: Room; member?: Member; error?: string } {
    const room = this.getRoom(codeRaw);
    if (!room) {
      return { ok: false, error: 'Bu oda koduna sahip bir sohbet odası bulunamadı.' };
    }

    const res = joinOrReconnectMember(room, params);
    if (!res.ok || !res.member) {
      return { ok: false, error: res.error };
    }

    this.schedulePersist();
    return { ok: true, room, member: res.member };
  }

  leaveRoomPermanently(codeRaw: string, memberId: string): { ok: boolean; room?: Room } {
    const room = this.getRoom(codeRaw);
    if (!room) return { ok: false };
    const before = room.members.length;
    room.members = room.members.filter((m) => m.id !== memberId);
    if (room.members.length !== before) {
      this.schedulePersist();
    }
    return { ok: true, room };
  }

  setMemberOnline(codeRaw: string, memberId: string, online: boolean): Member[] | null {
    const room = this.getRoom(codeRaw);
    if (!room) return null;
    const member = room.members.find((m) => m.id === memberId);
    if (!member) return null;
    member.online = online;
    return room.members;
  }

  getSanitizedRoomForMember(room: Room, memberId: string): Room {
    const visibleChannels = getVisibleChannelsForMember(room.channels, memberId);
    const visibleIds = new Set(visibleChannels.map((c) => c.id));
    return {
      ...room,
      channels: visibleChannels,
      messages: room.messages.filter((m) => visibleIds.has(m.channelId)),
    };
  }

  addMessage(
    codeRaw: string,
    memberId: string,
    payload: {
      id: string;
      channelId: string;
      content: string;
      replyToId?: string;
      poll?: { question: string; options: string[] };
    },
  ): { ok: boolean; message?: Message; channel?: Channel; error?: string } {
    const room = this.getRoom(codeRaw);
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    const member = room.members.find((m) => m.id === memberId);
    if (!member) return { ok: false, error: 'Oda üyesi değilsiniz.' };

    const channel = room.channels.find((c) => c.id === payload.channelId);
    if (!channel) return { ok: false, error: 'Kanal bulunamadı.' };
    if (channel.type === 'dm' && !channel.dmParticipants?.includes(memberId)) {
      return { ok: false, error: 'Bu özel sohbete erişiminiz yok.' };
    }

    const content = payload.content.trim().slice(0, 2000);
    if (!content && !payload.poll) {
      return { ok: false, error: 'Boş mesaj gönderilemez.' };
    }

    // Idempotency guard
    const existing = room.messages.find((m) => m.id === payload.id);
    if (existing) {
      return { ok: true, message: existing, channel };
    }

    let pollData: Message['poll'] = undefined;
    if (payload.poll) {
      const question = payload.poll.question.trim().slice(0, 140);
      const cleanOpts = payload.poll.options
        .map((o) => o.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 5);
      if (question.length >= 2 && cleanOpts.length >= 2) {
        pollData = {
          question,
          options: cleanOpts.map((label, idx) => ({
            id: `opt_${Date.now().toString(36)}_${idx}`,
            label,
            voterIds: [],
          })),
        };
      }
    }

    const msg: Message = {
      id: payload.id || `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      channelId: channel.id,
      senderId: member.id,
      senderName: member.name,
      senderColor: member.color,
      content: content || (pollData ? pollData.question : ''),
      createdAt: new Date().toISOString(),
      replyToId: payload.replyToId,
      reactions: {},
      poll: pollData,
    };

    room.messages = upsertMessage(room.messages, msg);
    this.schedulePersist();
    return { ok: true, message: msg, channel };
  }

  editMessage(
    codeRaw: string,
    memberId: string,
    messageId: string,
    newContent: string,
  ): { message?: Message; channel?: Channel } {
    const room = this.getRoom(codeRaw);
    if (!room) return {};
    const msg = room.messages.find((m) => m.id === messageId);
    if (!msg || msg.senderId !== memberId || msg.deleted) return {};
    const trimmed = newContent.trim().slice(0, 2000);
    if (!trimmed) return {};
    msg.content = trimmed;
    msg.editedAt = new Date().toISOString();
    this.schedulePersist();
    return { message: msg, channel: room.channels.find((c) => c.id === msg.channelId) };
  }

  deleteMessage(
    codeRaw: string,
    memberId: string,
    messageId: string,
  ): { message?: Message; channel?: Channel } {
    const room = this.getRoom(codeRaw);
    if (!room) return {};
    const msg = room.messages.find((m) => m.id === messageId);
    if (!msg || msg.senderId !== memberId) return {};
    msg.deleted = true;
    msg.pinned = false;
    msg.content = 'Bu mesaj silindi.';
    msg.editedAt = new Date().toISOString();
    this.schedulePersist();
    return { message: msg, channel: room.channels.find((c) => c.id === msg.channelId) };
  }

  reactMessage(
    codeRaw: string,
    memberId: string,
    messageId: string,
    emoji: string,
  ): { message?: Message; channel?: Channel } {
    const room = this.getRoom(codeRaw);
    if (!room) return {};
    const msg = room.messages.find((m) => m.id === messageId);
    if (!msg || msg.deleted) return {};
    const channel = room.channels.find((c) => c.id === msg.channelId);
    if (!channel) return {};
    if (channel.type === 'dm' && !channel.dmParticipants?.includes(memberId)) return {};
    msg.reactions = toggleReaction(msg.reactions, emoji, memberId);
    this.schedulePersist();
    return { message: msg, channel };
  }

  pinMessage(
    codeRaw: string,
    memberId: string,
    messageId: string,
  ): { message?: Message; channel?: Channel } {
    const room = this.getRoom(codeRaw);
    if (!room) return {};
    const msg = room.messages.find((m) => m.id === messageId);
    if (!msg || msg.deleted) return {};
    const channel = room.channels.find((c) => c.id === msg.channelId);
    if (!channel) return {};
    if (channel.type === 'dm' && !channel.dmParticipants?.includes(memberId)) return {};
    msg.pinned = !msg.pinned;
    this.schedulePersist();
    return { message: msg, channel };
  }

  votePoll(
    codeRaw: string,
    memberId: string,
    messageId: string,
    optionId: string,
  ): { message?: Message; channel?: Channel } {
    const room = this.getRoom(codeRaw);
    if (!room) return {};
    const msg = room.messages.find((m) => m.id === messageId);
    if (!msg || !msg.poll || msg.deleted) return {};
    const channel = room.channels.find((c) => c.id === msg.channelId);
    if (!channel) return {};
    if (channel.type === 'dm' && !channel.dmParticipants?.includes(memberId)) return {};
    msg.poll = castPollVote(msg.poll, optionId, memberId);
    this.schedulePersist();
    return { message: msg, channel };
  }

  createChannel(
    codeRaw: string,
    memberId: string,
    nameRaw: string,
    topic?: string,
  ): { ok: boolean; channel?: Channel; error?: string } {
    const room = this.getRoom(codeRaw);
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    if (!room.members.some((m) => m.id === memberId)) {
      return { ok: false, error: 'Oda üyesi değilsiniz.' };
    }
    const slug = sanitizeChannelSlug(nameRaw);
    if (slug.length < 2) {
      return { ok: false, error: 'Kanal adı en az 2 karakter olmalıdır.' };
    }
    const existing = room.channels.find((c) => c.id === slug);
    if (existing) {
      return { ok: true, channel: existing };
    }
    const channel: Channel = {
      id: slug,
      name: slug,
      topic: topic?.trim().slice(0, 80) || undefined,
      type: 'channel',
      createdAt: new Date().toISOString(),
    };
    room.channels.push(channel);
    this.schedulePersist();
    return { ok: true, channel };
  }

  openDm(
    codeRaw: string,
    memberId: string,
    targetMemberId: string,
  ): { ok: boolean; channel?: Channel; error?: string } {
    const room = this.getRoom(codeRaw);
    if (!room) return { ok: false, error: 'Oda bulunamadı.' };
    const self = room.members.find((m) => m.id === memberId);
    const target = room.members.find((m) => m.id === targetMemberId);
    if (!self || !target || self.id === target.id) {
      return { ok: false, error: 'Geçersiz üye seçimi.' };
    }

    const dmId = getDmChannelId(self.id, target.id);
    const existing = room.channels.find((c) => c.id === dmId);
    if (existing) {
      return { ok: true, channel: existing };
    }

    const dmChannel: Channel = {
      id: dmId,
      name: `${self.name} · ${target.name}`,
      type: 'dm',
      dmParticipants: [self.id, target.id].sort() as [string, string],
      createdAt: new Date().toISOString(),
    };
    room.channels.push(dmChannel);
    this.schedulePersist();
    return { ok: true, channel: dmChannel };
  }
}
