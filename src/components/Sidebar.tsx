import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Hash,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  Sun,
  UserPlus,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { getInitials } from '../shared/chatLogic';
import {
  Channel,
  MAX_ROOM_MEMBERS,
  Member,
  Room,
} from '../shared/types';
import { AVATAR_STYLE } from '../utils/avatar';

interface SidebarProps {
  room: Room;
  currentMemberId: string;
  activeChannelId: string;
  unreadByChannel: Record<string, number>;
  typingByChannel: Record<string, string[]>;
  darkMode: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectChannel: (channelId: string) => void;
  onOpenCreateChannel: () => void;
  onOpenDm: (targetMemberId: string) => void;
  onToggleDarkMode: () => void;
  onLeaveRoom: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  room,
  currentMemberId,
  activeChannelId,
  unreadByChannel,
  typingByChannel,
  darkMode,
  mobileOpen,
  onCloseMobile,
  onSelectChannel,
  onOpenCreateChannel,
  onOpenDm,
  onToggleDarkMode,
  onLeaveRoom,
}) => {
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showIosInstallGuide, setShowIosInstallGuide] = useState(false);
  const { isInstallable, isIOS, install } = usePWAInstall();

  const publicChannels = room.channels.filter((c) => c.type === 'channel');
  const dmChannels = room.channels.filter((c) => c.type === 'dm');

  const typingEverywhere = new Set<string>();
  Object.values(typingByChannel).forEach((ids) => {
    ids.forEach((id) => typingEverywhere.add(id));
  });

  function copyInviteLink() {
    const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    const isNative = Boolean(cap?.isNativePlatform?.() || window.location.protocol === 'capacitor:');
    const textToCopy = isNative ? room.code : `${window.location.origin}/?room=${room.code}`;
    navigator.clipboard?.writeText(textToCopy).catch(() => {});
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 2000);
  }

  function getDmDisplayName(channel: Channel): string {
    const otherId = channel.dmParticipants?.find((id) => id !== currentMemberId);
    const other = room.members.find((m) => m.id === otherId);
    return other ? other.name : channel.name;
  }

  function getDmOtherMember(channel: Channel): Member | undefined {
    const otherId = channel.dmParticipants?.find((id) => id !== currentMemberId);
    return room.members.find((m) => m.id === otherId);
  }

  const seats = Array.from({ length: MAX_ROOM_MEMBERS }, (_, idx) => {
    const seatNumber = idx + 1;
    return {
      seatNumber,
      member: room.members.find((m) => m.seat === seatNumber) ?? null,
    };
  });

  const sidebarContent = (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 w-[272px] select-none">
      {/* Room Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-50 truncate">
              {room.name}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
              {room.code}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {room.members.length}/{MAX_ROOM_MEMBERS} kişi
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={copyInviteLink}
            aria-label="Davet bağlantısını kopyala"
            title="Davet bağlantısını kopyala"
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {copiedInvite ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Kopyalandı</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Davet</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Kenar çubuğunu kapat"
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Navigation & 6-Seat Roster */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {/* Channels */}
        <section aria-labelledby="channels-heading">
          <div className="px-2 mb-1.5 flex items-center justify-between">
            <h3
              id="channels-heading"
              className="text-xs font-semibold text-slate-500 dark:text-slate-400"
            >
              Kanallar
            </h3>
            <button
              type="button"
              onClick={onOpenCreateChannel}
              aria-label="Yeni kanal oluştur"
              className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <ul className="space-y-0.5">
            {publicChannels.map((ch) => {
              const active = ch.id === activeChannelId;
              const unread = unreadByChannel[ch.id] ?? 0;
              return (
                <li key={ch.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectChannel(ch.id);
                      onCloseMobile();
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      active
                        ? 'bg-indigo-600 text-white font-medium'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Hash className={`w-4 h-4 shrink-0 ${active ? 'text-indigo-200' : 'text-slate-400'}`} />
                      <span className="truncate">{ch.name}</span>
                    </span>
                    {unread > 0 && !active && (
                      <span className="text-xs font-mono font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                        {unread}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Direct Messages */}
        {dmChannels.length > 0 && (
          <section aria-labelledby="dm-heading">
            <div className="px-2 mb-1.5">
              <h3
                id="dm-heading"
                className="text-xs font-semibold text-slate-500 dark:text-slate-400"
              >
                Birebir Sohbetler
              </h3>
            </div>
            <ul className="space-y-0.5">
              {dmChannels.map((ch) => {
                const active = ch.id === activeChannelId;
                const unread = unreadByChannel[ch.id] ?? 0;
                const other = getDmOtherMember(ch);
                const label = getDmDisplayName(ch);
                return (
                  <li key={ch.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectChannel(ch.id);
                        onCloseMobile();
                      }}
                      className={`w-full px-2.5 py-2 rounded-lg text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active
                          ? 'bg-indigo-600 text-white font-medium'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <MessageSquare className={`w-4 h-4 shrink-0 ${active ? 'text-indigo-200' : 'text-slate-400'}`} />
                        <span className="truncate">{label}</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {other && (
                          <span
                            className={`text-[11px] ${
                              active
                                ? 'text-indigo-100'
                                : other.online
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-400'
                            }`}
                          >
                            {other.online ? 'Açık' : 'Kapalı'}
                          </span>
                        )}
                        {unread > 0 && !active && (
                          <span className="text-xs font-mono font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                            {unread}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* 6-Seat Member Roster */}
        <section aria-labelledby="members-heading">
          <div className="px-2 mb-2 flex items-center justify-between">
            <h3
              id="members-heading"
              className="text-xs font-semibold text-slate-500 dark:text-slate-400"
            >
              6 Kişilik Üye Kadrosu
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {room.members.length}/{MAX_ROOM_MEMBERS}
            </span>
          </div>

          <ul className="space-y-1.5">
            {seats.map(({ seatNumber, member }) => {
              if (!member) {
                return (
                  <li key={`seat_${seatNumber}`}>
                    <button
                      type="button"
                      onClick={copyInviteLink}
                      aria-label={`${seatNumber}. boş koltuk için davet linkini kopyala`}
                      className="w-full px-2.5 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-400 dark:hover:border-slate-600 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-between text-xs transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-md bg-slate-200/70 dark:bg-slate-800 flex items-center justify-center font-mono tabular-nums text-[11px]">
                          {seatNumber}
                        </span>
                        <span>Boş Koltuk</span>
                      </span>
                      <UserPlus className="w-3.5 h-3.5" />
                    </button>
                  </li>
                );
              }

              const isSelf = member.id === currentMemberId;
              const isTyping = typingEverywhere.has(member.id);
              const style = AVATAR_STYLE[member.color];

              return (
                <li key={member.id}>
                  <button
                    type="button"
                    disabled={isSelf}
                    onClick={() => {
                      if (!isSelf) {
                        onOpenDm(member.id);
                        onCloseMobile();
                      }
                    }}
                    aria-label={
                      isSelf
                        ? `${member.name} (Siz)`
                        : `${member.name} ile birebir sohbet aç`
                    }
                    className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors ${
                      isSelf
                        ? 'bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 cursor-default'
                        : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-md ${style.bg} ${style.text} flex items-center justify-center text-xs font-semibold shrink-0`}
                      >
                        {getInitials(member.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {member.name}
                          {isSelf && (
                            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                              {' '}
                              (Siz)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {isTyping
                            ? 'yazıyor...'
                            : member.online
                              ? 'Çevrimiçi'
                              : 'Çevrimdışı'}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`text-[11px] font-mono tabular-nums shrink-0 ${
                        member.online
                          ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                          : 'text-slate-400'
                      }`}
                    >
                      #{member.seat}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Footer Actions */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
        {(isInstallable || isIOS) && (
          <button
            type="button"
            onClick={() => {
              if (isInstallable) {
                void install();
              } else {
                setShowIosInstallGuide(true);
              }
            }}
            className="w-full px-2.5 py-2 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/40 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isIOS ? 'Ana Ekrana Ekle' : 'Uygulamayı Yükle'}</span>
          </button>
        )}

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Açık temaya geç' : 'Koyu temaya geç'}
            className="px-2.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkMode ? 'Açık Tema' : 'Koyu Tema'}</span>
          </button>

          <button
            type="button"
            onClick={onLeaveRoom}
            aria-label="Odadan ayrıl"
            className="px-2.5 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Ayrıl</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:block h-full shrink-0">{sidebarContent}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-full">{sidebarContent}</aside>
        </div>
      )}

      {showIosInstallGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ana ekrana ekleme talimatı"
          onClick={() => setShowIosInstallGuide(false)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              iPhone / iPad Ana Ekrana Ekle
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              1. Safari alt çubuğundaki <strong>Paylaş</strong> simgesine dokunun.
              <br />
              2. Açılan menüden <strong>Ana Ekrana Ekle</strong> seçeneğini seçin.
            </p>
            <button
              type="button"
              onClick={() => setShowIosInstallGuide(false)}
              className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium cursor-pointer"
            >
              Tamam
            </button>
          </div>
        </div>
      )}
    </>
  );
};
