import { DEFAULT_FREE_PACK_ID } from './packs';
import { GameHistoryEntry, GameMode, SavedGamePreferences } from './types';

const PREFS_KEY = 'parti_oyunu_prefs_v1';
const HISTORY_KEY = 'parti_oyunu_history_v1';

export const DEFAULT_PREFERENCES: SavedGamePreferences = {
  mode: GameMode.WORD_GUESS,
  roundDurationSec: 60,
  totalRounds: 3,
  savedPlayerNames: ['Oyuncu 1', 'Oyuncu 2'],
  unlockedPackIds: [DEFAULT_FREE_PACK_ID],
  selectedPackIds: [DEFAULT_FREE_PACK_ID],
  isMuted: false,
};

export function loadPreferences(): SavedGamePreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<SavedGamePreferences>;

    const mode =
      parsed.mode === GameMode.COLUMN_COMBO ? GameMode.COLUMN_COMBO : GameMode.WORD_GUESS;

    const roundDurationSec =
      typeof parsed.roundDurationSec === 'number' && parsed.roundDurationSec >= 10
        ? parsed.roundDurationSec
        : DEFAULT_PREFERENCES.roundDurationSec;

    const totalRounds =
      typeof parsed.totalRounds === 'number' && parsed.totalRounds >= 1
        ? parsed.totalRounds
        : DEFAULT_PREFERENCES.totalRounds;

    const savedPlayerNames = Array.isArray(parsed.savedPlayerNames)
      ? parsed.savedPlayerNames
          .map((n) => String(n).trim())
          .filter((n) => n.length > 0)
          .slice(0, 12)
      : DEFAULT_PREFERENCES.savedPlayerNames;

    const unlockedPackIds = Array.isArray(parsed.unlockedPackIds)
      ? Array.from(
          new Set([
            DEFAULT_FREE_PACK_ID,
            ...parsed.unlockedPackIds.map((id) => String(id)).filter(Boolean),
          ]),
        )
      : DEFAULT_PREFERENCES.unlockedPackIds;

    const unlockedSet = new Set(unlockedPackIds);
    const selectedPackIdsRaw = Array.isArray(parsed.selectedPackIds)
      ? parsed.selectedPackIds.map((id) => String(id)).filter((id) => unlockedSet.has(id))
      : [];
    const selectedPackIds =
      selectedPackIdsRaw.length > 0 ? selectedPackIdsRaw : [DEFAULT_FREE_PACK_ID];

    return {
      mode,
      roundDurationSec,
      totalRounds,
      savedPlayerNames:
        savedPlayerNames.length >= 2
          ? savedPlayerNames
          : DEFAULT_PREFERENCES.savedPlayerNames,
      unlockedPackIds,
      selectedPackIds,
      isMuted: Boolean(parsed.isMuted),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: SavedGamePreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function loadMatchHistory(limit = 20): GameHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is GameHistoryEntry =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.winnerName === 'string' &&
          typeof item.winnerScore === 'number',
      )
      .sort((a, b) => b.playedAtEpochMs - a.playedAtEpochMs)
      .slice(0, limit);
  } catch {
    return [];
  }
}

export function appendMatchHistory(entry: GameHistoryEntry, limit = 20): GameHistoryEntry[] {
  const existing = loadMatchHistory(limit);
  const next = [entry, ...existing].slice(0, limit);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function clearMatchHistory(): GameHistoryEntry[] {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore
  }
  return [];
}
