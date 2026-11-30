import {
  AttachmentCategory,
  AVATAR_COLORS,
  AvatarColor,
  Channel,
  MAX_ROOM_MEMBERS,
  Member,
  Message,
  PollData,
  Room,
} from './types';

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024; // 20 MB
export const ATTACHMENT_CHUNK_RAW_BYTES = 360_000; // 480,000 base64 chars (< 500,000 Firestore limit)
export const MAX_ATTACHMENT_CHUNKS = 64;

export function normalizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function validateDisplayName(raw: string): { valid: boolean; value: string; error?: string } {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2) {
    return { valid: false, value: trimmed, error: 'İsim en az 2 karakter olmalıdır.' };
  }
  if (trimmed.length > 24) {
    return { valid: false, value: trimmed, error: 'İsim en fazla 24 karakter olabilir.' };
  }
  return { valid: true, value: trimmed };
}

export function validateRoomName(raw: string): { valid: boolean; value: string; error?: string } {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2) {
    return { valid: false, value: trimmed, error: 'Oda adı en az 2 karakter olmalıdır.' };
  }
  if (trimmed.length > 36) {
    return { valid: false, value: trimmed, error: 'Oda adı en fazla 36 karakter olabilir.' };
  }
  return { valid: true, value: trimmed };
}

export function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function findNextAvailableSeat(members: Member[]): number | null {
  const usedSeats = new Set(members.map((m) => m.seat));
  for (let seat = 1; seat <= MAX_ROOM_MEMBERS; seat += 1) {
    if (!usedSeats.has(seat)) {
      return seat;
    }
  }
  return null;
}

export function pickMemberColor(preferred: AvatarColor | undefined, members: Member[]): AvatarColor {
  if (preferred && AVATAR_COLORS.includes(preferred)) {
    return preferred;
  }
  const used = new Set(members.map((m) => m.color));
  return AVATAR_COLORS.find((c) => !used.has(c)) ?? AVATAR_COLORS[members.length % AVATAR_COLORS.length];
}

export interface JoinRoomResult {
  ok: boolean;
  member?: Member;
  error?: string;
}

export function joinOrReconnectMember(
  room: Room,
  params: { memberId?: string; name: string; color?: AvatarColor; now?: string },
): JoinRoomResult {
  const nameCheck = validateDisplayName(params.name);
  if (!nameCheck.valid) {
    return { ok: false, error: nameCheck.error };
  }

  // Reconnect by existing memberId
  if (params.memberId) {
    const existingById = room.members.find((m) => m.id === params.memberId);
    if (existingById) {
      existingById.name = nameCheck.value;
      if (params.color) {
        existingById.color = params.color;
      }
      existingById.online = true;
      return { ok: true, member: existingById };
    }
  }

  // Check if same display name (case-insensitive) is already a member -> allow reclaiming seat if offline or matching
  const existingByName = room.members.find(
    (m) => m.name.toLocaleLowerCase('tr-TR') === nameCheck.value.toLocaleLowerCase('tr-TR'),
  );
  if (existingByName) {
    if (existingByName.online) {
      return {
        ok: false,
        error: `"${nameCheck.value}" şu anda odada aktif. Farklı bir isim seçin.`,
      };
    }
    existingByName.online = true;
    if (params.color) {
      existingByName.color = params.color;
    }
    return { ok: true, member: existingByName };
  }

  // Enforce 6-person room cap
  if (room.members.length >= MAX_ROOM_MEMBERS) {
    return {
      ok: false,
      error: `Bu oda ${MAX_ROOM_MEMBERS} kişi kapasitesine ulaştı (${MAX_ROOM_MEMBERS}/${MAX_ROOM_MEMBERS} dolu).`,
    };
  }

  const nextSeat = findNextAvailableSeat(room.members);
  if (nextSeat === null) {
    return {
      ok: false,
      error: `Bu oda ${MAX_ROOM_MEMBERS} kişi kapasitesine ulaştı (${MAX_ROOM_MEMBERS}/${MAX_ROOM_MEMBERS} dolu).`,
    };
  }

  const newMember: Member = {
    id: params.memberId || `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name: nameCheck.value,
    color: pickMemberColor(params.color, room.members),
    seat: nextSeat,
    joinedAt: params.now ?? new Date().toISOString(),
    online: true,
  };

  room.members.push(newMember);
  return { ok: true, member: newMember };
}

export function upsertMessage(messages: Message[], incoming: Message): Message[] {
  const idx = messages.findIndex((m) => m.id === incoming.id);
  if (idx === -1) {
    return [...messages, incoming];
  }
  const next = [...messages];
  next[idx] = incoming;
  return next;
}

export function toggleReaction(
  reactions: Record<string, string[]>,
  emoji: string,
  memberId: string,
): Record<string, string[]> {
  const next: Record<string, string[]> = {};
  for (const [key, users] of Object.entries(reactions)) {
    next[key] = [...users];
  }

  const currentUsers = next[emoji] ?? [];
  if (currentUsers.includes(memberId)) {
    const filtered = currentUsers.filter((id) => id !== memberId);
    if (filtered.length === 0) {
      delete next[emoji];
    } else {
      next[emoji] = filtered;
    }
  } else {
    next[emoji] = [...currentUsers, memberId];
  }

  return next;
}

export function castPollVote(poll: PollData, optionId: string, memberId: string): PollData {
  const optionExists = poll.options.some((o) => o.id === optionId);
  if (!optionExists) {
    return poll;
  }

  const alreadyVotedSame = poll.options.find((o) => o.id === optionId)?.voterIds.includes(memberId);

  return {
    ...poll,
    options: poll.options.map((opt) => {
      const withoutUser = opt.voterIds.filter((id) => id !== memberId);
      if (opt.id === optionId && !alreadyVotedSame) {
        return { ...opt, voterIds: [...withoutUser, memberId] };
      }
      return { ...opt, voterIds: withoutUser };
    }),
  };
}

export function getDmChannelId(memberA: string, memberB: string): string {
  const [first, second] = [memberA, memberB].sort();
  return `dm_${first}__${second}`;
}

export function getVisibleChannelsForMember(channels: Channel[], memberId: string): Channel[] {
  return channels.filter(
    (ch) => ch.type === 'channel' || (ch.dmParticipants && ch.dmParticipants.includes(memberId)),
  );
}

export function filterMessages(
  messages: Message[],
  channelId: string,
  searchQuery: string,
): Message[] {
  const channelMsgs = messages.filter((m) => m.channelId === channelId);
  const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
  if (!q) {
    return channelMsgs;
  }
  return channelMsgs.filter((m) => {
    if (m.deleted) return false;
    const textMatch = m.content.toLocaleLowerCase('tr-TR').includes(q);
    const senderMatch = m.senderName.toLocaleLowerCase('tr-TR').includes(q);
    const pollMatch = m.poll?.question.toLocaleLowerCase('tr-TR').includes(q) ?? false;
    const audioMatch = Boolean(m.audio) && 'sesli mesaj'.includes(q);
    const attachmentMatch = m.attachment
      ? m.attachment.name.toLocaleLowerCase('tr-TR').includes(q) ||
        getAttachmentCategoryLabel(m.attachment.category).toLocaleLowerCase('tr-TR').includes(q)
      : false;
    return textMatch || senderMatch || pollMatch || audioMatch || attachmentMatch;
  });
}

export function normalizeMimeType(rawMime: string): string {
  const clean = rawMime.split(';')[0].trim().toLowerCase();
  if (/^[a-z0-9.+_-]+\/[a-z0-9.+_-]+$/.test(clean)) {
    return clean.slice(0, 120);
  }
  return 'application/octet-stream';
}

export function classifyAttachmentFile(
  fileName: string,
  rawMime: string,
): { category: AttachmentCategory; mimeType: string } {
  const ext = fileName.split('.').pop()?.trim().toLowerCase() ?? '';
  const mime = normalizeMimeType(rawMime);

  if (ext === 'apk' || mime === 'application/vnd.android.package-archive') {
    return { category: 'apk', mimeType: 'application/vnd.android.package-archive' };
  }
  if (ext === 'pdf' || mime === 'application/pdf') {
    return { category: 'pdf', mimeType: 'application/pdf' };
  }
  if (
    mime.startsWith('image/') ||
    ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg'].includes(ext)
  ) {
    const fallbackMime =
      mime.startsWith('image/')
        ? mime
        : ext === 'png'
          ? 'image/png'
          : ext === 'webp'
            ? 'image/webp'
            : ext === 'gif'
              ? 'image/gif'
              : ext === 'svg'
                ? 'image/svg+xml'
                : 'image/jpeg';
    return { category: 'image', mimeType: fallbackMime };
  }
  if (
    mime.startsWith('video/') ||
    ['mp4', 'webm', 'mov', 'm4v', '3gp', 'mkv', 'avi'].includes(ext)
  ) {
    const fallbackMime =
      mime.startsWith('video/')
        ? mime
        : ext === 'webm'
          ? 'video/webm'
          : ext === 'mov'
            ? 'video/quicktime'
            : 'video/mp4';
    return { category: 'video', mimeType: fallbackMime };
  }
  if (
    mime.startsWith('audio/') ||
    ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus'].includes(ext)
  ) {
    const fallbackMime =
      mime.startsWith('audio/')
        ? mime
        : ext === 'mp3'
          ? 'audio/mpeg'
          : ext === 'wav'
            ? 'audio/wav'
            : ext === 'ogg' || ext === 'opus'
              ? 'audio/ogg'
              : ext === 'aac'
                ? 'audio/aac'
                : 'audio/mp4';
    return { category: 'audio', mimeType: fallbackMime };
  }
  return { category: 'file', mimeType: mime };
}

export function getAttachmentCategoryLabel(category: AttachmentCategory): string {
  switch (category) {
    case 'image':
      return 'Fotoğraf';
    case 'video':
      return 'Video';
    case 'audio':
      return 'Ses Dosyası';
    case 'pdf':
      return 'PDF Belgesi';
    case 'apk':
      return 'Android APK';
    case 'file':
      return 'Dosya';
  }
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function sanitizeAttachmentName(rawName: string): string {
  const cleaned = rawName.trim().replace(/[\r\n\t]+/g, ' ');
  return (cleaned || 'dosya').slice(0, 160);
}

export function normalizeInlineDataUrl(rawDataUrl: string, fallbackMime: string): string {
  const match = /^data:([a-zA-Z0-9.+_-]+\/[a-zA-Z0-9.+_-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/.exec(
    rawDataUrl.trim(),
  );
  if (!match) return '';
  const mime = normalizeMimeType(match[1] || fallbackMime);
  const base64 = match[2];
  return `data:${mime};base64,${base64}`;
}

export function normalizeAudioDataUrl(rawDataUrl: string): string {
  const match = /^data:(audio\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/.exec(
    rawDataUrl.trim(),
  );
  if (!match) return '';
  const mime = match[1].toLowerCase();
  const base64 = match[2];
  return `data:${mime};base64,${base64}`;
}

export function formatDurationSec(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function sanitizeChannelSlug(raw: string): string {
  return raw
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9-\s]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase('tr-TR');
  return (parts[0][0] + parts[parts.length - 1][0]).toLocaleUpperCase('tr-TR');
}

export function isMemberDmChannel(channelId: string, memberId: string): boolean {
  if (!channelId.startsWith('dm_')) return false;
  return channelId.startsWith(`dm_${memberId}__`) || channelId.endsWith(`__${memberId}`);
}

export function formatMessageNotificationPreview(
  message: Message,
  channelName?: string,
): { title: string; body: string } {
  const channelLabel = message.channelId.startsWith('dm_')
    ? 'Özel Mesaj'
    : `#${channelName || message.channelId}`;
  const title = `${message.senderName} · ${channelLabel}`;
  const trimmed = message.content.trim();

  if (message.audio) {
    return {
      title,
      body: `Sesli mesaj (${formatDurationSec(message.audio.durationSec)})`,
    };
  }
  if (message.attachment) {
    const label = getAttachmentCategoryLabel(message.attachment.category);
    const prefix = message.attachment.name ? `${label}: ${message.attachment.name}` : label;
    return {
      title,
      body: trimmed ? `${prefix} — ${trimmed}` : prefix,
    };
  }
  if (message.poll) {
    return {
      title,
      body: `Anket: ${message.poll.question}`,
    };
  }
  return {
    title,
    body: trimmed || 'Yeni mesaj',
  };
}

export function shouldNotifyForMessage(params: {
  message: Message;
  selfMemberId: string;
  lastSeenIso: string;
  appInForeground: boolean;
  activeChannelId: string;
}): boolean {
  const { message, selfMemberId, lastSeenIso, appInForeground, activeChannelId } = params;
  if (message.deleted) return false;
  if (message.senderId === selfMemberId) return false;
  if (message.channelId.startsWith('dm_') && !isMemberDmChannel(message.channelId, selfMemberId)) {
    return false;
  }
  if (appInForeground && message.channelId === activeChannelId) {
    return false;
  }
  const createdMs = Date.parse(message.createdAt);
  const lastSeenMs = Date.parse(lastSeenIso);
  if (!Number.isNaN(createdMs) && !Number.isNaN(lastSeenMs) && createdMs <= lastSeenMs) {
    return false;
  }
  return true;
}

