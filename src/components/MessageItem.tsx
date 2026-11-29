import React, { useRef, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Eye,
  File as FileIcon,
  FileAudio,
  FileText,
  Film,
  Image as ImageIcon,
  Mic,
  Package,
  Pause,
  Pencil,
  Pin,
  Play,
  Reply,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatDurationSec,
  formatFileSize,
  getAttachmentCategoryLabel,
  getInitials,
} from '../shared/chatLogic';
import { MAX_ROOM_MEMBERS, Message, REACTION_EMOJIS } from '../shared/types';
import { AVATAR_STYLE, formatTime } from '../utils/avatar';
import { getCachedAttachmentUrl, triggerFileDownload } from '../utils/fileHelpers';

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
  onLoadAttachmentUrl: (params: {
    fileId: string;
    chunkCount: number;
    mimeType: string;
    onProgress?: (pct: number) => void;
  }) => Promise<string>;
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
  onLoadAttachmentUrl,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioCurrentSec, setAudioCurrentSec] = useState(0);
  const [audioTotalSec, setAudioTotalSec] = useState(message.audio?.durationSec ?? 0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [resolvedAttachmentUrl, setResolvedAttachmentUrl] = useState<string | null>(() => {
    if (!message.attachment) return null;
    if (message.attachment.inlineDataUrl) return message.attachment.inlineDataUrl;
    if (message.attachment.fileId) {
      return getCachedAttachmentUrl(message.attachment.fileId);
    }
    return null;
  });
  const [loadingPct, setLoadingPct] = useState<number | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [attAudioPlaying, setAttAudioPlaying] = useState(false);
  const [attAudioSec, setAttAudioSec] = useState(0);
  const [attAudioTotalSec, setAttAudioTotalSec] = useState(0);
  const attAudioRef = useRef<HTMLAudioElement | null>(null);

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

  async function ensureAttachmentUrl(): Promise<string | null> {
    const att = message.attachment;
    if (!att) return null;
    if (resolvedAttachmentUrl) return resolvedAttachmentUrl;
    if (att.inlineDataUrl) {
      setResolvedAttachmentUrl(att.inlineDataUrl);
      return att.inlineDataUrl;
    }
    if (!att.fileId || att.chunkCount <= 0) {
      setAttachmentError('Dosya içeriği bulunamadı.');
      return null;
    }

    setAttachmentError(null);
    setLoadingPct(0);
    try {
      const url = await onLoadAttachmentUrl({
        fileId: att.fileId,
        chunkCount: att.chunkCount,
        mimeType: att.mimeType,
        onProgress: (pct) => setLoadingPct(pct),
      });
      setResolvedAttachmentUrl(url);
      return url;
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Dosya yüklenemedi.');
      return null;
    } finally {
      setLoadingPct(null);
    }
  }

  async function handleDownloadAttachment() {
    const att = message.attachment;
    if (!att) return;
    const url = await ensureAttachmentUrl();
    if (url) {
      triggerFileDownload(url, att.name);
    }
  }

  async function handleToggleAttachmentAudio() {
    const url = await ensureAttachmentUrl();
    if (!url) return;
    const el = attAudioRef.current;
    if (!el) return;
    if (el.src !== url) {
      el.src = url;
    }
    if (attAudioPlaying) {
      el.pause();
      setAttAudioPlaying(false);
      return;
    }
    try {
      await el.play();
      setAttAudioPlaying(true);
    } catch {
      setAttAudioPlaying(false);
    }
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
                      : replyTarget.attachment
                        ? `${getAttachmentCategoryLabel(replyTarget.attachment.category)}: ${replyTarget.attachment.name}`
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

          {/* Multi-Type File & Media Attachment Card */}
          {message.attachment && !message.deleted && (
            <div
              data-testid={`attachment-card-${message.id}`}
              className="mt-2 max-w-md"
            >
              {message.attachment.category === 'image' && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 overflow-hidden">
                  {resolvedAttachmentUrl ? (
                    <button
                      type="button"
                      onClick={() => setLightboxOpen(true)}
                      aria-label={`${message.attachment.name} fotoğrafını büyüt`}
                      className="flex items-center justify-center w-full bg-slate-100/80 dark:bg-slate-900/80 cursor-zoom-in p-1"
                    >
                      <img
                        src={resolvedAttachmentUrl}
                        alt={message.attachment.name}
                        className="max-w-full max-h-72 w-auto h-auto rounded-lg object-contain"
                      />
                    </button>
                  ) : (
                    <div className="p-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ImageIcon className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                          {message.attachment.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void ensureAttachmentUrl()}
                        disabled={loadingPct !== null}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium shrink-0 cursor-pointer"
                      >
                        {loadingPct !== null ? `%${loadingPct}` : 'Fotoğrafı Aç'}
                      </button>
                    </div>
                  )}
                  <div className="px-3 py-2 border-t border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 truncate text-slate-600 dark:text-slate-300">
                      <span className="font-medium">{message.attachment.name}</span>{' '}
                      <span className="font-mono tabular-nums text-slate-400">
                        · {formatFileSize(message.attachment.sizeBytes)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDownloadAttachment()}
                      aria-label={`${message.attachment.name} dosyasını indir`}
                      className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>İndir</span>
                    </button>
                  </div>
                </div>
              )}

              {message.attachment.category === 'video' && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 overflow-hidden">
                  {resolvedAttachmentUrl ? (
                    <video
                      controls
                      playsInline
                      preload="metadata"
                      src={resolvedAttachmentUrl}
                      className="w-full max-h-72 bg-black"
                    />
                  ) : (
                    <div className="p-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200/70 dark:border-sky-800 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
                          <Film className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {message.attachment.name}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            Video · {formatFileSize(message.attachment.sizeBytes)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void ensureAttachmentUrl()}
                        disabled={loadingPct !== null}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{loadingPct !== null ? `%${loadingPct}` : 'Oynat'}</span>
                      </button>
                    </div>
                  )}

                  {loadingPct !== null && (
                    <div className="px-3 pb-2">
                      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 dark:bg-indigo-400 transition-[width] duration-150"
                          style={{ width: `${loadingPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="px-3 py-2 border-t border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-3 text-xs">
                    <span className="truncate text-slate-600 dark:text-slate-300 font-medium">
                      {message.attachment.name}{' '}
                      <span className="font-mono tabular-nums text-slate-400 font-normal">
                        · {formatFileSize(message.attachment.sizeBytes)}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDownloadAttachment()}
                      aria-label={`${message.attachment.name} videosunu indir`}
                      className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>İndir</span>
                    </button>
                  </div>
                </div>
              )}

              {message.attachment.category === 'audio' && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 px-3 py-2.5">
                  <audio
                    ref={attAudioRef}
                    src={resolvedAttachmentUrl ?? undefined}
                    preload="metadata"
                    onLoadedMetadata={(e) => {
                      const dur = e.currentTarget.duration;
                      if (Number.isFinite(dur) && dur > 0) {
                        setAttAudioTotalSec(Math.round(dur));
                      }
                    }}
                    onTimeUpdate={(e) => setAttAudioSec(e.currentTarget.currentTime)}
                    onEnded={() => {
                      setAttAudioPlaying(false);
                      setAttAudioSec(0);
                    }}
                    onPause={() => setAttAudioPlaying(false)}
                  />
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleToggleAttachmentAudio()}
                      disabled={loadingPct !== null}
                      aria-label={attAudioPlaying ? 'Ses dosyasını duraklat' : 'Ses dosyasını oynat'}
                      className="w-9 h-9 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      {loadingPct !== null ? (
                        <span className="text-[10px] font-mono tabular-nums">%{loadingPct}</span>
                      ) : attAudioPlaying ? (
                        <Pause className="w-4 h-4" />
                      ) : (
                        <Play className="w-4 h-4 ml-0.5" />
                      )}
                    </button>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          <FileAudio className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="truncate">{message.attachment.name}</span>
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                          {attAudioTotalSec > 0
                            ? `${formatDurationSec(attAudioSec)} / ${formatDurationSec(attAudioTotalSec)}`
                            : formatFileSize(message.attachment.sizeBytes)}
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label="Ses dosyası ilerlemesi"
                        aria-valuemin={0}
                        aria-valuemax={Math.max(1, attAudioTotalSec)}
                        aria-valuenow={Math.round(attAudioSec)}
                        onClick={(e) => {
                          const el = attAudioRef.current;
                          if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                          el.currentTime = ratio * el.duration;
                          setAttAudioSec(el.currentTime);
                        }}
                        className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden cursor-pointer"
                      >
                        <div
                          className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400 transition-[width] duration-150"
                          style={{
                            width: `${
                              attAudioTotalSec > 0
                                ? Math.min(100, Math.round((attAudioSec / attAudioTotalSec) * 100))
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleDownloadAttachment()}
                      aria-label={`${message.attachment.name} ses dosyasını indir`}
                      title="Ses dosyasını indir"
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {(message.attachment.category === 'pdf' ||
                message.attachment.category === 'apk' ||
                message.attachment.category === 'file') && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 p-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
                          message.attachment.category === 'pdf'
                            ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200/80 dark:border-rose-800 text-rose-600 dark:text-rose-400'
                            : message.attachment.category === 'apk'
                              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-800 text-amber-600 dark:text-amber-400'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {message.attachment.category === 'pdf' ? (
                          <FileText className="w-5 h-5" />
                        ) : message.attachment.category === 'apk' ? (
                          <Package className="w-5 h-5" />
                        ) : (
                          <FileIcon className="w-5 h-5" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {message.attachment.name}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                          {getAttachmentCategoryLabel(message.attachment.category)} ·{' '}
                          {formatFileSize(message.attachment.sizeBytes)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 shrink-0">
                      {message.attachment.category === 'pdf' && (
                        <button
                          type="button"
                          onClick={async () => {
                            const url = await ensureAttachmentUrl();
                            if (url) setPdfPreviewOpen(true);
                          }}
                          disabled={loadingPct !== null}
                          aria-label={`${message.attachment.name} PDF dosyasını önizle`}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Önizle</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleDownloadAttachment()}
                        disabled={loadingPct !== null}
                        aria-label={`${message.attachment.name} dosyasını indir`}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>
                          {loadingPct !== null
                            ? `%${loadingPct}`
                            : message.attachment.category === 'apk'
                              ? 'APK İndir'
                              : 'İndir'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {loadingPct !== null && (
                    <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 dark:bg-indigo-400 transition-[width] duration-150"
                        style={{ width: `${loadingPct}%` }}
                      />
                    </div>
                  )}
                </div>
              )}

              {attachmentError && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{attachmentError}</p>
              )}
            </div>
          )}

          {/* Photo Lightbox Modal */}
          {lightboxOpen && message.attachment?.category === 'image' && resolvedAttachmentUrl && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={message.attachment.name}
              onClick={() => setLightboxOpen(false)}
              className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex flex-col items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="max-w-4xl w-full flex items-center justify-between gap-4 mb-3 text-white"
              >
                <span className="text-sm font-medium truncate">{message.attachment.name}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleDownloadAttachment()}
                    className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>İndir</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(false)}
                    aria-label="Fotoğraf önizlemeyi kapat"
                    className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <img
                src={resolvedAttachmentUrl}
                alt={message.attachment.name}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[82vh] max-w-full rounded-xl object-contain"
              />
            </div>
          )}

          {/* PDF Preview Modal */}
          {pdfPreviewOpen && message.attachment?.category === 'pdf' && resolvedAttachmentUrl && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`${message.attachment.name} PDF önizleme`}
              onClick={() => setPdfPreviewOpen(false)}
              className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-4xl h-[85vh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {message.attachment.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={resolvedAttachmentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Yeni Sekmede Aç</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDownloadAttachment()}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>İndir</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfPreviewOpen(false)}
                      aria-label="PDF önizlemeyi kapat"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <iframe
                  src={resolvedAttachmentUrl}
                  title={message.attachment.name}
                  className="flex-1 w-full bg-slate-100 dark:bg-slate-950"
                />
              </div>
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
