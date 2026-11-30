export enum GameMode {
  WORD_GUESS = 'WORD_GUESS',
  COLUMN_COMBO = 'COLUMN_COMBO',
}

export const GAME_MODE_LABELS: Record<GameMode, string> = {
  [GameMode.WORD_GUESS]: 'Kelime & Sahne Tahmini',
  [GameMode.COLUMN_COMBO]: '4 Sütun Kombinasyon',
};

export const GAME_MODE_DESCRIPTIONS: Record<GameMode, string> = {
  [GameMode.WORD_GUESS]: 'Yasaklı kelimeleri kullanmadan sahneyi veya kavramı anlat.',
  [GameMode.COLUMN_COMBO]: 'Kim, Kiminle, Nerede ve Ne Yapıyor sütunlarını canlandırarak anlat.',
};

export enum CardOutcome {
  CORRECT = 'CORRECT',
  PASS = 'PASS',
  RULE_VIOLATION = 'RULE_VIOLATION',
}

export interface GameCard {
  id: string;
  packId: string;
  mode: GameMode;
  prompt: string;
  columns?: string[];
  columnValues?: string[];
  forbidden?: string[];
}

export interface ThemePack {
  id: string;
  title: string;
  description: string;
  isFree: boolean;
  priceLabel: string;
  accentColor: string;
  cards: GameCard[];
}

export interface StoreProduct {
  productId: string;
  title: string;
  description: string;
  formattedPrice: string;
  unlocksPackIds: string[];
  isBundle?: boolean;
}

export interface Player {
  id: string;
  name: string;
  score: number;
  bestRoundScore: number;
  passCount: number;
}

export interface RoundSummary {
  roundNumber: number;
  playerId: string;
  playerName: string;
  scoreEarned: number;
  correctCount: number;
  passCount: number;
  violationCount: number;
  deckReshuffled: boolean;
}

export interface EngineState {
  players: Player[];
  mode: GameMode;
  selectedPackIds: string[];
  currentRound: number;
  totalRounds: number;
  activePlayerIndex: number;
  roundDurationSec: number;
  remainingSeconds: number;
  isPaused: boolean;
  isRoundFinished: boolean;
  isGameFinished: boolean;
  currentCard: GameCard | null;
  roundScore: number;
  roundCorrectCount: number;
  roundPassCount: number;
  roundViolationCount: number;
  lastDeckReshuffled: boolean;
  lastRoundSummary: RoundSummary | null;
}

export type AppScreen = 'SETUP' | 'PLAY' | 'SUMMARY' | 'STORE';

export interface SavedGamePreferences {
  mode: GameMode;
  roundDurationSec: number;
  totalRounds: number;
  savedPlayerNames: string[];
  unlockedPackIds: string[];
  selectedPackIds: string[];
  isMuted: boolean;
}

export interface GameHistoryEntry {
  id: string;
  playedAtEpochMs: number;
  mode: GameMode;
  totalRounds: number;
  winnerName: string;
  winnerScore: number;
  standingsSummary: string;
}
