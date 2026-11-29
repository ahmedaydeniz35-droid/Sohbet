import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  castPollVote,
  generateRoomCode,
  getDmChannelId,
  MAX_ATTACHMENT_BYTES,
  normalizeAudioDataUrl,
  normalizeInlineDataUrl,
  normalizeMimeType,
  normalizeRoomCode,
  pickMemberColor,
  sanitizeAttachmentName,
  sanitizeChannelSlug,
  toggleReaction,
  validateDisplayName,
  validateRoomName,
} from '../shared/chatLogic';
import {
  AttachmentCategory,
  AudioData,
  AvatarColor,
  Channel,
  MAX_ROOM_MEMBERS,
  Member,
  Message,
  PollOption,
  PreparedAttachmentPayload,
  REACTION_EMOJIS,
  RoomSummary,
} from '../shared/types';
import {
  chunksToBlobUrl,
  getCachedAttachmentUrl,
  setCachedAttachmentUrl,
} from '../utils/fileHelpers';

export const DEMO_ROOM_CODE = 'HALKA6';

export class RoomBusinessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoomBusinessError';
  }
}

export function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val) {
    return val;
  }
  return new Date().toISOString();
}

const ONLINE_STALE_MS = 60_000;

export function isMemberCurrentlyOnline(data: Record<string, unknown>): boolean {
  if (!data.online) return false;
  const updatedMs = Date.parse(toIsoString(data.updatedAt ?? data.joinedAt));
  if (Number.isNaN(updatedMs)) return Boolean(data.online);
  return Date.now() - updatedMs < ONLINE_STALE_MS;
}

export function mapMemberDoc(data: Record<string, unknown>): Member {
  return {
    id: String(data.id ?? ''),
    name: String(data.name ?? ''),
    color: (data.color as AvatarColor) ?? 'indigo',
    seat: Number(data.seat ?? 1),
    online: isMemberCurrentlyOnline(data),
    joinedAt: toIsoString(data.joinedAt),
  };
}

export function mapChannelDoc(data: Record<string, unknown>): Channel {
  const type = data.type === 'dm' ? 'dm' : 'channel';
  const participants = Array.isArray(data.dmParticipants)
    ? (data.dmParticipants as string[])
    : [];
  return {
    id: String(data.id ?? ''),
    name: String(data.name ?? ''),
    topic: typeof data.topic === 'string' && data.topic ? data.topic : undefined,
    type,
    dmParticipants:
      type === 'dm' && participants.length === 2
        ? [participants[0], participants[1]]
        : undefined,
    createdAt: toIsoString(data.createdAt),
  };
}

export function mapMessageDoc(data: Record<string, unknown>): Message {
  const hasPoll = Boolean(data.hasPoll);
  const pollOptions = Array.isArray(data.pollOptions)
    ? (data.pollOptions as PollOption[])
    : [];
  const hasAudio = Boolean(data.hasAudio);
  const audioData = typeof data.audioData === 'string' ? data.audioData : '';
  const hasAttachment = Boolean(data.hasAttachment);
  const edited = Boolean(data.edited);

  return {
    id: String(data.id ?? ''),
    channelId: String(data.channelId ?? ''),
    senderId: String(data.senderId ?? ''),
    senderName: String(data.senderName ?? ''),
    senderColor: (data.senderColor as AvatarColor) ?? 'indigo',
    content: String(data.content ?? ''),
    createdAt: toIsoString(data.createdAt),
    editedAt: edited ? toIsoString(data.updatedAt) : undefined,
    deleted: Boolean(data.deleted),
    pinned: Boolean(data.pinned),
    replyToId:
      typeof data.replyToId === 'string' && data.replyToId ? data.replyToId : undefined,
    reactions:
      data.reactions && typeof data.reactions === 'object'
        ? (data.reactions as Record<string, string[]>)
        : {},
    poll: hasPoll
      ? {
          question: String(data.pollQuestion ?? ''),
          options: pollOptions,
        }
      : undefined,
    audio:
      hasAudio && audioData
        ? {
            dataUrl: audioData,
            durationSec: Math.max(1, Math.min(120, Math.round(Number(data.audioDuration ?? 1)))),
          }
        : undefined,
    attachment: hasAttachment
      ? {
          fileId:
            typeof data.attachmentFileId === 'string' && data.attachmentFileId
              ? data.attachmentFileId
              : undefined,
          name: String(data.attachmentName ?? 'dosya'),
          mimeType: String(data.attachmentMime ?? 'application/octet-stream'),
          category: (data.attachmentCategory as AttachmentCategory) || 'file',
          sizeBytes: Math.max(0, Number(data.attachmentSize ?? 0)),
          chunkCount: Math.max(0, Number(data.attachmentChunkCount ?? 0)),
          inlineDataUrl:
            typeof data.attachmentInlineData === 'string' && data.attachmentInlineData
              ? data.attachmentInlineData
              : undefined,
        }
      : undefined,
  };
}

function buildDefaultChannels(batch: ReturnType<typeof writeBatch>, roomCode: string) {
  const defaults = [
    { id: 'genel', name: 'genel', topic: '6 kişilik ana sohbet akışı' },
    { id: 'planlar', name: 'planlar', topic: 'Buluşma, görev ve oylama başlıkları' },
    { id: 'duyurular', name: 'duyurular', topic: 'Önemli kararlar ve sabitlenen notlar' },
  ];
  for (const ch of defaults) {
    batch.set(doc(db, 'rooms', roomCode, 'channels', ch.id), {
      id: ch.id,
      name: ch.name,
      topic: ch.topic,
      type: 'channel',
      dmParticipants: [],
      createdAt: serverTimestamp(),
    });
  }
}

export async function ensureDemoRoom(): Promise<void> {
  const roomPath = `rooms/${DEMO_ROOM_CODE}`;
  const roomRef = doc(db, 'rooms', DEMO_ROOM_CODE);
  try {
    const existing = await getDoc(roomRef);
    if (existing.exists()) return;

    const batch = writeBatch(db);
    batch.set(roomRef, {
      code: DEMO_ROOM_CODE,
      name: 'Altılı Tanışma Odası',
      maxMembers: MAX_ROOM_MEMBERS,
      memberCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    buildDefaultChannels(batch, DEMO_ROOM_CODE);

    try {
      await batch.commit();
    } catch (commitError) {
      // If another client raced to create HALKA6, verify it exists before failing
      const checkAfter = await getDoc(roomRef);
      if (checkAfter.exists()) return;
      throw commitError;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, roomPath);
  }
}

export async function getRoomSummary(rawCode: string): Promise<RoomSummary | null> {
  const cleanCode = normalizeRoomCode(rawCode);
  if (cleanCode.length < 4) return null;

  if (cleanCode === DEMO_ROOM_CODE) {
    await ensureDemoRoom();
  }

  const roomPath = `rooms/${cleanCode}`;
  try {
    const roomSnap = await getDoc(doc(db, 'rooms', cleanCode));
    if (!roomSnap.exists()) return null;
    const roomData = roomSnap.data();

    const membersSnap = await getDocs(collection(db, 'rooms', cleanCode, 'members'));
    const members = membersSnap.docs.map((d) => mapMemberDoc(d.data()));
    return {
      code: String(roomData.code ?? cleanCode),
      name: String(roomData.name ?? ''),
      memberCount: members.length,
      maxMembers: MAX_ROOM_MEMBERS,
      onlineCount: members.filter((m) => m.online).length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, roomPath);
  }
}

export async function createRoom(params: {
  roomName: string;
  displayName: string;
  color?: AvatarColor;
}): Promise<{ roomCode: string; member: Member }> {
  const roomCheck = validateRoomName(params.roomName);
  if (!roomCheck.valid) {
    throw new RoomBusinessError(roomCheck.error ?? 'Geçerli bir oda adı girin.');
  }
  const nameCheck = validateDisplayName(params.displayName);
  if (!nameCheck.valid) {
    throw new RoomBusinessError(nameCheck.error ?? 'Geçerli bir isim girin.');
  }

  let code = generateRoomCode();
  for (let i = 0; i < 6; i += 1) {
    const check = await getDoc(doc(db, 'rooms', code));
    if (!check.exists()) break;
    code = generateRoomCode();
  }

  const memberId = `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const color: AvatarColor = params.color ?? 'indigo';
  const welcomeId = `msg_${Date.now().toString(36)}_welcome`;
  const roomPath = `rooms/${code}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'rooms', code), {
      code,
      name: roomCheck.value,
      maxMembers: MAX_ROOM_MEMBERS,
      memberCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'rooms', code, 'seats', '1'), {
      seat: 1,
      memberId,
      claimedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'rooms', code, 'members', memberId), {
      id: memberId,
      name: nameCheck.value,
      color,
      seat: 1,
      online: true,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    buildDefaultChannels(batch, code);

    batch.set(doc(db, 'rooms', code, 'messages', welcomeId), {
      id: welcomeId,
      channelId: 'genel',
      senderId: memberId,
      senderName: nameCheck.value,
      senderColor: color,
      content: `${roomCheck.value} odası kuruldu. Oda kodunu (${code}) en fazla 5 arkadaşınızla paylaşabilirsiniz.`.slice(
        0,
        2000,
      ),
      replyToId: '',
      edited: false,
      deleted: false,
      pinned: false,
      reactions: {},
      hasPoll: false,
      pollQuestion: '',
      pollOptions: [],
      hasAudio: false,
      audioData: '',
      audioDuration: 0,
      hasAttachment: false,
      attachmentFileId: '',
      attachmentName: '',
      attachmentMime: '',
      attachmentCategory: '',
      attachmentSize: 0,
      attachmentChunkCount: 0,
      attachmentInlineData: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      roomCode: code,
      member: {
        id: memberId,
        name: nameCheck.value,
        color,
        seat: 1,
        joinedAt: new Date().toISOString(),
        online: true,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, roomPath);
  }
}

export async function joinOrReconnectRoom(params: {
  roomCode: string;
  memberId?: string;
  displayName: string;
  color?: AvatarColor;
}): Promise<{ roomCode: string; member: Member }> {
  const cleanCode = normalizeRoomCode(params.roomCode);
  if (cleanCode.length < 4) {
    throw new RoomBusinessError('Lütfen geçerli bir oda kodu girin.');
  }

  const nameCheck = validateDisplayName(params.displayName);
  if (!nameCheck.valid) {
    throw new RoomBusinessError(nameCheck.error ?? 'Geçerli bir isim girin.');
  }

  if (cleanCode === DEMO_ROOM_CODE) {
    await ensureDemoRoom();
  }

  const roomPath = `rooms/${cleanCode}`;

  try {
    const existingMembersSnap = await getDocs(collection(db, 'rooms', cleanCode, 'members'));
    const preMembers = existingMembersSnap.docs.map((d) => mapMemberDoc(d.data()));
    const matchedByName = preMembers.find(
      (m) => m.name.toLocaleLowerCase('tr-TR') === nameCheck.value.toLocaleLowerCase('tr-TR'),
    );

    const joinedMember = await runTransaction(db, async (tx) => {
      const roomRef = doc(db, 'rooms', cleanCode);
      const roomSnap = await tx.get(roomRef);
      if (!roomSnap.exists()) {
        throw new RoomBusinessError('Oda bulunamadı. Oda kodunu kontrol edin.');
      }

      const seatRefs = Array.from({ length: MAX_ROOM_MEMBERS }, (_, i) =>
        doc(db, 'rooms', cleanCode, 'seats', String(i + 1)),
      );
      const seatSnaps = await Promise.all(seatRefs.map((ref) => tx.get(ref)));

      // 1. Reconnect by explicit memberId
      if (params.memberId) {
        const memberRef = doc(db, 'rooms', cleanCode, 'members', params.memberId);
        const memberSnap = await tx.get(memberRef);
        if (memberSnap.exists()) {
          const current = mapMemberDoc(memberSnap.data());
          const nextColor = params.color ?? current.color;
          tx.update(memberRef, {
            name: nameCheck.value,
            color: nextColor,
            online: true,
            updatedAt: serverTimestamp(),
          });
          return {
            ...current,
            name: nameCheck.value,
            color: nextColor,
            online: true,
          };
        }
      }

      // 2. Reclaim seat by matching display name if offline or stale
      if (matchedByName) {
        const matchedRef = doc(db, 'rooms', cleanCode, 'members', matchedByName.id);
        const matchedSnap = await tx.get(matchedRef);
        if (matchedSnap.exists()) {
          const current = mapMemberDoc(matchedSnap.data());
          if (current.online) {
            throw new RoomBusinessError(
              `"${nameCheck.value}" şu anda odada aktif. Farklı bir isim seçin.`,
            );
          }
          const nextColor = params.color ?? current.color;
          tx.update(matchedRef, {
            color: nextColor,
            online: true,
            updatedAt: serverTimestamp(),
          });
          return {
            ...current,
            color: nextColor,
            online: true,
          };
        }
      }

      // 3. Allocate free seat 1..6
      const occupiedCount = seatSnaps.filter((s) => s.exists()).length;
      const freeIndex = seatSnaps.findIndex((s) => !s.exists());
      if (freeIndex === -1 || occupiedCount >= MAX_ROOM_MEMBERS) {
        throw new RoomBusinessError(
          `Bu oda ${MAX_ROOM_MEMBERS} kişi kapasitesine ulaştı (${MAX_ROOM_MEMBERS}/${MAX_ROOM_MEMBERS} dolu).`,
        );
      }

      const seatNumber = freeIndex + 1;
      const newMemberId =
        params.memberId ||
        `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const chosenColor = pickMemberColor(params.color, preMembers);

      tx.set(seatRefs[freeIndex], {
        seat: seatNumber,
        memberId: newMemberId,
        claimedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'rooms', cleanCode, 'members', newMemberId), {
        id: newMemberId,
        name: nameCheck.value,
        color: chosenColor,
        seat: seatNumber,
        online: true,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(roomRef, {
        memberCount: Math.min(MAX_ROOM_MEMBERS, occupiedCount + 1),
        updatedAt: serverTimestamp(),
      });

      return {
        id: newMemberId,
        name: nameCheck.value,
        color: chosenColor,
        seat: seatNumber,
        joinedAt: new Date().toISOString(),
        online: true,
      };
    });

    return { roomCode: cleanCode, member: joinedMember };
  } catch (error) {
    if (error instanceof RoomBusinessError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, roomPath);
  }
}

export async function leaveRoom(roomCode: string, memberId: string): Promise<void> {
  const cleanCode = normalizeRoomCode(roomCode);
  if (!cleanCode || !memberId) return;
  const roomPath = `rooms/${cleanCode}/members/${memberId}`;

  try {
    await runTransaction(db, async (tx) => {
      const roomRef = doc(db, 'rooms', cleanCode);
      const memberRef = doc(db, 'rooms', cleanCode, 'members', memberId);
      const [roomSnap, memberSnap] = await Promise.all([tx.get(roomRef), tx.get(memberRef)]);
      if (!roomSnap.exists() || !memberSnap.exists()) return;

      const seat = Number(memberSnap.data().seat ?? 0);
      const currentCount = Number(roomSnap.data().memberCount ?? 1);

      tx.delete(memberRef);
      if (seat >= 1 && seat <= MAX_ROOM_MEMBERS) {
        tx.delete(doc(db, 'rooms', cleanCode, 'seats', String(seat)));
      }
      tx.update(roomRef, {
        memberCount: Math.max(0, currentCount - 1),
        updatedAt: serverTimestamp(),
      });
    });

    await deleteDoc(doc(db, 'rooms', cleanCode, 'typing', memberId)).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, roomPath);
  }
}

export async function setMemberOnlineStatus(
  roomCode: string,
  memberId: string,
  online: boolean,
): Promise<void> {
  const cleanCode = normalizeRoomCode(roomCode);
  if (!cleanCode || !memberId) return;
  try {
    const memberRef = doc(db, 'rooms', cleanCode, 'members', memberId);
    await updateDoc(memberRef, {
      online,
      updatedAt: serverTimestamp(),
    });
    if (!online) {
      await setDoc(doc(db, 'rooms', cleanCode, 'typing', memberId), {
        memberId,
        channelId: '',
        isTyping: false,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  } catch {
    // Member may have been removed or offline during unload; ignore non-fatal presence update
  }
}

export async function sendFirestoreMessage(params: {
  roomCode: string;
  id: string;
  channelId: string;
  senderId: string;
  senderName: string;
  senderColor: AvatarColor;
  content: string;
  replyToId?: string;
  poll?: { question: string; options: string[] };
  audio?: AudioData;
  attachment?: PreparedAttachmentPayload;
  onUploadProgress?: (pct: number) => void;
}): Promise<void> {
  const cleanCode = normalizeRoomCode(params.roomCode);
  const path = `rooms/${cleanCode}/messages/${params.id}`;

  const cleanContent = params.content.trim().slice(0, 2000);
  const hasPoll = Boolean(
    params.poll && params.poll.question.trim().length >= 2 && params.poll.options.length >= 2,
  );
  const cleanQuestion = hasPoll ? params.poll!.question.trim().slice(0, 140) : '';
  const cleanOptions: PollOption[] = hasPoll
    ? params.poll!.options
        .map((opt) => opt.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 6)
        .map((label, idx) => ({
          id: `opt_${idx + 1}`,
          label,
          voterIds: [],
        }))
    : [];

  const normalizedAudioUrl = params.audio ? normalizeAudioDataUrl(params.audio.dataUrl) : '';
  if (params.audio && !normalizedAudioUrl) {
    throw new RoomBusinessError('Ses dosyası biçimi desteklenmiyor.');
  }
  if (normalizedAudioUrl.length > 500000) {
    throw new RoomBusinessError('Ses kaydı boyutu sınırı aşıyor. Lütfen daha kısa bir kayıt gönderin.');
  }
  const hasAudio = Boolean(normalizedAudioUrl);
  const audioDuration = hasAudio
    ? Math.max(1, Math.min(120, Math.round(params.audio?.durationSec ?? 1)))
    : 0;

  const att = params.attachment;
  const hasAttachment = Boolean(att);
  let attachmentFileId = '';
  let attachmentName = '';
  let attachmentMime = '';
  let attachmentCategory = '';
  let attachmentSize = 0;
  let attachmentChunkCount = 0;
  let attachmentInlineData = '';

  if (att) {
    attachmentName = sanitizeAttachmentName(att.name);
    attachmentMime = normalizeMimeType(att.mimeType);
    attachmentCategory = att.category;
    attachmentSize = Math.max(1, Math.min(MAX_ATTACHMENT_BYTES, Math.round(att.sizeBytes)));

    if (att.chunks && att.chunks.length > 0) {
      if (!att.fileId || att.fileId.length < 4 || att.chunks.length > 64) {
        throw new RoomBusinessError('Dosya parçaları geçersiz.');
      }
      attachmentFileId = att.fileId;
      attachmentChunkCount = att.chunks.length;
    } else if (att.inlineDataUrl) {
      const normalizedInline = normalizeInlineDataUrl(att.inlineDataUrl, attachmentMime);
      if (!normalizedInline || normalizedInline.length > 500000) {
        throw new RoomBusinessError('Dosya boyutu veya biçimi desteklenmiyor.');
      }
      attachmentInlineData = normalizedInline;
    } else {
      throw new RoomBusinessError('Ek dosya içeriği bulunamadı.');
    }
  }

  if (!cleanContent && !hasPoll && !hasAudio && !hasAttachment) return;

  const messagePayload = {
    id: params.id,
    channelId: params.channelId,
    senderId: params.senderId,
    senderName: params.senderName.slice(0, 24),
    senderColor: params.senderColor,
    content: cleanContent || cleanQuestion,
    replyToId: params.replyToId ?? '',
    edited: false,
    deleted: false,
    pinned: false,
    reactions: {},
    hasPoll,
    pollQuestion: cleanQuestion,
    pollOptions: cleanOptions,
    hasAudio,
    audioData: normalizedAudioUrl,
    audioDuration,
    hasAttachment,
    attachmentFileId,
    attachmentName,
    attachmentMime,
    attachmentCategory,
    attachmentSize,
    attachmentChunkCount,
    attachmentInlineData,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    if (att?.chunks && att.chunks.length > 0) {
      const chunks = att.chunks;
      const BATCH_CHUNK_SIZE = 8;
      let uploaded = 0;

      for (let start = 0; start < chunks.length; start += BATCH_CHUNK_SIZE) {
        const batch = writeBatch(db);
        if (start === 0) {
          batch.set(doc(db, 'rooms', cleanCode, 'files', attachmentFileId), {
            id: attachmentFileId,
            senderId: params.senderId,
            fileName: attachmentName,
            mimeType: attachmentMime,
            category: attachmentCategory,
            byteSize: attachmentSize,
            totalChunks: chunks.length,
            createdAt: serverTimestamp(),
          });
        }

        const slice = chunks.slice(start, start + BATCH_CHUNK_SIZE);
        for (let offset = 0; offset < slice.length; offset += 1) {
          const chunkIdx = start + offset;
          batch.set(
            doc(db, 'rooms', cleanCode, 'files', attachmentFileId, 'chunks', String(chunkIdx)),
            {
              index: chunkIdx,
              data: slice[offset],
              createdAt: serverTimestamp(),
            },
          );
        }

        const isLastBatch = start + BATCH_CHUNK_SIZE >= chunks.length;
        if (isLastBatch) {
          batch.set(doc(db, 'rooms', cleanCode, 'messages', params.id), messagePayload);
        }

        await batch.commit();
        uploaded += slice.length;
        params.onUploadProgress?.(Math.min(100, Math.round((uploaded / chunks.length) * 100)));
      }
      return;
    }

    await setDoc(doc(db, 'rooms', cleanCode, 'messages', params.id), messagePayload);
    params.onUploadProgress?.(100);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function downloadFirestoreAttachment(params: {
  roomCode: string;
  fileId: string;
  chunkCount: number;
  mimeType: string;
  onProgress?: (pct: number) => void;
}): Promise<string> {
  const cached = getCachedAttachmentUrl(params.fileId);
  if (cached) {
    params.onProgress?.(100);
    return cached;
  }

  const cleanCode = normalizeRoomCode(params.roomCode);
  const total = Math.max(1, params.chunkCount);
  const orderedChunks: string[] = new Array<string>(total);
  let completed = 0;

  const WAVE_SIZE = 4;
  for (let start = 0; start < total; start += WAVE_SIZE) {
    const indices = Array.from(
      { length: Math.min(WAVE_SIZE, total - start) },
      (_, offset) => start + offset,
    );

    await Promise.all(
      indices.map(async (idx) => {
        const path = `rooms/${cleanCode}/files/${params.fileId}/chunks/${idx}`;
        try {
          const snap = await getDoc(
            doc(db, 'rooms', cleanCode, 'files', params.fileId, 'chunks', String(idx)),
          );
          if (!snap.exists()) {
            throw new RoomBusinessError('Dosya parçası bulunamadı veya silinmiş.');
          }
          orderedChunks[idx] = String(snap.data().data ?? '');
          completed += 1;
          params.onProgress?.(Math.min(100, Math.round((completed / total) * 100)));
        } catch (error) {
          if (error instanceof RoomBusinessError) throw error;
          handleFirestoreError(error, OperationType.GET, path);
        }
      }),
    );
  }

  const blobUrl = chunksToBlobUrl(orderedChunks, params.mimeType);
  setCachedAttachmentUrl(params.fileId, blobUrl);
  return blobUrl;
}

export async function editFirestoreMessage(
  roomCode: string,
  messageId: string,
  content: string,
): Promise<void> {
  const cleanCode = normalizeRoomCode(roomCode);
  const cleanContent = content.trim().slice(0, 2000);
  if (!cleanContent) return;
  const path = `rooms/${cleanCode}/messages/${messageId}`;

  try {
    await updateDoc(doc(db, 'rooms', cleanCode, 'messages', messageId), {
      content: cleanContent,
      edited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFirestoreMessage(
  roomCode: string,
  messageId: string,
): Promise<void> {
  const cleanCode = normalizeRoomCode(roomCode);
  const path = `rooms/${cleanCode}/messages/${messageId}`;
  try {
    const msgRef = doc(db, 'rooms', cleanCode, 'messages', messageId);
    const snap = await getDoc(msgRef);
    const prevData = snap.exists() ? snap.data() : null;
    const prevFileId =
      prevData && typeof prevData.attachmentFileId === 'string' ? prevData.attachmentFileId : '';
    const prevChunkCount =
      prevData && typeof prevData.attachmentChunkCount === 'number'
        ? prevData.attachmentChunkCount
        : 0;

    await updateDoc(msgRef, {
      deleted: true,
      pinned: false,
      content: '',
      hasAudio: false,
      audioData: '',
      audioDuration: 0,
      hasAttachment: false,
      attachmentFileId: '',
      attachmentName: '',
      attachmentMime: '',
      attachmentCategory: '',
      attachmentSize: 0,
      attachmentChunkCount: 0,
      attachmentInlineData: '',
      updatedAt: serverTimestamp(),
    });

    if (prevFileId && prevChunkCount > 0) {
      try {
        const BATCH_LIMIT = 40;
        for (let start = 0; start < prevChunkCount; start += BATCH_LIMIT) {
          const batch = writeBatch(db);
          const end = Math.min(prevChunkCount, start + BATCH_LIMIT);
          for (let i = start; i < end; i += 1) {
            batch.delete(
              doc(db, 'rooms', cleanCode, 'files', prevFileId, 'chunks', String(i)),
            );
          }
          if (end >= prevChunkCount) {
            batch.delete(doc(db, 'rooms', cleanCode, 'files', prevFileId));
          }
          await batch.commit();
        }
      } catch {
        // Best-effort cleanup of orphaned chunks
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function pinFirestoreMessage(
  roomCode: string,
  messageId: string,
): Promise<void> {
  const cleanCode = normalizeRoomCode(roomCode);
  const path = `rooms/${cleanCode}/messages/${messageId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'rooms', cleanCode, 'messages', messageId);
      const snap = await tx.get(ref);
      if (!snap.exists() || snap.data().deleted) return;
      tx.update(ref, {
        pinned: !Boolean(snap.data().pinned),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reactFirestoreMessage(
  roomCode: string,
  messageId: string,
  emoji: string,
  memberId: string,
): Promise<void> {
  if (!REACTION_EMOJIS.includes(emoji as (typeof REACTION_EMOJIS)[number])) return;
  const cleanCode = normalizeRoomCode(roomCode);
  const path = `rooms/${cleanCode}/messages/${messageId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'rooms', cleanCode, 'messages', messageId);
      const snap = await tx.get(ref);
      if (!snap.exists() || snap.data().deleted) return;
      const currentReactions = (snap.data().reactions ?? {}) as Record<string, string[]>;
      const nextReactions = toggleReaction(currentReactions, emoji, memberId);
      tx.update(ref, {
        reactions: nextReactions,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function voteFirestorePoll(
  roomCode: string,
  messageId: string,
  optionId: string,
  memberId: string,
): Promise<void> {
  const cleanCode = normalizeRoomCode(roomCode);
  const path = `rooms/${cleanCode}/messages/${messageId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'rooms', cleanCode, 'messages', messageId);
      const snap = await tx.get(ref);
      if (!snap.exists() || snap.data().deleted || !snap.data().hasPoll) return;
      const currentPoll = {
        question: String(snap.data().pollQuestion ?? ''),
        options: (snap.data().pollOptions ?? []) as PollOption[],
      };
      const nextPoll = castPollVote(currentPoll, optionId, memberId);
      tx.update(ref, {
        pollOptions: nextPoll.options,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setFirestoreTyping(
  roomCode: string,
  memberId: string,
  channelId: string,
  isTyping: boolean,
): Promise<void> {
  const cleanCode = normalizeRoomCode(roomCode);
  try {
    await setDoc(doc(db, 'rooms', cleanCode, 'typing', memberId), {
      memberId,
      channelId: isTyping ? channelId.slice(0, 64) : '',
      isTyping,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Typing is ephemeral; ignore transient failures
  }
}

export async function createFirestoreChannel(
  roomCode: string,
  rawName: string,
  rawTopic?: string,
): Promise<string | null> {
  const cleanCode = normalizeRoomCode(roomCode);
  const slug = sanitizeChannelSlug(rawName);
  if (!slug) return null;

  const topic = (rawTopic ?? '').trim().slice(0, 120);
  let channelId = slug;
  const candidateRef = doc(db, 'rooms', cleanCode, 'channels', channelId);
  const existing = await getDoc(candidateRef);
  if (existing.exists()) {
    channelId = `${slug}_${Math.random().toString(36).slice(2, 5)}`;
  }

  const path = `rooms/${cleanCode}/channels/${channelId}`;
  try {
    await setDoc(doc(db, 'rooms', cleanCode, 'channels', channelId), {
      id: channelId,
      name: rawName.trim().slice(0, 36) || slug,
      topic,
      type: 'channel',
      dmParticipants: [],
      createdAt: serverTimestamp(),
    });
    return channelId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function openFirestoreDm(
  roomCode: string,
  currentMemberId: string,
  targetMemberId: string,
  targetMemberName: string,
): Promise<string> {
  const cleanCode = normalizeRoomCode(roomCode);
  const dmId = getDmChannelId(currentMemberId, targetMemberId);
  const path = `rooms/${cleanCode}/channels/${dmId}`;
  try {
    const ref = doc(db, 'rooms', cleanCode, 'channels', dmId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const sorted = [currentMemberId, targetMemberId].sort();
      await setDoc(ref, {
        id: dmId,
        name: targetMemberName.slice(0, 36),
        topic: '',
        type: 'dm',
        dmParticipants: sorted,
        createdAt: serverTimestamp(),
      });
    }
    return dmId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
