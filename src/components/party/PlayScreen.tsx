import { AlertTriangle, Check, Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import { CardOutcome, EngineState, GAME_MODE_LABELS, GameMode } from '../../game/types';

interface PlayScreenProps {
  engineState: EngineState;
  onTogglePause: () => void;
  onOutcome: (outcome: CardOutcome) => void;
  onContinueAfterRound: () => void;
  onEndRoundNow: () => void;
  onExitToSetup: () => void;
}

export function PlayScreen({
  engineState,
  onTogglePause,
  onOutcome,
  onContinueAfterRound,
  onEndRoundNow,
  onExitToSetup,
}: PlayScreenProps) {
  const activePlayer = engineState.players[engineState.activePlayerIndex];
  const card = engineState.currentCard;
  const progressRatio =
    engineState.roundDurationSec > 0
      ? Math.max(0, Math.min(1, engineState.remainingSeconds / engineState.roundDurationSec))
      : 0;
  const isLowTime = engineState.remainingSeconds <= 10 && !engineState.isRoundFinished;

  return (
    <main className="mx-auto flex min-h-[calc(100vh-66px)] w-full max-w-4xl flex-col justify-between gap-4 px-4 py-4 sm:px-6 sm:py-6">
      {/* Compact Tabletop HUD Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-[#081b14]/90 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-3 text-sm font-medium text-emerald-100/90 tabular-nums">
          <span>
            Tur {engineState.currentRound}/{engineState.totalRounds}
          </span>
          <span aria-hidden="true" className="text-white/30">
            ·
          </span>
          <span className="truncate max-w-[140px] sm:max-w-xs font-semibold text-white">
            {activePlayer?.name ?? ''}
          </span>
        </div>

        <div className="flex items-center gap-4 tabular-nums">
          <div className="flex items-center gap-2">
            <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
              <circle
                cx="16"
                cy="16"
                r="13"
                fill="none"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="3.5"
              />
              <circle
                cx="16"
                cy="16"
                r="13"
                fill="none"
                stroke={isLowTime ? '#FB7185' : '#FBBF24'}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={81.68}
                strokeDashoffset={81.68 * (1 - progressRatio)}
                transform="rotate(-90 16 16)"
              />
            </svg>
            <span
              data-testid="timer-readout"
              className={`font-mono text-xl font-bold ${
                isLowTime ? 'text-rose-300' : 'text-amber-300'
              }`}
            >
              {engineState.remainingSeconds} sn
            </span>
          </div>

          <span aria-hidden="true" className="text-white/30">
            ·
          </span>

          <div className="text-right">
            <span className="text-xs text-emerald-100/70">Tur Puanı </span>
            <span
              data-testid="round-score-readout"
              className="font-mono text-lg font-bold text-emerald-300"
            >
              {engineState.roundScore}
            </span>
          </div>

          {!engineState.isRoundFinished && !engineState.isPaused && (
            <button
              type="button"
              onClick={onTogglePause}
              aria-label="Turu duraklat"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/12 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              Duraklat
            </button>
          )}
        </div>
      </div>

      {/* Central Focal Playing Card or Round Summary */}
      <div className="flex flex-1 items-center justify-center py-2">
        {engineState.isRoundFinished ? (
          <section
            aria-label="Tur Özeti"
            className="animate-card-enter w-full max-w-xl rounded-3xl border border-white/15 bg-[#FCFBF7] p-6 text-slate-900 shadow-xl sm:p-8"
          >
            <p className="text-xs font-semibold text-emerald-800">
              Tur {engineState.lastRoundSummary?.roundNumber ?? engineState.currentRound} Tamamlandı
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-950 sm:text-3xl">
              {engineState.lastRoundSummary?.playerName}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Bu turdan haneye eklenen puan:
            </p>

            <div className="mt-4 flex items-baseline gap-2">
              <span className="font-mono text-5xl font-bold text-emerald-700 tabular-nums">
                +{engineState.lastRoundSummary?.scoreEarned ?? 0}
              </span>
              <span className="text-base font-medium text-slate-600">puan</span>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-3 border-t border-slate-200 pt-5 tabular-nums">
              <div>
                <p className="text-xs text-slate-500">Doğru</p>
                <p className="font-mono text-xl font-bold text-emerald-700">
                  {engineState.lastRoundSummary?.correctCount ?? 0}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Pas</p>
                <p className="font-mono text-xl font-bold text-slate-700">
                  {engineState.lastRoundSummary?.passCount ?? 0}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Kural İhlali</p>
                <p className="font-mono text-xl font-bold text-rose-600">
                  {engineState.lastRoundSummary?.violationCount ?? 0}
                </p>
              </div>
            </div>

            <div className="mt-6 border-t border-slate-200 pt-4">
              <p className="mb-2 text-xs font-semibold text-slate-500">Güncel Puan Tablosu</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-800 tabular-nums">
                {engineState.players.map((p) => (
                  <span key={p.id}>
                    <strong>{p.name}:</strong> {p.score}
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={onContinueAfterRound}
              className="mt-7 inline-flex min-h-[52px] w-full items-center justify-center rounded-xl bg-amber-400 px-6 py-3.5 text-base font-bold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              {engineState.isGameFinished ? 'Sonuçları Gör' : 'Sıradaki Oyuncuya Geç'}
            </button>
          </section>
        ) : engineState.isPaused ? (
          <section
            aria-label="Hazır Ekranı"
            className="animate-card-enter w-full max-w-xl rounded-3xl border border-amber-400/35 bg-[#113125] p-6 text-center text-white shadow-xl sm:p-9"
          >
            <p className="text-xs font-semibold text-amber-300">
              {GAME_MODE_LABELS[engineState.mode]}
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold sm:text-3xl">
              Sıra: {activePlayer?.name}
            </h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-emerald-100/80">
              {engineState.remainingSeconds === engineState.roundDurationSec
                ? 'Kart sadece anlatan kişiye dönük olsun. Hazır olduğunda sayacı başlat.'
                : 'Oyun duraklatıldı. Devam etmeye hazır olduğunda sayacı sürdür.'}
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <button
                type="button"
                data-start="true"
                onClick={onTogglePause}
                className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-amber-400 px-7 py-3 text-base font-bold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <Play className="h-5 w-5 fill-current" aria-hidden="true" />
                {engineState.remainingSeconds === engineState.roundDurationSec
                  ? 'Turu Başlat'
                  : 'Devam Et'}
              </button>

              <button
                type="button"
                onClick={onEndRoundNow}
                className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-5 py-3 text-sm font-semibold text-white hover:bg-white/12 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
              >
                Turu Bitir
              </button>

              <button
                type="button"
                onClick={onExitToSetup}
                className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-transparent px-4 py-3 text-sm font-medium text-emerald-100/80 hover:bg-white/5 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Kurulum
              </button>
            </div>
          </section>
        ) : (
          <article
            key={card?.id ?? 'empty'}
            aria-label="Aktif Oyun Kartı"
            className="animate-card-enter w-full max-w-xl rounded-3xl border border-amber-300/40 bg-[#FCFBF7] p-6 text-slate-900 shadow-2xl sm:p-8"
          >
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500">
              <span>{GAME_MODE_LABELS[engineState.mode]}</span>
              {engineState.lastDeckReshuffled && (
                <span className="text-amber-700">Deste Yeniden Karıştırıldı</span>
              )}
            </div>

            <h2
              data-testid="card-prompt"
              className="mt-4 font-display text-2xl font-bold leading-snug text-slate-950 sm:text-3xl"
              style={{ textWrap: 'balance' }}
            >
              {card?.prompt ?? 'Kart kalmadı'}
            </h2>

            {engineState.mode === GameMode.WORD_GUESS &&
              card?.forbidden &&
              card.forbidden.length > 0 && (
                <div className="mt-6 border-t border-slate-200 pt-5">
                  <p className="text-xs font-bold text-rose-700">Yasaklı Kelimeler</p>
                  <ul
                    aria-label="Yasaklı kelimeler"
                    className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2"
                  >
                    {card.forbidden.map((word) => (
                      <li
                        key={word}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-900"
                      >
                        {word}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

            {engineState.mode === GameMode.COLUMN_COMBO &&
              card?.columnValues &&
              card.columnValues.length > 0 && (
                <div className="mt-6 grid grid-cols-1 gap-3 border-t border-slate-200 pt-5 sm:grid-cols-2">
                  {card.columnValues.map((value, idx) => {
                    const header = card.columns?.[idx] ?? `Sütun ${idx + 1}`;
                    return (
                      <div
                        key={`${header}_${idx}`}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                      >
                        <p className="text-xs font-semibold text-slate-500">{header}</p>
                        <p className="mt-1 font-display text-base font-bold text-slate-900">
                          {value}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
          </article>
        )}
      </div>

      {/* Bottom Action Dock */}
      {!engineState.isRoundFinished && (
        <div className="mx-auto w-full max-w-xl pb-2">
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => onOutcome(CardOutcome.PASS)}
              disabled={engineState.isPaused}
              className="inline-flex min-h-[52px] items-center justify-center gap-1 rounded-xl border border-white/20 bg-white/10 px-2 py-3 text-xs font-bold text-white hover:bg-white/18 disabled:opacity-40 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 sm:gap-2 sm:px-3 sm:text-base"
            >
              <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
              Pas
            </button>

            <button
              type="button"
              onClick={() => onOutcome(CardOutcome.RULE_VIOLATION)}
              disabled={engineState.isPaused}
              className="inline-flex min-h-[52px] items-center justify-center gap-1 rounded-xl bg-rose-600 px-2 py-3 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-40 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:gap-1.5 sm:px-3 sm:text-base"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              İhlal (-1)
            </button>

            <button
              type="button"
              onClick={() => onOutcome(CardOutcome.CORRECT)}
              disabled={engineState.isPaused}
              className="inline-flex min-h-[52px] items-center justify-center gap-1 rounded-xl bg-emerald-400 px-2 py-3 text-xs font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-40 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:gap-1.5 sm:px-3 sm:text-base"
            >
              <Check className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" aria-hidden="true" />
              Doğru (+1)
            </button>
          </div>
          <p className="mt-2.5 text-center text-xs text-emerald-100/60">
            Kısayollar: Sağ Ok Doğru · Sol Ok Pas · X İhlal · P Duraklat
          </p>
        </div>
      )}
    </main>
  );
}
