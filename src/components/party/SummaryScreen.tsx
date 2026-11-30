import { RotateCcw, Trash2, Trophy } from 'lucide-react';
import { rankPlayers } from '../../game/engine';
import {
  EngineState,
  GAME_MODE_LABELS,
  GameHistoryEntry,
} from '../../game/types';

interface SummaryScreenProps {
  engineState: EngineState;
  recentGames: GameHistoryEntry[];
  onPlayAgain: () => void;
  onBackToSetup: () => void;
  onClearHistory: () => void;
}

function formatDate(epochMs: number): string {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(epochMs));
  } catch {
    return '';
  }
}

export function SummaryScreen({
  engineState,
  recentGames,
  onPlayAgain,
  onBackToSetup,
  onClearHistory,
}: SummaryScreenProps) {
  const hasFinishedMatch = engineState.players.length > 0 && engineState.isGameFinished;
  const ranked = hasFinishedMatch ? rankPlayers(engineState.players) : [];
  const winner = ranked[0];

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-white">
            Skor ve Maç Geçmişi
          </h1>
          <p className="mt-1 text-sm text-emerald-100/75">
            Eşitlik durumunda en iyi tur puanı ve daha az pas sayısı sıralamayı belirler.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 shrink-0">
          {hasFinishedMatch && (
            <button
              type="button"
              data-start="true"
              onClick={onPlayAgain}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Aynı Ayarlarla Tekrar Oyna
            </button>
          )}
          <button
            type="button"
            onClick={onBackToSetup}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-white/20 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/12 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            Kuruluma Dön
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {hasFinishedMatch && (
          <section
            aria-labelledby="standings-heading"
            className="rounded-2xl border border-amber-400/35 bg-[#102d22] p-5 sm:p-6 lg:col-span-6"
          >
            <div className="flex items-center gap-3">
              <Trophy className="h-6 w-6 text-amber-300 shrink-0" aria-hidden="true" />
              <div>
                <h2 id="standings-heading" className="font-display text-xl font-bold text-white">
                  Kazanan: {winner?.name}
                </h2>
                <p className="text-xs text-emerald-100/75 tabular-nums">
                  {GAME_MODE_LABELS[engineState.mode]} · {engineState.totalRounds} Tur
                </p>
              </div>
            </div>

            <ol className="mt-5 divide-y divide-white/10">
              {ranked.map((player, idx) => (
                <li
                  key={player.id}
                  className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0 tabular-nums"
                >
                  <div className="min-w-0">
                    <p className="font-display text-base font-semibold text-white">
                      {idx + 1}. {player.name}
                    </p>
                    <p className="text-xs text-emerald-100/70">
                      En İyi Tur: {player.bestRoundScore} · Pas: {player.passCount}
                    </p>
                  </div>
                  <span className="font-mono text-xl font-bold text-amber-300">
                    {player.score} puan
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section
          aria-labelledby="history-heading"
          className={`rounded-2xl border border-white/12 bg-[#102d22] p-5 sm:p-6 ${
            hasFinishedMatch ? 'lg:col-span-6' : 'lg:col-span-12'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="history-heading" className="font-display text-xl font-semibold text-white">
              Son Maçlar
            </h2>
            {recentGames.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-emerald-100/70 hover:text-rose-300 transition-colors whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Geçmişi Temizle
              </button>
            )}
          </div>

          {recentGames.length === 0 ? (
            <p className="mt-4 text-sm text-emerald-100/70">
              Henüz tamamlanmış bir oyun yok. İlk oyunu bitirdiğinde skorlar burada kaydedilir.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-white/10">
              {recentGames.map((game) => (
                <li key={game.id} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-display text-base font-semibold text-white">
                      Kazanan: {game.winnerName} ({game.winnerScore} puan)
                    </p>
                    <span className="text-xs text-emerald-100/60 tabular-nums shrink-0">
                      {formatDate(game.playedAtEpochMs)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-emerald-200/75">
                    {GAME_MODE_LABELS[game.mode]} · {game.totalRounds} Tur
                  </p>
                  <p className="mt-1 text-xs text-emerald-100/75 tabular-nums">
                    {game.standingsSummary}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
