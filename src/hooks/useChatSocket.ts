import { useCallback, useEffect, useRef, useState } from 'react';
import { upsertMessage } from '../shared/chatLogic';
import {
  ClientEvent,
  ClientSession,
  Message,
  Room,
  ServerEvent,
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
  }) => void;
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

export function useChatSocket(
  session: ClientSession | null,
  onInvalidSession: (reason: string) => void,
): UseChatSocketResult {
  const [room, setRoom] = useState<Room | null>(null);
  const [typingByChannel, setTypingByChannel] = useState<Record<string, string[]>>({});
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [socketError, setSocketError] = useState<string | null>(null);
  const [lastOpenedChannelId, setLastOpenedChannelId] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const queueRef = useRef<ClientEvent[]>([]);
  const reconnectTimerRef = useRef<number | null>(null);
  const onInvalidRef = useRef(onInvalidSession);
  onInvalidRef.current = onInvalidSession;

  const sendEvent = useCallback((event: ClientEvent) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(event));
    } else {
      queueRef.current.push(event);
    }
  }, []);

  useEffect(() => {
    if (!session) {
      setRoom(null);
      setTypingByChannel({});
      setConnectionState('disconnected');
      return;
    }

    let cancelled = false;
    let attempt = 0;

    function connect() {
      if (cancelled || !session) return;
      setConnectionState(attempt === 0 ? 'connecting' : 'reconnecting');

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        attempt = 0;
        setConnectionState('connected');
        setSocketError(null);
        ws.send(
          JSON.stringify({
            type: 'auth:join',
            roomCode: session.roomCode,
            memberId: session.memberId,
          } satisfies ClientEvent),
        );

        // Flush any buffered events
        if (queueRef.current.length > 0) {
          const pending = [...queueRef.current];
          queueRef.current = [];
          for (const ev of pending) {
            ws.send(JSON.stringify(ev));
          }
        }
      };

      ws.onmessage = (ev) => {
        let data: ServerEvent;
        try {
          data = JSON.parse(String(ev.data)) as ServerEvent;
        } catch {
          return;
        }

        switch (data.type) {
          case 'room:state':
            setRoom(data.room);
            setTypingByChannel(data.typingByChannel);
            break;

          case 'presence:update':
            setRoom((prev) => (prev ? { ...prev, members: data.members } : prev));
            break;

          case 'typing:update':
            setTypingByChannel((prev) => ({
              ...prev,
              [data.channelId]: data.memberIds,
            }));
            break;

          case 'message:upsert':
            setRoom((prev) =>
              prev
                ? { ...prev, messages: upsertMessage(prev.messages, data.message) }
                : prev,
            );
            break;

          case 'channel:upsert':
            setRoom((prev) => {
              if (!prev) return prev;
              const exists = prev.channels.some((c) => c.id === data.channel.id);
              const channels = exists
                ? prev.channels.map((c) => (c.id === data.channel.id ? data.channel : c))
                : [...prev.channels, data.channel];
              return { ...prev, channels };
            });
            setLastOpenedChannelId(data.channel.id);
            break;

          case 'member:left':
            if (data.memberId === session.memberId) {
              onInvalidRef.current('Odadan ayrıldınız.');
              return;
            }
            setRoom((prev) => (prev ? { ...prev, members: data.members } : prev));
            break;

          case 'error':
            if (data.message.includes('Oturum geçersiz') || data.message.includes('Oda bulunamadı')) {
              onInvalidRef.current(data.message);
            } else {
              setSocketError(data.message);
            }
            break;
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setConnectionState('reconnecting');
        attempt += 1;
        const delay = Math.min(1000 * Math.pow(1.5, attempt), 6000);
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current !== null) {
        clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [session]);

  const sendMessage = useCallback(
    (payload: {
      channelId: string;
      content: string;
      replyToId?: string;
      poll?: { question: string; options: string[] };
    }) => {
      if (!session) return;
      const id = `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

      // Optimistic local append for instant feel; server broadcast reconciles idempotently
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
                id: `pending_${idx}`,
                label,
                voterIds: [],
              })),
            }
          : undefined,
      };

      setRoom((prev) =>
        prev ? { ...prev, messages: upsertMessage(prev.messages, optimisticMsg) } : prev,
      );

      sendEvent({
        type: 'message:send',
        id,
        channelId: payload.channelId,
        content: payload.content,
        replyToId: payload.replyToId,
        poll: payload.poll,
      });
    },
    [session, sendEvent],
  );

  const editMessage = useCallback(
    (messageId: string, content: string) => {
      sendEvent({ type: 'message:edit', messageId, content });
    },
    [sendEvent],
  );

  const deleteMessage = useCallback(
    (messageId: string) => {
      sendEvent({ type: 'message:delete', messageId });
    },
    [sendEvent],
  );

  const reactMessage = useCallback(
    (messageId: string, emoji: string) => {
      sendEvent({ type: 'message:react', messageId, emoji });
    },
    [sendEvent],
  );

  const pinMessage = useCallback(
    (messageId: string) => {
      sendEvent({ type: 'message:pin', messageId });
    },
    [sendEvent],
  );

  const votePoll = useCallback(
    (messageId: string, optionId: string) => {
      sendEvent({ type: 'poll:vote', messageId, optionId });
    },
    [sendEvent],
  );

  const setTyping = useCallback(
    (channelId: string, isTyping: boolean) => {
      sendEvent({ type: 'typing:set', channelId, isTyping });
    },
    [sendEvent],
  );

  const createChannel = useCallback(
    (name: string, topic?: string) => {
      sendEvent({ type: 'channel:create', name, topic });
    },
    [sendEvent],
  );

  const openDm = useCallback(
    (targetMemberId: string) => {
      sendEvent({ type: 'dm:open', targetMemberId });
    },
    [sendEvent],
  );

  const clearSocketError = useCallback(() => setSocketError(null), []);

  return {
    room,
    typingByChannel,
    connectionState,
    socketError,
    clearSocketError,
    sendMessage,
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
