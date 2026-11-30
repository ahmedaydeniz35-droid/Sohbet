import { FormEvent, useState } from 'react';
import { Lock, Play, Plus, Trash2, Check } from 'lucide-react';
import {
  GAME_MODE_DESCRIPTIONS,
  GAME_MODE_LABELS,
  GameMode,
  ThemePack,
} from '../../game/types';

interface SetupScreenProps {
  packs: ThemePack[];
  unlockedPackIds: string[];
  selectedPackIds: string[];
  selectedMode: GameMode;
  roundDurationSec: number;
  totalRounds: number;
  playerNames: string[];
  statusMessage: string | null;
  onSelectMode: (mode: GameMode) => void;
  onSelectDuration: (seconds: number) => void;
  onSelectRounds: (rounds: number) => void;
  onTogglePack: (packId: string) => void;
  onAddPlayer: (name: string) => boolean;
  onRemovePlayer: (index: number) => void;
  onStartGame: () => void;
  onOpenStore: () => void;
}

const DURATION_OPTIONS = [30, 45, 60, 90];
const ROUND_OPTIONS = [2, 3, 5];

export function SetupScreen({
  packs,
  unlockedPackIds,
  selectedPackIds,
  selectedMode,
  roundDurationSec,
  totalRounds,
  playerNames,
  statusMessage,
  onSelectMode,
  onSelectDuration,
  onSelectRounds,
  onTogglePack,
  onAddPlayer,
  onRemovePlayer,
  onStartGame,
  onOpenStore,
}: SetupScreenProps) {
  const [newPlayerInput, setNewPlayerInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);

  const unlockedSet = new Set(unlockedPackIds);
  const selectedSet = new Set(selectedPackIds);

  const availableCardCount = packs
    .filter((p) => selectedSet.has(p.id) && unlockedSet.has(p.id))
    .flatMap((p) => p.cards)
    .filter((c) => c.mode === selectedMode).length;

  function handlePlayerSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = newPlayerInput.trim();
    if (!trimmed) {
      setInputError('Lütfen bir oyuncu adı girin.');
      return;
    }
    if (playerNames.some((n) => n.toLocaleLowerCase('tr-TR') === trimmed.toLocaleLowerCase('tr-TR'))) {
      setInputError('Bu isimde bir oyuncu zaten listede.');
      return;
    }
    const added = onAddPlayer(trimmed);
    if (added) {
      setNewPlayerInput('');
      setInputError(null);
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 sm:py-7">
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-2">
          <h1
            className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl"
            style={{ textWrap: 'balance' }}
          >
            Ekibini kur, modu seç ve turu başlat
          </h1>
          <p className="text-sm leading-relaxed text-emerald-100/80 sm:text-base">
            Telefonu sıradaki oyuncuya uzat; yasaklı kelimelere yakalanmadan veya dört sütunu
            canlandırarak en yüksek puanı topla.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-sm text-emerald-100/80 tabular-nums shrink-0 sm:gap-4">
          <span>{playerNames.length} Oyuncu</span>
          <span aria-hidden="true">·</span>
          <span>{roundDurationSec} sn/tur</span>
          <span aria-hidden="true">·</span>
          <span>{availableCardCount} Hazır Kart</span>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="mb-5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 text-sm font-medium text-amber-200"
        >
          {statusMessage}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        <div className="space-y-5 lg:col-span-7">
          <section
            aria-labelledby="mode-heading"
            className="rounded-2xl border border-white/12 bg-[#102d22] p-5"
          >
            <h2 id="mode-heading" className="font-display text-lg font-semibold text-white">
              Oyun Modu
            </h2>
            <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(Object.values(GameMode) as GameMode[]).map((mode) => {
                const isSelected = selectedMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onSelectMode(mode)}
                    aria-pressed={isSelected}
                    className={`flex min-h-[84px] flex-col items-start justify-between rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                      isSelected
                        ? 'border-amber-400 bg-amber-400/12 text-white'
                        : 'border-white/10 bg-white/[0.03] text-emerald-100/80 hover:border-white/25 hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-display text-base font-semibold text-white">
                        {GAME_MODE_LABELS[mode]}
                      </span>
                      {isSelected && (
                        <Check className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                      )}
                    </div>
                    <span className="mt-1.5 text-xs leading-relaxed text-emerald-100/75">
                      {GAME_MODE_DESCRIPTIONS[mode]}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section
            aria-labelledby="timing-heading"
            className="rounded-2xl border border-white/12 bg-[#102d22] p-5"
          >
            <h2 id="timing-heading" className="font-display text-lg font-semibold text-white">
              Süre ve Tur Ayarı
            </h2>
            <div className="mt-3.5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="mb-2 text-xs font-medium text-emerald-100/75">Tur Süresi</p>
                <div className="flex flex-wrap gap-2">
                  {DURATION_OPTIONS.map((sec) => {
                    const active = roundDurationSec === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => onSelectDuration(sec)}
                        aria-pressed={active}
                        className={`min-h-[40px] rounded-lg border px-3.5 py-2 text-sm font-semibold tabular-nums transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                          active
                            ? 'border-amber-400 bg-amber-400 text-slate-950'
                            : 'border-white/15 bg-white/5 text-emerald-50 hover:bg-white/10'
                        }`}
                      >
                        {sec} sn
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-emerald-100/75">Toplam Tur</p>
                <div className="flex flex-wrap gap-2">
                  {ROUND_OPTIONS.map((rounds) => {
                    const active = totalRounds === rounds;
                    return (
                      <button
                        key={rounds}
                        type="button"
                        onClick={() => onSelectRounds(rounds)}
                        aria-pressed={active}
                        className={`min-h-[40px] rounded-lg border px-3.5 py-2 text-sm font-semibold tabular-nums transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                          active
                            ? 'border-amber-400 bg-amber-400 text-slate-950'
                            : 'border-white/15 bg-white/5 text-emerald-50 hover:bg-white/10'
                        }`}
                      >
                        {rounds} Tur
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <section
            aria-labelledby="packs-heading"
            className="rounded-2xl border border-white/12 bg-[#102d22] p-5 sm:p-6"
          >
            <div className="flex items-center justify-between gap-4">
              <h2 id="packs-heading" className="font-display text-lg font-semibold text-white">
                Tema Paketleri
              </h2>
              <button
                type="button"
                onClick={onOpenStore}
                className="min-h-[36px] text-sm font-medium text-amber-300 underline-offset-4 hover:underline whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
              >
                Mağazayı Aç
              </button>
            </div>

            <div className="mt-4 divide-y divide-white/10">
              {packs.map((pack) => {
                const isUnlocked = unlockedSet.has(pack.id);
                const isSelected = selectedSet.has(pack.id) && isUnlocked;
                const modeCards = pack.cards.filter((c) => c.mode === selectedMode).length;
                return (
                  <div
                    key={pack.id}
                    className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-base font-semibold text-white">
                          {pack.title}
                        </span>
                        {!isUnlocked && (
                          <Lock className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                        )}
                      </div>
                      <p className="text-xs leading-relaxed text-emerald-100/75">
                        {pack.description}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-emerald-200/70 tabular-nums">
                        <span>{isUnlocked ? 'Açık' : `Kilitli · ${pack.priceLabel}`}</span>
                        <span aria-hidden="true">·</span>
                        <span>{modeCards} kart bu modda</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => (isUnlocked ? onTogglePack(pack.id) : onOpenStore())}
                      aria-pressed={isSelected}
                      className={`min-h-[42px] min-w-[112px] rounded-lg border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                        isSelected
                          ? 'border-emerald-400 bg-emerald-400 text-slate-950'
                          : isUnlocked
                            ? 'border-white/20 bg-white/5 text-white hover:bg-white/10'
                            : 'border-amber-400/40 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20'
                      }`}
                    >
                      {isSelected ? 'Seçili' : isUnlocked ? 'Seç' : 'Paketi Aç'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <aside className="space-y-6 lg:col-span-5">
          <section
            aria-labelledby="players-heading"
            className="rounded-2xl border border-white/12 bg-[#102d22] p-5 sm:p-6"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="players-heading" className="font-display text-lg font-semibold text-white">
                Oyuncular
              </h2>
              <span className="text-xs font-medium text-emerald-200/75 tabular-nums">
                {playerNames.length} / 12
              </span>
            </div>

            <form onSubmit={handlePlayerSubmit} className="mt-4 flex gap-2">
              <div className="flex-1">
                <label htmlFor="new-player-name" className="sr-only">
                  Oyuncu adı
                </label>
                <input
                  id="new-player-name"
                  type="text"
                  maxLength={24}
                  value={newPlayerInput}
                  onChange={(e) => {
                    setNewPlayerInput(e.target.value);
                    if (inputError) setInputError(null);
                  }}
                  placeholder="Oyuncu adı ekle..."
                  className="min-h-[44px] w-full rounded-lg border border-white/20 bg-[#081b14] px-3.5 py-2 text-sm text-white placeholder:text-emerald-100/40 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={playerNames.length >= 12}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-white/12 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Ekle
              </button>
            </form>

            {inputError && (
              <p role="alert" className="mt-2 text-xs font-medium text-rose-300">
                {inputError}
              </p>
            )}

            <ul className="mt-4 divide-y divide-white/10" aria-label="Oyuncu listesi">
              {playerNames.map((name, idx) => (
                <li
                  key={`${name}_${idx}`}
                  className="flex min-h-[48px] items-center justify-between gap-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-6 text-xs font-semibold text-emerald-200/70 tabular-nums">
                      {idx + 1}.
                    </span>
                    <span className="truncate text-sm font-medium text-white">{name}</span>
                  </div>
                  {playerNames.length > 2 && (
                    <button
                      type="button"
                      onClick={() => onRemovePlayer(idx)}
                      aria-label={`${name} oyuncusunu sil`}
                      className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-emerald-100/60 hover:bg-rose-500/15 hover:text-rose-200 transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-amber-400/30 bg-[#133528] p-5 sm:p-6">
            <h2 className="font-display text-base font-semibold text-white">
              Hazır mısınız?
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-emerald-100/80">
              {GAME_MODE_LABELS[selectedMode]} modunda {totalRounds} tur boyunca her oyuncu{' '}
              {roundDurationSec} saniye yarışacak.
            </p>
            <button
              type="button"
              data-start="true"
              onClick={onStartGame}
              className="mt-4 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-6 py-3.5 text-base font-bold text-slate-950 shadow-sm hover:bg-amber-300 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <Play className="h-5 w-5 fill-current" aria-hidden="true" />
              Oyunu Başlat
            </button>
          </section>
        </aside>
      </div>
    </main>
  );
}
