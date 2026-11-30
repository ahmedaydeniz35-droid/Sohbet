import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHeader } from './components/party/GameHeader';
import { PlayScreen } from './components/party/PlayScreen';
import { SetupScreen } from './components/party/SetupScreen';
import { StoreScreen } from './components/party/StoreScreen';
import { SummaryScreen } from './components/party/SummaryScreen';
import { GameEngine, buildHistoryEntry } from './game/engine';
import {
  ALL_CARDS,
  DEFAULT_FREE_PACK_ID,
  STORE_PRODUCTS,
  THEME_PACKS,
} from './game/packs';
import { playSoundEffect } from './game/sound';
import {
  appendMatchHistory,
  clearMatchHistory,
  loadMatchHistory,
  loadPreferences,
  savePreferences,
} from './game/storage';
import {
  AppScreen,
  CardOutcome,
  EngineState,
  GameHistoryEntry,
  GameMode,
  SavedGamePreferences,
  StoreProduct,
} from './game/types';

function createAutostartFlag(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const initialPrefsRef = useRef<SavedGamePreferences | null>(null);
  if (!initialPrefsRef.current) {
    initialPrefsRef.current = loadPreferences();
  }
  const initialPrefs = initialPrefsRef.current;

  const engineRef = useRef<GameEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new GameEngine(ALL_CARDS);
  }

  const [prefs, setPrefs] = useState<SavedGamePreferences>(initialPrefs);
  const [screen, setScreen] = useState<AppScreen>(() =>
    createAutostartFlag() ? 'PLAY' : 'SETUP',
  );
  const [engineState, setEngineState] = useState<EngineState>(() => {
    const engine = engineRef.current!;
    if (createAutostartFlag()) {
      engine.startNewGame({
        players: initialPrefs.savedPlayerNames.map((name, idx) => ({
          id: `p_${idx}`,
          name,
        })),
        selectedPackIds: initialPrefs.selectedPackIds,
        mode: initialPrefs.mode,
        roundDurationSec: initialPrefs.roundDurationSec,
        totalRounds: initialPrefs.totalRounds,
      });
      return engine.startOrResumeTimer();
    }
    return engine.currentState();
  });
  const [recentGames, setRecentGames] = useState<GameHistoryEntry[]>(() =>
    loadMatchHistory(20),
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Persist preference changes
  useEffect(() => {
    savePreferences(prefs);
  }, [prefs]);

  // Sync document.body.dataset.state with game state machine
  useEffect(() => {
    let bodyState = 'title';
    if (screen === 'SUMMARY') {
      bodyState = 'gameover';
    } else if (screen === 'PLAY') {
      if (engineState.isGameFinished && engineState.isRoundFinished) {
        bodyState = 'gameover';
      } else if (engineState.isPaused) {
        bodyState = 'paused';
      } else {
        bodyState = 'playing';
      }
    }
    document.body.dataset.state = bodyState;
  }, [screen, engineState.isPaused, engineState.isRoundFinished, engineState.isGameFinished]);

  const recordFinishedGameIfNeeded = useCallback((nextState: EngineState) => {
    if (nextState.isGameFinished) {
      const entry = buildHistoryEntry(nextState);
      if (entry) {
        setRecentGames(appendMatchHistory(entry, 20));
      }
      playSoundEffect('victory', prefs.isMuted);
    } else if (nextState.isRoundFinished) {
      playSoundEffect('roundEnd', prefs.isMuted);
    }
  }, [prefs.isMuted]);

  const handleStartGame = useCallback(() => {
    if (prefs.savedPlayerNames.length < 2) {
      setStatusMessage('Oyuna başlamak için en az 2 oyuncu ekleyin.');
      return;
    }

    const unlockedSet = new Set(prefs.unlockedPackIds);
    const activePacks = prefs.selectedPackIds.filter((id) => unlockedSet.has(id));
    const safePacks = activePacks.length > 0 ? activePacks : [DEFAULT_FREE_PACK_ID];

    const engine = engineRef.current!;
    const next = engine.startNewGame({
      players: prefs.savedPlayerNames.map((name, idx) => ({
        id: `p_${idx}`,
        name,
      })),
      selectedPackIds: safePacks,
      mode: prefs.mode,
      roundDurationSec: prefs.roundDurationSec,
      totalRounds: prefs.totalRounds,
    });
    setEngineState(next);
    setStatusMessage(null);
    setScreen('PLAY');
  }, [prefs]);

  const handleTogglePause = useCallback(() => {
    const engine = engineRef.current!;
    const current = engine.currentState();
    const next = current.isPaused ? engine.startOrResumeTimer() : engine.pauseTimer();
    setEngineState(next);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  const handleOutcome = useCallback(
    (outcome: CardOutcome) => {
      const engine = engineRef.current!;
      const prev = engine.currentState();
      if (prev.isPaused || prev.isRoundFinished || prev.isGameFinished) return;
      const next = engine.submitOutcome(outcome);
      setEngineState(next);
      if (outcome === CardOutcome.CORRECT) {
        playSoundEffect('correct', prefs.isMuted);
      } else if (outcome === CardOutcome.PASS) {
        playSoundEffect('pass', prefs.isMuted);
      } else {
        playSoundEffect('violation', prefs.isMuted);
      }
    },
    [prefs.isMuted],
  );

  const handleEndRoundNow = useCallback(() => {
    const engine = engineRef.current!;
    const prev = engine.currentState();
    const next = engine.endRoundNow();
    setEngineState(next);
    if (!prev.isRoundFinished && next.isRoundFinished) {
      recordFinishedGameIfNeeded(next);
    }
  }, [recordFinishedGameIfNeeded]);

  const handleContinueAfterRound = useCallback(() => {
    const engine = engineRef.current!;
    const current = engine.currentState();
    if (current.isGameFinished) {
      setScreen('SUMMARY');
    } else {
      setEngineState(engine.prepareNextTurn());
    }
  }, []);

  // Countdown tick timer when active
  useEffect(() => {
    if (
      screen !== 'PLAY' ||
      engineState.isPaused ||
      engineState.isRoundFinished ||
      engineState.isGameFinished
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      const engine = engineRef.current!;
      const prev = engine.currentState();
      const next = engine.tickOneSecond();
      setEngineState(next);

      if (!prev.isRoundFinished && next.isRoundFinished) {
        recordFinishedGameIfNeeded(next);
      } else if (next.remainingSeconds > 0 && next.remainingSeconds <= 5) {
        playSoundEffect('tick', prefs.isMuted);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    screen,
    engineState.isPaused,
    engineState.isRoundFinished,
    engineState.isGameFinished,
    prefs.isMuted,
    recordFinishedGameIfNeeded,
  ]);

  // Auto-pause only when tab becomes hidden (never on window blur)
  useEffect(() => {
    function handleVisibilityChange() {
      if (document.hidden && screen === 'PLAY') {
        const engine = engineRef.current!;
        setEngineState(engine.pauseTimer());
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [screen]);

  // Global keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (isTyping) return;

      if (e.key === 'm' || e.key === 'M') {
        setPrefs((p) => ({ ...p, isMuted: !p.isMuted }));
        return;
      }

      if (screen === 'SETUP' && e.key === 'Enter' && target === document.body) {
        e.preventDefault();
        handleStartGame();
        return;
      }

      if (screen === 'PLAY') {
        if ((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && !engineState.isRoundFinished) {
          e.preventDefault();
          handleTogglePause();
          return;
        }
        if (
          engineState.isPaused &&
          !engineState.isRoundFinished &&
          (e.key === ' ' || e.key === 'Enter') &&
          target === document.body
        ) {
          e.preventDefault();
          handleTogglePause();
          return;
        }
        if (!engineState.isPaused && !engineState.isRoundFinished) {
          if (e.key === 'ArrowRight' || e.key === '1') {
            e.preventDefault();
            handleOutcome(CardOutcome.CORRECT);
          } else if (e.key === 'ArrowLeft' || e.key === '2') {
            e.preventDefault();
            handleOutcome(CardOutcome.PASS);
          } else if (e.key === 'x' || e.key === 'X' || e.key === '3') {
            e.preventDefault();
            handleOutcome(CardOutcome.RULE_VIOLATION);
          }
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    screen,
    engineState.isPaused,
    engineState.isRoundFinished,
    handleStartGame,
    handleTogglePause,
    handleOutcome,
  ]);

  function handleNavigate(nextScreen: AppScreen) {
    if (screen === 'PLAY' && nextScreen !== 'PLAY') {
      engineRef.current?.pauseTimer();
      setEngineState(engineRef.current!.currentState());
    }
    setStatusMessage(null);
    setScreen(nextScreen);
  }

  function handleTogglePack(packId: string) {
    if (!prefs.unlockedPackIds.includes(packId)) {
      setStatusMessage('Bu paket kilitli. Mağazadan açabilirsiniz.');
      return;
    }
    setPrefs((prev) => {
      const exists = prev.selectedPackIds.includes(packId);
      if (exists && prev.selectedPackIds.length <= 1) {
        setStatusMessage('En az bir tema paketi seçili olmalıdır.');
        return prev;
      }
      setStatusMessage(null);
      return {
        ...prev,
        selectedPackIds: exists
          ? prev.selectedPackIds.filter((id) => id !== packId)
          : [...prev.selectedPackIds, packId],
      };
    });
  }

  function handleAddPlayer(name: string): boolean {
    if (prefs.savedPlayerNames.length >= 12) return false;
    setPrefs((prev) => ({
      ...prev,
      savedPlayerNames: [...prev.savedPlayerNames, name],
    }));
    setStatusMessage(null);
    return true;
  }

  function handleRemovePlayer(index: number) {
    if (prefs.savedPlayerNames.length <= 2) return;
    setPrefs((prev) => ({
      ...prev,
      savedPlayerNames: prev.savedPlayerNames.filter((_, i) => i !== index),
    }));
  }

  function handleUnlockProduct(product: StoreProduct) {
    setPrefs((prev) => {
      const nextUnlocked = Array.from(
        new Set([...prev.unlockedPackIds, ...product.unlocksPackIds]),
      );
      const nextSelected = Array.from(
        new Set([...prev.selectedPackIds, ...product.unlocksPackIds]),
      );
      return {
        ...prev,
        unlockedPackIds: nextUnlocked,
        selectedPackIds: nextSelected,
      };
    });
    setStatusMessage(`"${product.title}" başarıyla açıldı ve seçili destelere eklendi.`);
  }

  function handleRestorePurchases() {
    const unlockedCount = prefs.unlockedPackIds.length;
    if (unlockedCount > 1) {
      setStatusMessage(`${unlockedCount} tema paketi kütüphanenizde aktif.`);
    } else {
      setStatusMessage('Kütüphanede yalnızca ücretsiz başlangıç paketi bulunuyor.');
    }
  }

  return (
    <div className="table-felt-surface min-h-screen text-slate-50">
      <GameHeader
        currentScreen={screen}
        isMuted={prefs.isMuted}
        onNavigate={handleNavigate}
        onToggleMute={() => setPrefs((p) => ({ ...p, isMuted: !p.isMuted }))}
      />

      {screen === 'SETUP' && (
        <SetupScreen
          packs={THEME_PACKS}
          unlockedPackIds={prefs.unlockedPackIds}
          selectedPackIds={prefs.selectedPackIds}
          selectedMode={prefs.mode}
          roundDurationSec={prefs.roundDurationSec}
          totalRounds={prefs.totalRounds}
          playerNames={prefs.savedPlayerNames}
          statusMessage={statusMessage}
          onSelectMode={(mode: GameMode) => setPrefs((p) => ({ ...p, mode }))}
          onSelectDuration={(sec: number) =>
            setPrefs((p) => ({ ...p, roundDurationSec: sec }))
          }
          onSelectRounds={(rounds: number) =>
            setPrefs((p) => ({ ...p, totalRounds: rounds }))
          }
          onTogglePack={handleTogglePack}
          onAddPlayer={handleAddPlayer}
          onRemovePlayer={handleRemovePlayer}
          onStartGame={handleStartGame}
          onOpenStore={() => handleNavigate('STORE')}
        />
      )}

      {screen === 'PLAY' && (
        <PlayScreen
          engineState={engineState}
          onTogglePause={handleTogglePause}
          onOutcome={handleOutcome}
          onContinueAfterRound={handleContinueAfterRound}
          onEndRoundNow={handleEndRoundNow}
          onExitToSetup={() => handleNavigate('SETUP')}
        />
      )}

      {screen === 'SUMMARY' && (
        <SummaryScreen
          engineState={engineState}
          recentGames={recentGames}
          onPlayAgain={handleStartGame}
          onBackToSetup={() => handleNavigate('SETUP')}
          onClearHistory={() => setRecentGames(clearMatchHistory())}
        />
      )}

      {screen === 'STORE' && (
        <StoreScreen
          packs={THEME_PACKS}
          products={STORE_PRODUCTS}
          unlockedPackIds={prefs.unlockedPackIds}
          statusMessage={statusMessage}
          onUnlockProduct={handleUnlockProduct}
          onRestorePurchases={handleRestorePurchases}
          onBackToSetup={() => handleNavigate('SETUP')}
        />
      )}
    </div>
  );
}
