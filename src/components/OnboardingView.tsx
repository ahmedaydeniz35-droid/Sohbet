import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Moon, Server, Sun, Users } from 'lucide-react';
import { normalizeRoomCode, validateDisplayName, validateRoomName } from '../shared/chatLogic';
import {
  AVATAR_COLORS,
  AvatarColor,
  ClientSession,
  MAX_ROOM_MEMBERS,
  RoomSummary,
} from '../shared/types';
import { AVATAR_STYLE } from '../utils/avatar';
import {
  buildApiUrl,
  getSavedServerUrl,
  isNativeApp,
  saveServerUrl,
} from '../utils/serverConfig';

interface OnboardingViewProps {
  initialRoomCode: string;
  initialError?: string | null;
  savedSession: ClientSession | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onSessionReady: (session: ClientSession) => void;
}

export const OnboardingView: React.FC<OnboardingViewProps> = ({
  initialRoomCode,
  initialError,
  savedSession,
  darkMode,
  onToggleDarkMode,
  onSessionReady,
}) => {
  const [mode, setMode] = useState<'join' | 'create'>('join');
  const [roomCode, setRoomCode] = useState(initialRoomCode || 'HALKA6');
  const [roomName, setRoomName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [color, setColor] = useState<AvatarColor>('indigo');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [roomPreview, setRoomPreview] = useState<RoomSummary | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const nativeMode = isNativeApp();
  const [serverUrl, setServerUrl] = useState(() => getSavedServerUrl());
  const [serverPanelOpen, setServerPanelOpen] = useState(() => nativeMode && !getSavedServerUrl());
  const [serverCheckStatus, setServerCheckStatus] = useState<string | null>(null);

  useEffect(() => {
    if (initialError) setError(initialError);
  }, [initialError]);

  useEffect(() => {
    if (mode !== 'join') {
      setRoomPreview(null);
      return;
    }
    if (nativeMode && !serverUrl) {
      setRoomPreview(null);
      return;
    }
    const clean = normalizeRoomCode(roomCode);
    if (clean.length < 4) {
      setRoomPreview(null);
      return;
    }

    let cancelled = false;
    setPreviewLoading(true);
    fetch(buildApiUrl(`/api/rooms/${clean}`, serverUrl))
      .then(async (res) => {
        if (!res.ok) return null;
        const json = (await res.json()) as { summary: RoomSummary };
        return json.summary;
      })
      .then((summary) => {
        if (!cancelled) setRoomPreview(summary);
      })
      .catch(() => {
        if (!cancelled) setRoomPreview(null);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [roomCode, mode, nativeMode, serverUrl]);

  async function handleSaveServerUrl(e: React.FormEvent) {
    e.preventDefault();
    const saved = saveServerUrl(serverUrl);
    setServerUrl(saved);
    if (!saved) {
      setServerCheckStatus('Varsayılan aynı alan adı kullanılıyor.');
      return;
    }
    setServerCheckStatus('Bağlantı test ediliyor...');
    try {
      const res = await fetch(buildApiUrl('/api/health', saved));
      if (res.ok) {
        setServerCheckStatus('Sunucuya bağlanıldı.');
      } else {
        setServerCheckStatus('Sunucu yanıt verdi ama sağlık kontrolü başarısız.');
      }
    } catch {
      setServerCheckStatus('Sunucuya ulaşılamadı. Adresi kontrol edin.');
    }
  }

  async function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const nameCheck = validateDisplayName(displayName);
    if (!nameCheck.valid) {
      setError(nameCheck.error ?? 'Geçerli bir isim girin.');
      return;
    }

    const cleanCode = normalizeRoomCode(roomCode);
    if (cleanCode.length < 4) {
      setError('Lütfen geçerli bir oda kodu girin.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(buildApiUrl(`/api/rooms/${cleanCode}/join`, serverUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: nameCheck.value,
          color,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Odaya katılınamadı.');
        return;
      }
      onSessionReady({
        roomCode: data.roomCode,
        memberId: data.member.id,
        memberName: data.member.name,
        color: data.member.color,
      });
    } catch {
      setError('Sunucuya bağlanılamadı. Lütfen tekrar deneyin.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const roomCheck = validateRoomName(roomName);
    if (!roomCheck.valid) {
      setError(roomCheck.error ?? 'Geçerli bir oda adı girin.');
      return;
    }
    const nameCheck = validateDisplayName(displayName);
    if (!nameCheck.valid) {
      setError(nameCheck.error ?? 'Geçerli bir isim girin.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(buildApiUrl('/api/rooms', serverUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomName: roomCheck.value,
          displayName: nameCheck.value,
          color,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Oda oluşturulamadı.');
        return;
      }
      onSessionReady({
        roomCode: data.roomCode,
        memberId: data.member.id,
        memberName: data.member.name,
        color: data.member.color,
      });
    } catch {
      setError('Sunucuya bağlanılamadı. Lütfen tekrar deneyin.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResumeSaved() {
    if (!savedSession) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(buildApiUrl(`/api/rooms/${savedSession.roomCode}/join`, serverUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: savedSession.memberId,
          displayName: savedSession.memberName,
          color: savedSession.color,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Önceki oturuma dönülemedi.');
        return;
      }
      onSessionReady({
        roomCode: data.roomCode,
        memberId: data.member.id,
        memberName: data.member.name,
        color: data.member.color,
      });
    } catch {
      setError('Sunucuya bağlanılamadı.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            Altılı
          </span>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
              6 kişiye özel gerçek zamanlı yazışma
            </span>
            <button
              type="button"
              onClick={() => setServerPanelOpen((v) => !v)}
              aria-label="Sunucu adresi ayarları"
              aria-expanded={serverPanelOpen}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Server className="w-3.5 h-3.5" />
              <span>Sunucu</span>
            </button>
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Açık temaya geç' : 'Koyu temaya geç'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {serverPanelOpen && (
        <div className="w-full border-b border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/80">
          <form
            onSubmit={handleSaveServerUrl}
            className="max-w-4xl mx-auto px-6 py-3 flex flex-col sm:flex-row sm:items-end gap-3"
          >
            <div className="flex-1">
              <label
                htmlFor="server-url-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Ortak Sunucu Adresi (APK kullanımı için Render/Railway veya yerel ağ adresi)
              </label>
              <input
                id="server-url-input"
                type="text"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                placeholder="Örn. https://sohbet.onrender.com veya http://192.168.1.25:3000"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium cursor-pointer"
              >
                Kaydet ve Test Et
              </button>
              {serverCheckStatus && (
                <span className="text-xs text-slate-600 dark:text-slate-300">
                  {serverCheckStatus}
                </span>
              )}
            </div>
          </form>
        </div>
      )}

      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left intro & 6-seat explainer */}
          <section className="lg:col-span-5 flex flex-col justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
            <div>
              <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400 mb-3">
                Özel Çember · En Fazla 6 Üye
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 mb-3 text-balance">
                Kalabalıktan uzak, sadece altınız için bir oda.
              </h1>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400 mb-6">
                Arkadaş grubunuz, proje ekibiniz veya aileniz için 6 koltukla sınırlı, anlık senkronize yazışma alanı. Kanallar açın, birebir mesajlaşın, hızlı anketlerle karar alın.
              </p>

              {/* 6 Seat Visual Meter */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-5">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-3">
                  <span className="font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    Oda Kapasitesi
                  </span>
                  <span className="font-mono tabular-nums">
                    {roomPreview
                      ? `${roomPreview.memberCount}/${roomPreview.maxMembers} koltuk dolu`
                      : `Maks. ${MAX_ROOM_MEMBERS} kişi`}
                  </span>
                </div>

                <div className="grid grid-cols-6 gap-2" aria-hidden="true">
                  {Array.from({ length: MAX_ROOM_MEMBERS }, (_, i) => {
                    const filled = roomPreview ? i < roomPreview.memberCount : i < 3;
                    return (
                      <div
                        key={i}
                        className={`h-9 rounded-lg border flex items-center justify-center text-xs font-mono tabular-nums transition-colors ${
                          filled
                            ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-semibold'
                            : 'bg-slate-50 dark:bg-slate-800/50 border-dashed border-slate-300 dark:border-slate-700 text-slate-400'
                        }`}
                      >
                        {i + 1}
                      </div>
                    );
                  })}
                </div>
                {mode === 'join' && (
                  <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                    {previewLoading
                      ? 'Oda durumu kontrol ediliyor...'
                      : roomPreview
                        ? `${roomPreview.name} (${roomPreview.code}) · ${roomPreview.maxMembers - roomPreview.memberCount} boş koltuk`
                        : 'Örnek oda kodu: HALKA6'}
                  </p>
                )}
              </div>
            </div>

            {savedSession && (
              <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                  Kayıtlı oturumunuz bulundu: <strong className="text-slate-800 dark:text-slate-200">{savedSession.memberName}</strong> ({savedSession.roomCode})
                </p>
                <button
                  type="button"
                  onClick={handleResumeSaved}
                  disabled={submitting}
                  className="w-full py-2 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
                >
                  Önceki Odaya Devam Et
                </button>
              </div>
            )}
          </section>

          {/* Right Form Card */}
          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 flex flex-col justify-center">
            <div
              role="tablist"
              aria-label="Oda giriş seçenekleri"
              className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg mb-6"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'join'}
                onClick={() => {
                  setMode('join');
                  setError(null);
                }}
                className={`py-2 px-3 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'join'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Odaya Katıl
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'create'}
                onClick={() => {
                  setMode('create');
                  setError(null);
                }}
                className={`py-2 px-3 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'create'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Yeni 6 Kişilik Oda Kur
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 px-4 py-3 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-700 dark:text-rose-300"
              >
                {error}
              </div>
            )}

            <form onSubmit={mode === 'join' ? handleJoinSubmit : handleCreateSubmit} className="space-y-4">
              {mode === 'join' ? (
                <div>
                  <label
                    htmlFor="room-code-input"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Oda Kodu
                  </label>
                  <input
                    id="room-code-input"
                    type="text"
                    value={roomCode}
                    onChange={(e) => setRoomCode(normalizeRoomCode(e.target.value))}
                    placeholder="Örn. HALKA6"
                    maxLength={8}
                    required
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono uppercase tracking-wider text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="room-name-input"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Oda Adı
                  </label>
                  <input
                    id="room-name-input"
                    type="text"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="Örn. Üniversite Tayfa, Tasarım Ekibi"
                    maxLength={36}
                    required
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="display-name-input"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Görünecek Adınız
                </label>
                <input
                  id="display-name-input"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Örn. Ahmet"
                  maxLength={24}
                  required
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div>
                <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Profil Renginiz
                </span>
                <div className="flex items-center gap-2.5">
                  {AVATAR_COLORS.map((c) => {
                    const style = AVATAR_STYLE[c];
                    const selected = color === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setColor(c)}
                        aria-label={`${style.label} renk seç`}
                        aria-pressed={selected}
                        className={`w-9 h-9 rounded-lg ${style.bg} ${style.text} flex items-center justify-center transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-indigo-600 ${
                          selected ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-105' : 'opacity-80 hover:opacity-100'
                        }`}
                      >
                        {selected && <Check className="w-4 h-4" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {mode === 'join' && roomPreview !== null && roomPreview.memberCount >= roomPreview.maxMembers && !error && (
                <div className="px-3.5 py-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
                  <span>
                    Bu oda şu an 6/6 dolu. Mevcut bir üye adıyla tekrar bağlanabilir veya yeni oda kurabilirsiniz.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('create');
                      setError(null);
                    }}
                    className="font-semibold underline shrink-0 cursor-pointer"
                  >
                    Yeni Oda Kur
                  </button>
                </div>
              )}

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>
                    {submitting
                      ? 'Bağlanılıyor...'
                      : mode === 'join'
                        ? 'Odaya Katıl'
                        : 'Odayı Kur ve Başla'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
};
