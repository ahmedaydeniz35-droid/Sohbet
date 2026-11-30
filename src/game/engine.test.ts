import test from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine, buildHistoryEntry, rankPlayers } from './engine';
import { ALL_CARDS, THEME_PACKS } from './packs';
import { CardOutcome, GameCard, GameMode } from './types';

test('startNewGame requires at least 2 players', () => {
  const engine = new GameEngine(ALL_CARDS);
  assert.throws(() => {
    engine.startNewGame({
      players: [{ id: 'p_0', name: 'Ali' }],
      selectedPackIds: ['pack_klasik_eglence'],
      mode: GameMode.WORD_GUESS,
      roundDurationSec: 60,
      totalRounds: 3,
    });
  }, /En az 2 oyuncu/);
});

test('reshuffling preserves selectedPackIds and never leaks locked packs', () => {
  const packACards: GameCard[] = [
    {
      id: 'a1',
      packId: 'pack_a',
      mode: GameMode.WORD_GUESS,
      prompt: 'A1',
      forbidden: ['x'],
    },
    {
      id: 'a2',
      packId: 'pack_a',
      mode: GameMode.WORD_GUESS,
      prompt: 'A2',
      forbidden: ['y'],
    },
  ];
  const lockedPackCards: GameCard[] = [
    {
      id: 'b1',
      packId: 'pack_locked',
      mode: GameMode.WORD_GUESS,
      prompt: 'LOCKED',
      forbidden: ['z'],
    },
  ];

  const engine = new GameEngine([...packACards, ...lockedPackCards], {
    rng: () => 0.42,
  });

  engine.startNewGame({
    players: [
      { id: 'p1', name: 'Ayşe' },
      { id: 'p2', name: 'Mehmet' },
    ],
    selectedPackIds: ['pack_a'],
    mode: GameMode.WORD_GUESS,
    roundDurationSec: 45,
    totalRounds: 2,
  });

  engine.startOrResumeTimer();
  const seenPackIds = new Set<string>();
  for (let i = 0; i < 6; i += 1) {
    const card = engine.currentState().currentCard;
    assert.ok(card, 'card should exist');
    seenPackIds.add(card.packId);
    engine.submitOutcome(CardOutcome.CORRECT);
  }

  assert.deepEqual([...seenPackIds], ['pack_a']);
  assert.equal(engine.currentState().lastDeckReshuffled, true);
});

test('scoring tracks CORRECT, PASS, and RULE_VIOLATION with floor at 0', () => {
  const engine = new GameEngine(ALL_CARDS);
  engine.startNewGame({
    players: [
      { id: 'p1', name: 'Deniz' },
      { id: 'p2', name: 'Ege' },
    ],
    selectedPackIds: ['pack_klasik_eglence'],
    mode: GameMode.WORD_GUESS,
    roundDurationSec: 30,
    totalRounds: 2,
  });

  // Cannot submit while paused
  const pausedAttempt = engine.submitOutcome(CardOutcome.CORRECT);
  assert.equal(pausedAttempt.roundScore, 0);

  engine.startOrResumeTimer();
  engine.submitOutcome(CardOutcome.RULE_VIOLATION);
  assert.equal(engine.currentState().roundScore, 0, 'score floors at 0');
  assert.equal(engine.currentState().roundViolationCount, 1);

  engine.submitOutcome(CardOutcome.CORRECT);
  engine.submitOutcome(CardOutcome.CORRECT);
  engine.submitOutcome(CardOutcome.PASS);
  engine.submitOutcome(CardOutcome.RULE_VIOLATION);

  const st = engine.currentState();
  assert.equal(st.roundScore, 1);
  assert.equal(st.roundCorrectCount, 2);
  assert.equal(st.roundPassCount, 1);
  assert.equal(st.roundViolationCount, 2);
});

test('timer countdown finishes round, wraps players, and finishes game on final turn', () => {
  const engine = new GameEngine(ALL_CARDS);
  engine.startNewGame({
    players: [
      { id: 'p1', name: 'Selin' },
      { id: 'p2', name: 'Kaan' },
    ],
    selectedPackIds: ['pack_klasik_eglence'],
    mode: GameMode.COLUMN_COMBO,
    roundDurationSec: 10,
    totalRounds: 2,
  });

  // Turn 1: Round 1, Player 0 (Selin)
  engine.startOrResumeTimer();
  engine.submitOutcome(CardOutcome.CORRECT);
  engine.submitOutcome(CardOutcome.CORRECT);
  for (let i = 0; i < 10; i += 1) {
    engine.tickOneSecond();
  }
  let st = engine.currentState();
  assert.equal(st.isRoundFinished, true);
  assert.equal(st.isGameFinished, false);
  assert.equal(st.players[0].score, 2);
  assert.equal(st.lastRoundSummary?.playerName, 'Selin');

  // Turn 2: Round 1, Player 1 (Kaan)
  st = engine.prepareNextTurn();
  assert.equal(st.currentRound, 1);
  assert.equal(st.activePlayerIndex, 1);
  assert.equal(st.isPaused, true);
  engine.startOrResumeTimer();
  engine.submitOutcome(CardOutcome.CORRECT);
  engine.endRoundNow();
  assert.equal(engine.currentState().players[1].score, 1);

  // Turn 3: Round 2, Player 0 (Selin)
  st = engine.prepareNextTurn();
  assert.equal(st.currentRound, 2);
  assert.equal(st.activePlayerIndex, 0);
  engine.startOrResumeTimer();
  engine.endRoundNow();

  // Turn 4: Round 2, Player 1 (Kaan) -> Final turn
  st = engine.prepareNextTurn();
  assert.equal(st.currentRound, 2);
  assert.equal(st.activePlayerIndex, 1);
  engine.startOrResumeTimer();
  engine.submitOutcome(CardOutcome.CORRECT);
  engine.submitOutcome(CardOutcome.CORRECT);
  st = engine.endRoundNow();

  assert.equal(st.isRoundFinished, true);
  assert.equal(st.isGameFinished, true);

  const history = buildHistoryEntry(st, 1700000000000);
  assert.ok(history);
  assert.equal(history.winnerName, 'Kaan');
  assert.equal(history.winnerScore, 3);
});

test('rankPlayers breaks ties by bestRoundScore then fewest passes', () => {
  const ranked = rankPlayers([
    { id: '1', name: 'Ada', score: 6, bestRoundScore: 3, passCount: 4 },
    { id: '2', name: 'Bora', score: 6, bestRoundScore: 4, passCount: 5 },
    { id: '3', name: 'Cem', score: 6, bestRoundScore: 4, passCount: 1 },
  ]);
  assert.deepEqual(
    ranked.map((p) => p.name),
    ['Cem', 'Bora', 'Ada'],
  );
});

test('every theme pack provides cards for both WORD_GUESS and COLUMN_COMBO', () => {
  for (const pack of THEME_PACKS) {
    const wordCards = pack.cards.filter((c) => c.mode === GameMode.WORD_GUESS);
    const comboCards = pack.cards.filter((c) => c.mode === GameMode.COLUMN_COMBO);
    assert.ok(wordCards.length >= 7, `${pack.id} should have WORD_GUESS cards`);
    assert.ok(comboCards.length >= 7, `${pack.id} should have COLUMN_COMBO cards`);
    for (const wc of wordCards) {
      assert.ok((wc.forbidden?.length ?? 0) >= 3, `${wc.id} should have forbidden words`);
    }
    for (const cc of comboCards) {
      assert.equal(cc.columns?.length, 4, `${cc.id} should have 4 columns`);
      assert.equal(cc.columnValues?.length, 4, `${cc.id} should have 4 columnValues`);
    }
  }
});
