import {
  CardOutcome,
  EngineState,
  GameCard,
  GameHistoryEntry,
  GameMode,
  Player,
  RoundSummary,
} from './types';

function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function rankPlayers(players: Player[]): Player[] {
  return [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.bestRoundScore !== a.bestRoundScore) return b.bestRoundScore - a.bestRoundScore;
    return a.passCount - b.passCount;
  });
}

export function buildHistoryEntry(
  state: EngineState,
  playedAtEpochMs: number = Date.now(),
): GameHistoryEntry | null {
  if (!state.isGameFinished || state.players.length === 0) return null;
  const ranked = rankPlayers(state.players);
  const winner = ranked[0];
  const standingsSummary = ranked.map((p) => `${p.name}: ${p.score}`).join(', ');
  return {
    id: `game_${playedAtEpochMs}_${Math.random().toString(36).slice(2, 7)}`,
    playedAtEpochMs,
    mode: state.mode,
    totalRounds: state.totalRounds,
    winnerName: winner.name,
    winnerScore: winner.score,
    standingsSummary,
  };
}

export class GameEngine {
  private readonly allCards: GameCard[];
  private readonly passPenalty: number;
  private readonly violationPenalty: number;
  private readonly rng: () => number;

  private state: EngineState;
  private activePool: GameCard[] = [];
  private activeBasePool: GameCard[] = [];
  private usedCardIds: Set<string> = new Set();
  private deckReshuffledInCurrentRound = false;

  constructor(
    allCards: GameCard[],
    options?: {
      passPenalty?: number;
      violationPenalty?: number;
      rng?: () => number;
    },
  ) {
    this.allCards = allCards;
    this.passPenalty = options?.passPenalty ?? 0;
    this.violationPenalty = options?.violationPenalty ?? -1;
    this.rng = options?.rng ?? Math.random;
    this.state = {
      players: [],
      mode: GameMode.WORD_GUESS,
      selectedPackIds: [],
      currentRound: 1,
      totalRounds: 3,
      activePlayerIndex: 0,
      roundDurationSec: 60,
      remainingSeconds: 60,
      isPaused: true,
      isRoundFinished: false,
      isGameFinished: false,
      currentCard: null,
      roundScore: 0,
      roundCorrectCount: 0,
      roundPassCount: 0,
      roundViolationCount: 0,
      lastDeckReshuffled: false,
      lastRoundSummary: null,
    };
  }

  currentState(): EngineState {
    return this.state;
  }

  startNewGame(params: {
    players: Array<Pick<Player, 'id' | 'name'>>;
    selectedPackIds: string[];
    mode: GameMode;
    roundDurationSec: number;
    totalRounds: number;
  }): EngineState {
    if (params.players.length < 2) {
      throw new Error('En az 2 oyuncu gereklidir.');
    }

    const selectedPackSet = new Set(params.selectedPackIds);
    const filtered = this.allCards.filter(
      (card) => selectedPackSet.has(card.packId) && card.mode === params.mode,
    );
    const basePool =
      filtered.length > 0
        ? filtered
        : this.allCards.filter((card) => card.mode === params.mode);

    this.usedCardIds.clear();
    this.activeBasePool = basePool;
    this.activePool = shuffleArray(basePool, this.rng);
    this.deckReshuffledInCurrentRound = false;

    const initialPlayers: Player[] = params.players.map((p) => ({
      id: p.id,
      name: p.name.trim() || 'Oyuncu',
      score: 0,
      bestRoundScore: 0,
      passCount: 0,
    }));

    const safeDuration = Math.max(10, Math.round(params.roundDurationSec));
    const safeRounds = Math.max(1, Math.round(params.totalRounds));

    this.state = {
      players: initialPlayers,
      mode: params.mode,
      selectedPackIds: [...params.selectedPackIds],
      currentRound: 1,
      totalRounds: safeRounds,
      activePlayerIndex: 0,
      roundDurationSec: safeDuration,
      remainingSeconds: safeDuration,
      isPaused: true,
      isRoundFinished: false,
      isGameFinished: false,
      currentCard: null,
      roundScore: 0,
      roundCorrectCount: 0,
      roundPassCount: 0,
      roundViolationCount: 0,
      lastDeckReshuffled: false,
      lastRoundSummary: null,
    };

    const firstCard = this.drawNextCardInternal();
    this.state = {
      ...this.state,
      currentCard: firstCard,
      lastDeckReshuffled: this.deckReshuffledInCurrentRound,
    };

    return this.state;
  }

  startOrResumeTimer(): EngineState {
    if (this.state.isRoundFinished || this.state.isGameFinished) {
      return this.state;
    }
    const card = this.state.currentCard ?? this.drawNextCardInternal();
    this.state = {
      ...this.state,
      currentCard: card,
      isPaused: false,
    };
    return this.state;
  }

  pauseTimer(): EngineState {
    if (this.state.isPaused) return this.state;
    this.state = {
      ...this.state,
      isPaused: true,
    };
    return this.state;
  }

  tickOneSecond(): EngineState {
    if (this.state.isPaused || this.state.isRoundFinished || this.state.isGameFinished) {
      return this.state;
    }
    const nextSec = Math.max(0, this.state.remainingSeconds - 1);
    if (nextSec === 0) {
      return this.finishCurrentRound(0);
    }
    this.state = {
      ...this.state,
      remainingSeconds: nextSec,
    };
    return this.state;
  }

  endRoundNow(): EngineState {
    if (this.state.isRoundFinished || this.state.isGameFinished) {
      return this.state;
    }
    return this.finishCurrentRound(this.state.remainingSeconds);
  }

  submitOutcome(outcome: CardOutcome): EngineState {
    if (
      this.state.isPaused ||
      this.state.isRoundFinished ||
      this.state.isGameFinished ||
      !this.state.currentCard
    ) {
      return this.state;
    }

    const delta =
      outcome === CardOutcome.CORRECT
        ? 1
        : outcome === CardOutcome.PASS
          ? this.passPenalty
          : this.violationPenalty;

    const nextRoundScore = Math.max(0, this.state.roundScore + delta);
    const nextCorrect =
      this.state.roundCorrectCount + (outcome === CardOutcome.CORRECT ? 1 : 0);
    const nextPass = this.state.roundPassCount + (outcome === CardOutcome.PASS ? 1 : 0);
    const nextViolation =
      this.state.roundViolationCount + (outcome === CardOutcome.RULE_VIOLATION ? 1 : 0);

    const updatedPlayers = this.state.players.map((player, idx) =>
      idx === this.state.activePlayerIndex
        ? {
            ...player,
            passCount: player.passCount + (outcome === CardOutcome.PASS ? 1 : 0),
          }
        : player,
    );

    const nextCard = this.drawNextCardInternal();

    this.state = {
      ...this.state,
      players: updatedPlayers,
      roundScore: nextRoundScore,
      roundCorrectCount: nextCorrect,
      roundPassCount: nextPass,
      roundViolationCount: nextViolation,
      currentCard: nextCard,
      lastDeckReshuffled: this.deckReshuffledInCurrentRound,
    };
    return this.state;
  }

  prepareNextTurn(): EngineState {
    if (this.state.isGameFinished || this.state.players.length === 0) {
      return this.state;
    }

    const nextPlayerIndex = (this.state.activePlayerIndex + 1) % this.state.players.length;
    const wrappedAround = nextPlayerIndex === 0;
    const nextRound = wrappedAround ? this.state.currentRound + 1 : this.state.currentRound;

    if (wrappedAround && nextRound > this.state.totalRounds) {
      this.state = {
        ...this.state,
        isGameFinished: true,
        isPaused: true,
      };
      return this.state;
    }

    this.deckReshuffledInCurrentRound = false;
    const nextCard = this.drawNextCardInternal();

    this.state = {
      ...this.state,
      currentRound: nextRound,
      activePlayerIndex: nextPlayerIndex,
      remainingSeconds: this.state.roundDurationSec,
      isPaused: true,
      isRoundFinished: false,
      currentCard: nextCard,
      roundScore: 0,
      roundCorrectCount: 0,
      roundPassCount: 0,
      roundViolationCount: 0,
      lastDeckReshuffled: this.deckReshuffledInCurrentRound,
    };
    return this.state;
  }

  private finishCurrentRound(remainingSeconds: number): EngineState {
    if (this.state.players.length === 0) return this.state;

    const activePlayer = this.state.players[this.state.activePlayerIndex];
    const earned = this.state.roundScore;

    const updatedPlayers = this.state.players.map((player, idx) =>
      idx === this.state.activePlayerIndex
        ? {
            ...player,
            score: player.score + earned,
            bestRoundScore: Math.max(player.bestRoundScore, earned),
          }
        : player,
    );

    const isLastTurnOfGame =
      this.state.currentRound === this.state.totalRounds &&
      this.state.activePlayerIndex === this.state.players.length - 1;

    const summary: RoundSummary = {
      roundNumber: this.state.currentRound,
      playerId: activePlayer.id,
      playerName: activePlayer.name,
      scoreEarned: earned,
      correctCount: this.state.roundCorrectCount,
      passCount: this.state.roundPassCount,
      violationCount: this.state.roundViolationCount,
      deckReshuffled: this.deckReshuffledInCurrentRound,
    };

    this.state = {
      ...this.state,
      players: updatedPlayers,
      remainingSeconds,
      isPaused: true,
      isRoundFinished: true,
      isGameFinished: isLastTurnOfGame,
      lastRoundSummary: summary,
    };
    return this.state;
  }

  private drawNextCardInternal(): GameCard | null {
    if (this.activePool.length === 0) {
      const basePool = this.activeBasePool;
      const unusedCards = basePool.filter((card) => !this.usedCardIds.has(card.id));

      if (unusedCards.length > 0) {
        this.activePool = shuffleArray(unusedCards, this.rng);
      } else if (basePool.length > 0) {
        this.usedCardIds.clear();
        this.deckReshuffledInCurrentRound = true;
        this.activePool = shuffleArray(basePool, this.rng);
      } else {
        return null;
      }
    }

    const card = this.activePool.shift() ?? null;
    if (card) {
      this.usedCardIds.add(card.id);
    }
    return card;
  }
}
