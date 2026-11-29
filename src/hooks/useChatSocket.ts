import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  createFirestoreChannel,
  deleteFirestoreMessage,
  downloadFirestoreAttachment,
  editFirestoreMessage,
  mapChannelDoc,
  mapMemberDoc,
  mapMessageDoc,
  openFirestoreDm,
  pinFirestoreMessage,
  reactFirestoreMessage,
  sendFirestoreMessage,
  setFirestoreTyping,
  setMemberOnlineStatus,
  toIsoString,
  voteFirestorePoll,
} from '../services/firestoreChat';
import { getVisibleChannelsForMember, normalizeRoomCode, upsertMessage } from '../shared/chatLogic';
import {
  AudioData,
  Channel,
  ClientSession,
  Member,
  Message,
  PreparedAttachmentPayload,
  Room,
} from '../shared/types';

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

interface UseChatSocketResult {
  room: Room | null;
  typingByChannel: Record<string, string[]>;
  connectionState: ConnectionState;
  socketError: string | null;
  clearSocketError: () => void;
  sendMessage: (payload: {
    channelId: string;
    content: string;
    replyToId?: string;
    poll?: { question: string; options: string[] };
    audio?: AudioData;
    attachment?: PreparedAttachmentPayload;
    onUploadProgress?: (pct: number) => void;
  }) => Promise<void>;
  loadAttachmentUrl: (params: {
    fileId: string;
    chunkCount: number;
    mimeType: string;
    onProgress?: (pct: number) => void;
  }) => Promise<string>;
  editMessage: (messageId: string, content: string) => void;
  deleteMessage: (messageId: string) => void;
  reactMessage: (messageId: string, emoji: string) => void;
  pinMessage: (messageId: string) => void;
  votePoll: (messageId: string, optionId: string) => void;
  setTyping: (channelId: string, isTyping: boolean) => void;
  createChannel: (name: string, topic?: string) => void;
  openDm: (targetMemberId: string) => void;
  lastOpenedChannelId: string | null;
}

const DEFAULT_CHANNEL_ORDER: Record<string, number> = {
  genel: 0,
  planlar: 1,
  duyurular: 2,
};

export function useChatSocket(
  session: ClientSession | null,
  onInvalidSession: (reason: string) => void,
): UseChatSocketResult {
  const [roomMeta, setRoomMeta] = useState<{ code: string; name: string; createdAt: string } | null>(
    null,
  );
  const [members, setMembers] = useState<Member[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [typingByChannel, setTypingByChannel] = useState<Record<string, string[]>>({});
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [socketError, setSocketError] = useState<string | null>(null);
  const [lastOpenedChannelId, setLastOpenedChannelId] = useState<string | null>(null);

  const onInvalidRef = useRef(onInvalidSession);
  onInvalidRef.current = onInvalidSession;
  const seenSelfRef = useRef(false);
  const removedSelfRef = useRef(false);
  const membersRef = useRef<Member[]>([]);
  membersRef.current = members;

  useEffect(() => {
    if (!session) {
      setRoomMeta(null);
      setMembers([]);
      setChannels([]);
      setMessages([]);
      setTypingByChannel({});
      setConnectionState('disconnected');
      seenSelfRef.current = false;
      return;
    }

    const cleanCode = normalizeRoomCode(session.roomCode);
    seenSelfRef.current = false;
    removedSelfRef.current = false;
    setConnectionState('connecting');
    setSocketError(null);

    void setMemberOnlineStatus(cleanCode, session.memberId, true);
    const heartbeatTimer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        void setMemberOnlineStatus(cleanCode, session.memberId, true);
      }
    }, 25_000);

    const handleVisibilityOrUnload = () => {
      if (document.visibilityState === 'hidden') {
        void setMemberOnlineStatus(cleanCode, session.memberId, false);
      } else {
        void setMemberOnlineStatus(cleanCode, session.memberId, true);
      }
    };
    const handleUnload = () => {
      void setMemberOnlineStatus(cleanCode, session.memberId, false);
    };
    document.addEventListener('visibilitychange', handleVisibilityOrUnload);
    window.addEventListener('beforeunload', handleUnload);

    const roomPath = `rooms/${cleanCode}`;
    const unsubRoom = onSnapshot(
      doc(db, 'rooms', cleanCode),
      (snap) => {
        if (!snap.exists()) {
          onInvalidRef.current('Oda bulunamadı.');
          return;
        }
        const data = snap.data();
        setRoomMeta({
          code: String(data.code ?? cleanCode),
          name: String(data.name ?? ''),
          createdAt: toIsoString(data.createdAt),
        });
        setConnectionState('connected');
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, roomPath);
      },
    );

    const membersPath = `rooms/${cleanCode}/members`;
    const unsubMembers = onSnapshot(
      collection(db, 'rooms', cleanCode, 'members'),
      (snap) => {
        const list = snap.docs
          .map((d) => mapMemberDoc(d.data()))
          .sort((a, b) => a.seat - b.seat);
        const hasSelf = list.some((m) => m.id === session.memberId);
        if (hasSelf) {
          seenSelfRef.current = true;
        } else if (seenSelfRef.current) {
          removedSelfRef.current = true;
          onInvalidRef.current('Odadan ayrıldınız.');
          return;
        }
        setMembers(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, membersPath);
      },
    );

    const channelsPath = `rooms/${cleanCode}/channels`;
    const unsubChannels = onSnapshot(
      collection(db, 'rooms', cleanCode, 'channels'),
      (snap) => {
        const list = snap.docs
          .map((d) => mapChannelDoc(d.data()))
          .sort((a, b) => {
            if (a.type !== b.type) return a.type === 'channel' ? -1 : 1;
            const orderA = DEFAULT_CHANNEL_ORDER[a.id] ?? 100;
            const orderB = DEFAULT_CHANNEL_ORDER[b.id] ?? 100;
            if (orderA !== orderB) return orderA - orderB;
            return a.createdAt.localeCompare(b.createdAt);
          });
        setChannels(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, channelsPath);
      },
    );

    const messagesPath = `rooms/${cleanCode}/messages`;
    const unsubMessages = onSnapshot(
      query(collection(db, 'rooms', cleanCode, 'messages'), orderBy('createdAt', 'asc')),
      (snap) => {
        const list = snap.docs.map((d) =>
          mapMessageDoc(d.data({ serverTimestamps: 'estimate' })),
        );
        setMessages((prev) => {
          // Preserve any purely optimistic message not yet confirmed by snapshot
          const serverIds = new Set(list.map((m) => m.id));
          const optimisticOnly = prev.filter(
            (m) => m.id.startsWith('msg_') && !serverIds.has(m.id) && Date.now() - Date.parse(m.createdAt) < 8000,
          );
          let merged = list;
          for (const opt of optimisticOnly) {
            merged = upsertMessage(merged, opt);
          }
          return merged;
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, messagesPath);
      },
    );

    const typingPath = `rooms/${cleanCode}/typing`;
    const unsubTyping = onSnapshot(
      collection(db, 'rooms', cleanCode, 'typing'),
      (snap) => {
        const now = Date.now();
        const next: Record<string, string[]> = {};
        for (const d of snap.docs) {
          const data = d.data({ serverTimestamps: 'estimate' });
          if (!data.isTyping || !data.channelId) continue;
          const updatedMs = Date.parse(toIsoString(data.updatedAt));
          if (!Number.isNaN(updatedMs) && now - updatedMs > 8000) continue;
          const chId = String(data.channelId);
          if (!next[chId]) next[chId] = [];
          next[chId].push(String(data.memberId));
        }
        setTypingByChannel(next);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, typingPath);
      },
    );

    return () => {
      window.clearInterval(heartbeatTimer);
      document.removeEventListener('visibilitychange', handleVisibilityOrUnload);
      window.removeEventListener('beforeunload', handleUnload);
      unsubRoom();
      unsubMembers();
      unsubChannels();
      unsubMessages();
      unsubTyping();
      if (!removedSelfRef.current) {
        void setMemberOnlineStatus(cleanCode, session.memberId, false);
      }
    };
  }, [session]);

  const room: Room | null = useMemo(() => {
    if (!roomMeta || !session) return null;
    return {
      code: roomMeta.code,
      name: roomMeta.name,
      createdAt: roomMeta.createdAt,
      members,
      channels: getVisibleChannelsForMember(channels, session.memberId),
      messages,
    };
  }, [roomMeta, members, channels, messages, session]);

  const sendMessage = useCallback(
    async (payload: {
      channelId: string;
      content: string;
      replyToId?: string;
      poll?: { question: string; options: string[] };
      audio?: AudioData;
      attachment?: PreparedAttachmentPayload;
      onUploadProgress?: (pct: number) => void;
    }): Promise<void> => {
      if (!session) return;
      const id = `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

      const isChunkedAttachment = Boolean(payload.attachment?.chunks?.length);

      if (!isChunkedAttachment) {
        const optimisticMsg: Message = {
          id,
          channelId: payload.channelId,
          senderId: session.memberId,
          senderName: session.memberName,
          senderColor: session.color,
          content: payload.content.trim() || payload.poll?.question || '',
          createdAt: new Date().toISOString(),
          replyToId: payload.replyToId,
          reactions: {},
          poll: payload.poll
            ? {
                question: payload.poll.question,
                options: payload.poll.options.map((label, idx) => ({
                  id: `opt_${idx + 1}`,
                  label,
                  voterIds: [],
                })),
              }
            : undefined,
          audio: payload.audio,
          attachment: payload.attachment
            ? {
                fileId: payload.attachment.fileId || undefined,
                name: payload.attachment.name,
                mimeType: payload.attachment.mimeType,
                category: payload.attachment.category,
                sizeBytes: payload.attachment.sizeBytes,
                chunkCount: payload.attachment.chunkCount,
                inlineDataUrl: payload.attachment.inlineDataUrl,
              }
            : undefined,
        };
        setMessages((prev) => upsertMessage(prev, optimisticMsg));
      }

      try {
        await sendFirestoreMessage({
          roomCode: session.roomCode,
          id,
          channelId: payload.channelId,
          senderId: session.memberId,
          senderName: session.memberName,
          senderColor: session.color,
          content: payload.content,
          replyToId: payload.replyToId,
          poll: payload.poll,
          audio: payload.audio,
          attachment: payload.attachment,
          onUploadProgress: payload.onUploadProgress,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Mesaj gönderilemedi.';
        setSocketError(message);
        throw err;
      }
    },
    [session],
  );

  const loadAttachmentUrl = useCallback(
    async (params: {
      fileId: string;
      chunkCount: number;
      mimeType: string;
      onProgress?: (pct: number) => void;
    }): Promise<string> => {
      if (!session) {
        throw new Error('Oturum bulunamadı.');
      }
      return downloadFirestoreAttachment({
        roomCode: session.roomCode,
        fileId: params.fileId,
        chunkCount: params.chunkCount,
        mimeType: params.mimeType,
        onProgress: params.onProgress,
      });
    },
    [session],
  );

  const editMessage = useCallback(
    (messageId: string, content: string) => {
      if (!session) return;
      void editFirestoreMessage(session.roomCode, messageId, content).catch((err: Error) => {
        setSocketError(err.message || 'Mesaj düzenlenemedi.');
      });
    },
    [session],
  );

  const deleteMessage = useCallback(
    (messageId: string) => {
      if (!session) return;
      void deleteFirestoreMessage(session.roomCode, messageId).catch((err: Error) => {
        setSocketError(err.message || 'Mesaj silinemedi.');
      });
    },
    [session],
  );

  const reactMessage = useCallback(
    (messageId: string, emoji: string) => {
      if (!session) return;
      void reactFirestoreMessage(session.roomCode, messageId, emoji, session.memberId).catch(
        (err: Error) => {
          setSocketError(err.message || 'Tepki eklenemedi.');
        },
      );
    },
    [session],
  );

  const pinMessage = useCallback(
    (messageId: string) => {
      if (!session) return;
      void pinFirestoreMessage(session.roomCode, messageId).catch((err: Error) => {
        setSocketError(err.message || 'Sabitleme güncellenemedi.');
      });
    },
    [session],
  );

  const votePoll = useCallback(
    (messageId: string, optionId: string) => {
      if (!session) return;
      void voteFirestorePoll(session.roomCode, messageId, optionId, session.memberId).catch(
        (err: Error) => {
          setSocketError(err.message || 'Oy kaydedilemedi.');
        },
      );
    },
    [session],
  );

  const setTyping = useCallback(
    (channelId: string, isTyping: boolean) => {
      if (!session) return;
      void setFirestoreTyping(session.roomCode, session.memberId, channelId, isTyping);
    },
    [session],
  );

  const createChannel = useCallback(
    (name: string, topic?: string) => {
      if (!session) return;
      void createFirestoreChannel(session.roomCode, name, topic)
        .then((createdId) => {
          if (createdId) {
            setLastOpenedChannelId(createdId);
          }
        })
        .catch((err: Error) => {
          setSocketError(err.message || 'Kanal oluşturulamadı.');
        });
    },
    [session],
  );

  const openDm = useCallback(
    (targetMemberId: string) => {
      if (!session || targetMemberId === session.memberId) return;
      const target = membersRef.current.find((m) => m.id === targetMemberId);
      const targetName = target?.name ?? 'Üye';
      void openFirestoreDm(session.roomCode, session.memberId, targetMemberId, targetName)
        .then((dmId) => {
          setLastOpenedChannelId(dmId);
        })
        .catch((err: Error) => {
          setSocketError(err.message || 'Birebir sohbet açılamadı.');
        });
    },
    [session],
  );

  const clearSocketError = useCallback(() => setSocketError(null), []);

  return {
    room,
    typingByChannel,
    connectionState,
    socketError,
    clearSocketError,
    sendMessage,
    loadAttachmentUrl,
    editMessage,
    deleteMessage,
    reactMessage,
    pinMessage,
    votePoll,
    setTyping,
    createChannel,
    openDm,
    lastOpenedChannelId,
  };
}
