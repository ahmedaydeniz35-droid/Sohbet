import React, { useRef, useState } from 'react';
import {
  Check,
  Download,
  Mic,
  Pause,
  Pencil,
  Pin,
  Play,
  Reply,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { formatDurationSec, getInitials } from '../shared/chatLogic';
import { MAX_ROOM_MEMBERS, Message, REACTION_EMOJIS } from '../shared/types';
import { AVATAR_STYLE, formatTime } from '../utils/avatar';

interface MessageItemProps {
  message: Message;
  replyTarget?: Message;
  currentMemberId: string;
  onReply: (message: Message) => void;
  onEdit: (messageId: string, content: string) => void;
  onDelete: (messageId: string) => void;
  onReact: (messageId: string, emoji: string) => void;
  onPin: (messageId: string) => void;
  onVotePoll: (messageId: string, optionId: string) => void;
}

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  replyTarget,
  currentMemberId,
  onReply,
  onEdit,
  onDelete,
  onReact,
  onPin,
  onVotePoll,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioCurrentSec, setAudioCurrentSec] = useState(0);
  const [audioTotalSec, setAudioTotalSec] = useState(message.audio?.durationSec ?? 0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const isOwn = message.senderId === currentMemberId;
  const avatar = AVATAR_STYLE[message.senderColor] ?? AVATAR_STYLE.indigo;

  const totalPollVotes = message.poll
    ? message.poll.options.reduce((sum, opt) => sum + opt.voterIds.length, 0)
    : 0;

  function getAudioExtension(dataUrl: string): string {
    const match = /^data:audio\/([a-z0-9.+-]+);base64,/i.exec(dataUrl);
    const subtype = match?.[1]?.toLowerCase() ?? 'webm';
    if (subtype === 'mpeg') return 'mp3';
    if (subtype === 'x-m4a') return 'm4a';
    return subtype;
  }

  async function togglePlayAudio() {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
      return;
    }
    try {
      await el.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  }

  function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onEdit(message.id, trimmed);
    setEditing(false);
  }

  return (
    <article
      data-testid={`message-${message.id}`}
      className={`group relative px-4 py-2.5 rounded-xl transition-colors ${
        message.pinned
          ? 'bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/50'
          : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`w-8 h-8 rounded-lg ${avatar.bg} ${avatar.text} flex items-center justify-center text-xs font-semibold shrink-0 mt-0.5`}
          aria-hidden="true"
        >
          {getInitials(message.senderName)}
        </div>

        <div className="flex-1 min-w-0">
          {/* Header line */}
          <div className="flex items-baseline justify-between gap-3">
            <div className="flex items-baseline gap-2 min-w-0 flex-wrap">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {message.senderName}
              </span>
              <time
                dateTime={message.createdAt}
                className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500"
              >
                {formatTime(message.createdAt)}
              </time>
              {message.editedAt && !message.deleted && (
                <span className="text-xs text-slate-400 dark:text-slate-500">
                  · düzenlendi
                </span>
              )}
              {message.pinned && (
                <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                  · Sabitlendi
                </span>
              )}
            </div>

            {/* Action toolbar */}
            {!message.deleted && !editing && (
              <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity shrink-0">
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker((v) => !v)}
                  aria-label={`Tepki ekle (${message.senderName})`}
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Smile className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onReply(message)}
                  aria-label={`Yanıtla (${message.senderName})`}
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Reply className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onPin(message.id)}
                  aria-label={message.pinned ? 'Sabitlemeyi kaldır' : 'Mesajı sabitle'}
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    message.pinned
                      ? 'text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/40'
                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                {isOwn && !message.poll && !message.audio && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(message.content);
                      setEditing(true);
                    }}
                    aria-label="Mesajı düzenle"
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
                {isOwn && (
                  <button
                    type="button"
                    onClick={() => onDelete(message.id)}
                    aria-label="Mesajı sil"
                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Reply quote snippet (hairline border, no thick left accent bar) */}
          {replyTarget && !message.deleted && (
            <div className="mt-1.5 mb-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-100/70 dark:bg-slate-800/60 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2 min-w-0">
              <Reply className="w-3 h-3 shrink-0 text-slate-400" />
              <span className="font-semibold shrink-0">{replyTarget.senderName}:</span>
              <span className="truncate">
                {replyTarget.deleted
                  ? 'Bu mesaj silindi.'
                  : replyTarget.content ||
                    (replyTarget.audio
                      ? `Sesli mesaj (${formatDurationSec(replyTarget.audio.durationSec)})`
                      : '')}
              </span>
            </div>
          )}

          {/* Body or Edit Form */}
          {editing ? (
            <form onSubmit={handleSaveEdit} className="mt-2 flex items-center gap-2">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-label="Mesaj düzenleme alanı"
                autoFocus
                className="flex-1 px-3 py-1.5 rounded-lg border border-indigo-400 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              <button
                type="submit"
                aria-label="Düzenlemeyi kaydet"
                className="p-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
              >
                <Check className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Düzenlemeyi iptal et"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </form>
          ) : (
            (message.deleted || message.content) && (
              <p
                className={`mt-1 text-[15px] leading-relaxed whitespace-pre-wrap break-words ${
                  message.deleted
                    ? 'italic text-slate-400 dark:text-slate-500 text-sm'
                    : 'text-slate-800 dark:text-slate-200'
                }`}
              >
                {message.content}
              </p>
            )
          )}

          {/* Voice Message Player */}
          {message.audio && !message.deleted && (
            <div
              data-testid={`voice-player-${message.id}`}
              className="mt-2 max-w-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 px-3 py-2.5 flex items-center gap-3"
            >
              <audio
                ref={audioRef}
                src={message.audio.dataUrl}
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const dur = e.currentTarget.duration;
                  if (Number.isFinite(dur) && dur > 0) {
                    setAudioTotalSec(Math.round(dur));
                  }
                }}
                onTimeUpdate={(e) => {
                  setAudioCurrentSec(e.currentTarget.currentTime);
                }}
                onEnded={() => {
                  setIsPlaying(false);
                  setAudioCurrentSec(0);
                }}
                onPause={() => setIsPlaying(false)}
              />

              <button
                type="button"
                onClick={() => void togglePlayAudio()}
                aria-label={isPlaying ? 'Sesli mesajı duraklat' : 'Sesli mesajı oynat'}
                className="w-9 h-9 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 ml-0.5" />
                )}
              </button>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-200">
                    <Mic className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                    Sesli mesaj
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {isPlaying || audioCurrentSec > 0
                      ? `${formatDurationSec(audioCurrentSec)} / ${formatDurationSec(audioTotalSec || message.audio.durationSec)}`
                      : formatDurationSec(audioTotalSec || message.audio.durationSec)}
                  </span>
                </div>

                <div
                  role="progressbar"
                  aria-label="Ses oynatma ilerlemesi"
                  aria-valuemin={0}
                  aria-valuemax={Math.max(1, audioTotalSec || message.audio.durationSec)}
                  aria-valuenow={Math.round(audioCurrentSec)}
                  onClick={(e) => {
                    const el = audioRef.current;
                    const dur =
                      el && Number.isFinite(el.duration) && el.duration > 0
                        ? el.duration
                        : audioTotalSec || message.audio?.durationSec || 0;
                    if (!el || dur <= 0) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    el.currentTime = ratio * dur;
                    setAudioCurrentSec(el.currentTime);
                  }}
                  className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden cursor-pointer"
                >
                  <div
                    className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400 transition-[width] duration-150"
                    style={{
                      width: `${
                        (audioTotalSec || message.audio.durationSec) > 0
                          ? Math.min(
                              100,
                              Math.round(
                                (audioCurrentSec /
                                  Math.max(1, audioTotalSec || message.audio.durationSec)) *
                                  100,
                              ),
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              <a
                href={message.audio.dataUrl}
                download={`altili-ses-${message.id}.${getAudioExtension(message.audio.dataUrl)}`}
                aria-label="Ses dosyasını indir"
                title="Ses dosyasını indir"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          {/* Interactive Poll Card */}
          {message.poll && !message.deleted && (
            <div className="mt-3 max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
              <div className="flex items-baseline justify-between gap-3 mb-2.5">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {message.poll.question}
                </h4>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                  {totalPollVotes}/{MAX_ROOM_MEMBERS} oy
                </span>
              </div>

              <div className="space-y-2">
                {message.poll.options.map((opt) => {
                  const voted = opt.voterIds.includes(currentMemberId);
                  const pct =
                    totalPollVotes > 0
                      ? Math.round((opt.voterIds.length / totalPollVotes) * 100)
                      : 0;

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onVotePoll(message.id, opt.id)}
                      aria-pressed={voted}
                      className={`relative w-full overflow-hidden rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                        voted
                          ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/50'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <div
                        className={`absolute inset-y-0 left-0 transition-all duration-200 ${
                          voted
                            ? 'bg-indigo-200/50 dark:bg-indigo-800/40'
                            : 'bg-slate-100 dark:bg-slate-800/80'
                        }`}
                        style={{ width: `${pct}%` }}
                        aria-hidden="true"
                      />
                      <div className="relative flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-medium ${
                            voted
                              ? 'text-indigo-900 dark:text-indigo-200'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                          {opt.voterIds.length} ({pct}%)
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Emoji Picker Inline Row */}
          {showEmojiPicker && !message.deleted && (
            <div className="mt-2 inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onReact(message.id, emoji);
                    setShowEmojiPicker(false);
                  }}
                  aria-label={`${emoji} tepkisi ver`}
                  className="px-2 py-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 text-sm transition-colors cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {/* Existing Reactions */}
          {Object.keys(message.reactions).length > 0 && !message.deleted && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {Object.entries(message.reactions).map(([emoji, userIds]) => {
                const reactedByMe = userIds.includes(currentMemberId);
                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onReact(message.id, emoji)}
                    aria-pressed={reactedByMe}
                    aria-label={`${emoji} tepkisi (${userIds.length})`}
                    className={`px-2 py-0.5 rounded-md border text-xs font-mono tabular-nums flex items-center gap-1 transition-colors cursor-pointer ${
                      reactedByMe
                        ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-medium'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                    }`}
                  >
                    <span>{emoji}</span>
                    <span>{userIds.length}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
