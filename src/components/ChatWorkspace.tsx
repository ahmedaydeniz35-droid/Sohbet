import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Hash,
  Menu,
  MessageSquare,
  Mic,
  Pin,
  Search,
  Send,
  X,
} from 'lucide-react';
import { filterMessages, formatDurationSec, normalizeAudioDataUrl } from '../shared/chatLogic';
import {
  AudioData,
  Channel,
  ClientSession,
  MAX_ROOM_MEMBERS,
  Message,
  Room,
} from '../shared/types';
import { ConnectionState } from '../hooks/useChatSocket';
import { formatDayLabel } from '../utils/avatar';
import { CreateChannelModal } from './CreateChannelModal';
import { MessageItem } from './MessageItem';
import { PollModal } from './PollModal';
import { Sidebar } from './Sidebar';

interface ChatWorkspaceProps {
  room: Room;
  session: ClientSession;
  typingByChannel: Record<string, string[]>;
  connectionState: ConnectionState;
  socketError: string | null;
  lastOpenedChannelId: string | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onClearSocketError: () => void;
  onSendMessage: (payload: {
    channelId: string;
    content: string;
    replyToId?: string;
    poll?: { question: string; options: string[] };
    audio?: AudioData;
  }) => void;
  onEditMessage: (messageId: string, content: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onReactMessage: (messageId: string, emoji: string) => void;
  onPinMessage: (messageId: string) => void;
  onVotePoll: (messageId: string, optionId: string) => void;
  onSetTyping: (channelId: string, isTyping: boolean) => void;
  onCreateChannel: (name: string, topic?: string) => void;
  onOpenDm: (targetMemberId: string) => void;
  onLeaveRoom: () => void;
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  room,
  session,
  typingByChannel,
  connectionState,
  socketError,
  lastOpenedChannelId,
  darkMode,
  onToggleDarkMode,
  onClearSocketError,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onReactMessage,
  onPinMessage,
  onVotePoll,
  onSetTyping,
  onCreateChannel,
  onOpenDm,
  onLeaveRoom,
}) => {
  const [activeChannelId, setActiveChannelId] = useState<string>('genel');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [showPinned, setShowPinned] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [composerText, setComposerText] = useState('');
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [channelModalOpen, setChannelModalOpen] = useState(false);
  const [unreadByChannel, setUnreadByChannel] = useState<Record<string, number>>({});
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const prevMessageCountRef = useRef<number>(room.messages.length);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  const holdingRef = useRef(false);
  const cancelledRef = useRef(false);
  const recordingActiveRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordStartMsRef = useRef<number>(0);
  const recordTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const activeChannelIdRef = useRef(activeChannelId);
  activeChannelIdRef.current = activeChannelId;
  const replyingToRef = useRef(replyingTo);
  replyingToRef.current = replyingTo;
  const onSendMessageRef = useRef(onSendMessage);
  onSendMessageRef.current = onSendMessage;

  // Switch to newly created channel or opened DM automatically
  useEffect(() => {
    if (lastOpenedChannelId && room.channels.some((c) => c.id === lastOpenedChannelId)) {
      setActiveChannelId(lastOpenedChannelId);
    }
  }, [lastOpenedChannelId, room.channels]);

  // Ensure active channel still exists
  useEffect(() => {
    if (!room.channels.some((c) => c.id === activeChannelId)) {
      setActiveChannelId(room.channels[0]?.id ?? 'genel');
    }
  }, [room.channels, activeChannelId]);

  // Clear unread count when switching channel
  useEffect(() => {
    setUnreadByChannel((prev) => {
      if (!prev[activeChannelId]) return prev;
      const next = { ...prev };
      delete next[activeChannelId];
      return next;
    });
    setReplyingTo(null);
  }, [activeChannelId]);

  // Track unread counts for background channels
  useEffect(() => {
    if (room.messages.length > prevMessageCountRef.current) {
      const added = room.messages.slice(prevMessageCountRef.current);
      setUnreadByChannel((prev) => {
        const next = { ...prev };
        for (const msg of added) {
          if (msg.channelId !== activeChannelId && msg.senderId !== session.memberId) {
            next[msg.channelId] = (next[msg.channelId] ?? 0) + 1;
          }
        }
        return next;
      });
    }
    prevMessageCountRef.current = room.messages.length;
  }, [room.messages, activeChannelId, session.memberId]);

  const activeChannel: Channel | undefined = useMemo(
    () => room.channels.find((c) => c.id === activeChannelId),
    [room.channels, activeChannelId],
  );

  const visibleMessages = useMemo(
    () => filterMessages(room.messages, activeChannelId, searchQuery),
    [room.messages, activeChannelId, searchQuery],
  );

  const pinnedMessages = useMemo(
    () =>
      room.messages.filter(
        (m) => m.channelId === activeChannelId && m.pinned && !m.deleted,
      ),
    [room.messages, activeChannelId],
  );

  const messageMap = useMemo(() => {
    const map = new Map<string, Message>();
    for (const m of room.messages) {
      map.set(m.id, m);
    }
    return map;
  }, [room.messages]);

  // Scroll to bottom when new messages arrive in active channel
  useEffect(() => {
    if (!searchQuery) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [visibleMessages.length, activeChannelId, searchQuery]);

  const typingNames = useMemo(() => {
    const ids = typingByChannel[activeChannelId] ?? [];
    return ids
      .filter((id) => id !== session.memberId)
      .map((id) => room.members.find((m) => m.id === id)?.name)
      .filter((name): name is string => Boolean(name));
  }, [typingByChannel, activeChannelId, session.memberId, room.members]);

  function getActiveChannelHeading(): string {
    if (!activeChannel) return 'genel';
    if (activeChannel.type === 'dm') {
      const otherId = activeChannel.dmParticipants?.find((id) => id !== session.memberId);
      const other = room.members.find((m) => m.id === otherId);
      return other ? other.name : activeChannel.name;
    }
    return activeChannel.name;
  }

  function handleComposerChange(val: string) {
    setComposerText(val);
    onSetTyping(activeChannelId, val.trim().length > 0);
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    if (val.trim().length > 0) {
      typingTimeoutRef.current = window.setTimeout(() => {
        onSetTyping(activeChannelId, false);
      }, 2500);
    }
  }

  function submitCurrentMessage() {
    const trimmed = composerText.trim();
    if (!trimmed) return;
    onSendMessage({
      channelId: activeChannelId,
      content: trimmed,
      replyToId: replyingTo?.id,
    });
    setComposerText('');
    setReplyingTo(null);
    onSetTyping(activeChannelId, false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitCurrentMessage();
    }
  }

  function handleCreatePoll(question: string, options: string[]) {
    onSendMessage({
      channelId: activeChannelId,
      content: question,
      poll: { question, options },
    });
  }

  function showVoiceNotice(message: string) {
    setVoiceNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setVoiceNotice(null);
      noticeTimerRef.current = null;
    }, 4500);
  }

  function stopMediaResources() {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    recordingActiveRef.current = false;
    setIsRecording(false);
    setRecordingSec(0);
  }

  function finishVoiceRecording(cancel: boolean) {
    holdingRef.current = false;
    if (cancel) {
      cancelledRef.current = true;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        stopMediaResources();
      }
    } else if (recordingActiveRef.current) {
      stopMediaResources();
    }
  }

  async function startVoiceRecording() {
    if (holdingRef.current || recordingActiveRef.current) return;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      showVoiceNotice('Tarayıcınız ses kaydını desteklemiyor.');
      return;
    }

    holdingRef.current = true;
    cancelledRef.current = false;
    setVoiceNotice(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      if (!holdingRef.current) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        showVoiceNotice('Sesli mesaj göndermek için basılı tutun.');
        return;
      }

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const supportedMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? preferredTypes.find((type) => MediaRecorder.isTypeSupported(type))
          : undefined;

      let recorder: MediaRecorder;
      try {
        recorder = supportedMime
          ? new MediaRecorder(stream, { mimeType: supportedMime, audioBitsPerSecond: 24000 })
          : new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
      } catch {
        recorder = supportedMime
          ? new MediaRecorder(stream, { mimeType: supportedMime })
          : new MediaRecorder(stream);
      }

      audioChunksRef.current = [];
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      recordStartMsRef.current = Date.now();
      recordingActiveRef.current = true;
      setRecordingSec(0);
      setIsRecording(true);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const elapsedMs = Date.now() - recordStartMsRef.current;
        const chunks = [...audioChunksRef.current];
        const wasCancelled = cancelledRef.current;
        const mimeType = recorder.mimeType || supportedMime || 'audio/webm';
        stopMediaResources();

        if (wasCancelled) return;
        if (elapsedMs < 400) {
          showVoiceNotice('Çok kısa kayıt — göndermek için biraz daha basılı tutun.');
          return;
        }

        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size === 0) {
          showVoiceNotice('Ses kaydı alınamadı, lütfen tekrar deneyin.');
          return;
        }

        const reader = new FileReader();
        reader.onload = () => {
          const rawUrl = typeof reader.result === 'string' ? reader.result : '';
          const normalized = normalizeAudioDataUrl(rawUrl);
          if (!normalized) {
            showVoiceNotice('Ses dosyası biçimi desteklenmiyor.');
            return;
          }
          if (normalized.length > 500000) {
            showVoiceNotice('Ses kaydı boyut sınırını aşıyor. Daha kısa bir kayıt gönderin.');
            return;
          }
          const durationSec = Math.max(1, Math.min(120, Math.round(elapsedMs / 1000)));
          onSendMessageRef.current({
            channelId: activeChannelIdRef.current,
            content: '',
            replyToId: replyingToRef.current?.id,
            audio: {
              dataUrl: normalized,
              durationSec,
            },
          });
          setReplyingTo(null);
        };
        reader.onerror = () => {
          showVoiceNotice('Ses dosyası işlenemedi.');
        };
        reader.readAsDataURL(blob);
      };

      recorder.start(250);

      recordTimerRef.current = window.setInterval(() => {
        const sec = Math.floor((Date.now() - recordStartMsRef.current) / 1000);
        setRecordingSec(sec);
        if (sec >= 90) {
          finishVoiceRecording(false);
        }
      }, 250);
    } catch {
      holdingRef.current = false;
      stopMediaResources();
      showVoiceNotice('Mikrofon izni verilmedi veya mikrofon bulunamadı.');
    }
  }

  useEffect(() => {
    const handlePointerRelease = () => {
      if (holdingRef.current) {
        finishVoiceRecording(false);
      }
    };
    window.addEventListener('pointerup', handlePointerRelease);
    window.addEventListener('pointercancel', handlePointerRelease);
    return () => {
      window.removeEventListener('pointerup', handlePointerRelease);
      window.removeEventListener('pointercancel', handlePointerRelease);
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
      cancelledRef.current = true;
      finishVoiceRecording(true);
      stopMediaResources();
    };
  }, []);

  return (
    <div className="h-screen w-full flex bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      <Sidebar
        room={room}
        currentMemberId={session.memberId}
        activeChannelId={activeChannelId}
        unreadByChannel={unreadByChannel}
        typingByChannel={typingByChannel}
        darkMode={darkMode}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onSelectChannel={(id) => {
          setActiveChannelId(id);
          setShowPinned(false);
        }}
        onOpenCreateChannel={() => setChannelModalOpen(true)}
        onOpenDm={onOpenDm}
        onToggleDarkMode={onToggleDarkMode}
        onLeaveRoom={onLeaveRoom}
      />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 h-full">
        {/* Top Channel Header */}
        <header className="h-14 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Kanalları ve üyeleri aç"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 min-w-0">
              {activeChannel?.type === 'dm' ? (
                <MessageSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              ) : (
                <Hash className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <h1 className="font-display text-base font-bold text-slate-900 dark:text-slate-50 truncate">
                {getActiveChannelHeading()}
              </h1>
              {activeChannel?.topic && (
                <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 truncate">
                  · {activeChannel.topic}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {connectionState !== 'connected' && (
              <span className="text-xs font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
                {connectionState === 'reconnecting' ? 'Yeniden bağlanıyor...' : 'Bağlanıyor...'}
              </span>
            )}

            {/* Mobile Search Toggle */}
            <button
              type="button"
              onClick={() => setMobileSearchOpen((v) => !v)}
              aria-label="Mesaj aramasını aç veya kapat"
              aria-pressed={mobileSearchOpen}
              className="sm:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Desktop Search Input */}
            <div className="relative hidden sm:block w-48 md:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Mesajlarda ara..."
                aria-label="Mesajlarda ara"
                className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowPinned((v) => !v)}
              aria-pressed={showPinned}
              aria-label={`Sabitlenen mesajları göster (${pinnedMessages.length})`}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                showPinned
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Pin className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sabitlenenler</span>
              <span className="font-mono tabular-nums">({pinnedMessages.length})</span>
            </button>
          </div>
        </header>

        {/* Mobile Search Bar */}
        {mobileSearchOpen && (
          <div className="sm:hidden px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Mesajlarda ara..."
                aria-label="Mobil mesaj arama"
                autoFocus
                className="w-full pl-8 pr-8 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Socket Error Banner */}
        {socketError && (
          <div
            role="alert"
            className="px-6 py-2.5 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-900 flex items-center justify-between gap-4 text-xs text-rose-700 dark:text-rose-300"
          >
            <span>{socketError}</span>
            <button
              type="button"
              onClick={onClearSocketError}
              aria-label="Hata mesajını kapat"
              className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-900 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Collapsible Pinned Messages Bar */}
        {showPinned && (
          <section
            aria-label="Sabitlenen mesajlar"
            className="px-4 sm:px-6 py-3 bg-amber-50/50 dark:bg-amber-950/20 border-b border-amber-200/80 dark:border-amber-900/50 max-h-56 overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Sabitlenen Mesajlar ({pinnedMessages.length})
              </span>
              <button
                type="button"
                onClick={() => setShowPinned(false)}
                aria-label="Sabitlenen mesajları gizle"
                className="text-xs text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
              >
                Gizle
              </button>
            </div>
            {pinnedMessages.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bu kanalda henüz sabitlenmiş mesaj yok. Mesajların üzerindeki iğne simgesine tıklayarak önemli notları sabitleyebilirsiniz.
              </p>
            ) : (
              <ul className="space-y-2">
                {pinnedMessages.map((pm) => (
                  <li
                    key={pm.id}
                    className="text-xs bg-white dark:bg-slate-900 border border-amber-200/70 dark:border-amber-900/60 rounded-lg px-3 py-2 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {pm.senderName}:{' '}
                      </span>
                      <span className="text-slate-700 dark:text-slate-300 break-words">
                        {pm.content || (pm.audio ? `Sesli mesaj (${formatDurationSec(pm.audio.durationSec)})` : '')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPinMessage(pm.id)}
                      className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0 cursor-pointer"
                    >
                      Kaldır
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* Message Stream */}
        <div
          data-testid="message-stream"
          className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-1"
        >
          {visibleMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-sm mx-auto px-4">
              <div className="w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-center text-slate-400 mb-3">
                {searchQuery ? <Search className="w-5 h-5" /> : <Hash className="w-5 h-5" />}
              </div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
                {searchQuery ? 'Eşleşen mesaj bulunamadı' : 'Henüz mesaj yok'}
              </h2>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {searchQuery
                  ? `"${searchQuery}" araması için bu kanalda sonuç yok.`
                  : `${room.members.length}/${MAX_ROOM_MEMBERS} kişilik odanızdaki ilk mesajı veya anketi aşağıdan paylaşabilirsiniz.`}
              </p>
            </div>
          ) : (
            visibleMessages.map((msg, idx) => {
              const prev = idx > 0 ? visibleMessages[idx - 1] : null;
              const currentDay = formatDayLabel(msg.createdAt);
              const prevDay = prev ? formatDayLabel(prev.createdAt) : null;
              const showDayDivider = currentDay !== prevDay;

              return (
                <React.Fragment key={msg.id}>
                  {showDayDivider && (
                    <div className="py-3 flex items-center gap-4" role="separator">
                      <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
                      <span className="text-xs font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap">
                        {currentDay}
                      </span>
                      <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
                    </div>
                  )}
                  <MessageItem
                    message={msg}
                    replyTarget={msg.replyToId ? messageMap.get(msg.replyToId) : undefined}
                    currentMemberId={session.memberId}
                    onReply={(m) => setReplyingTo(m)}
                    onEdit={onEditMessage}
                    onDelete={onDeleteMessage}
                    onReact={onReactMessage}
                    onPin={onPinMessage}
                    onVotePoll={onVotePoll}
                  />
                </React.Fragment>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Typing indicator + Composer */}
        <footer className="px-4 sm:px-6 pb-4 pt-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shrink-0">
          <div className="h-5 mb-1 flex items-center text-xs text-slate-500 dark:text-slate-400">
            {typingNames.length > 0 && (
              <span>
                {typingNames.length === 1
                  ? `${typingNames[0]} yazıyor...`
                  : `${typingNames.join(', ')} yazıyor...`}
              </span>
            )}
          </div>

          {replyingTo && (
            <div className="mb-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0 text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                  {replyingTo.senderName}
                </span>{' '}
                mesajına yanıt veriliyor:{' '}
                <span className="text-slate-500 dark:text-slate-400 truncate">
                  {replyingTo.content ||
                    (replyingTo.audio
                      ? `Sesli mesaj (${formatDurationSec(replyingTo.audio.durationSec)})`
                      : '')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                aria-label="Yanıtlamayı iptal et"
                className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {voiceNotice && (
            <div
              role="status"
              className="mb-2 px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300"
            >
              <span>{voiceNotice}</span>
              <button
                type="button"
                onClick={() => setVoiceNotice(null)}
                aria-label="Sesli mesaj uyarısını kapat"
                className="p-0.5 rounded hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {isRecording && (
            <div
              data-testid="voice-recording-bar"
              className="mb-2 px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                <span className="font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-300">
                  {formatDurationSec(recordingSec)}
                </span>
                <span className="text-rose-700 dark:text-rose-300 truncate">
                  Ses kaydediliyor — göndermek için bırakın
                </span>
              </div>
              <button
                type="button"
                onClick={() => finishVoiceRecording(true)}
                className="px-2 py-1 rounded-md text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer shrink-0"
              >
                İptal
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCurrentMessage();
            }}
            className="flex items-end gap-1.5 sm:gap-2"
          >
            <button
              type="button"
              onClick={() => setPollModalOpen(true)}
              aria-label="Anket oluştur"
              title="Anket oluştur"
              className="h-10 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
            >
              <BarChart3 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <span className="hidden sm:inline">Anket</span>
            </button>

            <div className="flex-1 min-w-0">
              <label htmlFor="message-composer" className="sr-only">
                Mesaj yazın
              </label>
              <textarea
                id="message-composer"
                rows={1}
                value={composerText}
                onChange={(e) => handleComposerChange(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={`#${getActiveChannelHeading()} kanalına mesaj yazın...`}
                maxLength={2000}
                className="block w-full h-10 min-h-[40px] max-h-32 px-3.5 py-2.5 leading-5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <button
              type="button"
              data-testid="voice-record-btn"
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                e.preventDefault();
                void startVoiceRecording();
              }}
              onKeyDown={(e) => {
                if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) {
                  e.preventDefault();
                  void startVoiceRecording();
                }
              }}
              onKeyUp={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  if (holdingRef.current) {
                    finishVoiceRecording(false);
                  }
                }
              }}
              onContextMenu={(e) => e.preventDefault()}
              aria-label="Sesli mesaj göndermek için basılı tutun"
              title="Basılı tutarak sesli mesaj gönder"
              className={`h-10 px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0 select-none touch-none cursor-pointer ${
                isRecording
                  ? 'border-rose-500 bg-rose-600 text-white'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Mic
                className={`w-4 h-4 ${
                  isRecording ? 'text-white' : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <span className="hidden sm:inline">{isRecording ? 'Bırak' : 'Ses'}</span>
            </button>

            <button
              type="submit"
              disabled={!composerText.trim()}
              aria-label="Mesaj gönder"
              className="h-10 px-3 sm:px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Gönder</span>
            </button>
          </form>
        </footer>
      </main>

      <PollModal
        open={pollModalOpen}
        onClose={() => setPollModalOpen(false)}
        onCreatePoll={handleCreatePoll}
      />

      <CreateChannelModal
        open={channelModalOpen}
        onClose={() => setChannelModalOpen(false)}
        onCreate={onCreateChannel}
      />
    </div>
  );
};
