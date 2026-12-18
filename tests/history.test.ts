import { describe, expect, it } from 'vitest';
import type { Category, Difficulty } from '../shared/config';
import { QuestionHistory, type AskedQuestion } from '../server/history';
import { QuestionDeck } from '../server/questions';
import type { Question } from '../shared/types';
import { seededRandom } from './helpers';

function asked(id: string, heardBy: string[]): AskedQuestion {
  return { id, at: 0, game: 0, heardBy, askedTo: heardBy[0], result: 'wrong' };
}

describe('the history of questions asked', () => {
  it('knows who has heard a question', () => {
    const history = new QuestionHistory();
    history.record(asked('q1', ['Ann', 'Ben']));
    expect(history.lastHeard('q1', ['Ann'])).not.toBeNull();
    expect(history.lastHeard('q1', ['Cara', 'Ben'])).not.toBeNull();
    expect(history.lastHeard('q1', ['Cara', 'Dan'])).toBeNull();
    expect(history.lastHeard('q1', [])).toBeNull();
    expect(history.lastHeard('q2', ['Ann'])).toBeNull();
  });

  it('matches names without minding capitals or outer spaces', () => {
    const history = new QuestionHistory();
    history.record(asked('q1', ['Kevin']));
    expect(history.lastHeard('q1', ['kevin'])).not.toBeNull();
    expect(history.lastHeard('q1', [' KEVIN '])).not.toBeNull();
    expect(history.lastHeard('q1', ['Kev'])).toBeNull();
  });

  it('tells which of two questions was heard longer ago, going by the latest time anyone playing heard it', () => {
    const history = new QuestionHistory();
    history.record(asked('old', ['Ann']));
    history.record(asked('recent', ['Ann']));
    expect(history.lastHeard('old', ['Ann'])!).toBeLessThan(history.lastHeard('recent', ['Ann'])!);

    // Ben now hears the first one again, in a game without Ann.
    history.record(asked('old', ['Ben']));
    expect(history.lastHeard('old', ['Ann'])!).toBeLessThan(history.lastHeard('recent', ['Ann'])!);
    expect(history.lastHeard('old', ['Ann', 'Ben'])!).toBeGreaterThan(history.lastHeard('recent', ['Ann', 'Ben'])!);
  });

  it('starts from what was asked before the server started', () => {
    const earlier = [asked('q1', ['Ann']), asked('q2', ['Ann', 'Ben'])];
    const history = new QuestionHistory(earlier);
    expect(history.entries).toHaveLength(2);
    expect(history.lastHeard('q2', ['Ben'])).not.toBeNull();
    expect(history.lastHeard('q1', ['Ben'])).toBeNull();
    history.record(asked('q3', ['Ben']));
    expect(history.entries.map((entry) => entry.id)).toEqual(['q1', 'q2', 'q3']);
  });
});

// ----- The deck, with made-up questions -----

function question(id: string, category: Category, difficulty: Difficulty, reserved = false): Question {
  return {
    id,
    category,
    difficulty,
    era: '',
    question: `Question ${id}?`,
    answer: `Answer ${id}`,
    accepted: [],
    pronunciation: '',
    source: '',
    reviewed_by: '',
    status: 'approved',
    reserved,
  };
}

/**
 * History and Science, each with open questions h1-h4 / s1-s4 and held-back questions hr1-hr2 / sr1-sr2
 * at Hard, plus one open and one held-back question at Easy and at Medium.
 */
function smallPile(): Question[] {
  const pile: Question[] = [];
  for (const [category, letter] of [['History', 'h'], ['Science', 's']] as Array<[Category, string]>) {
    for (let i = 1; i <= 4; i++) pile.push(question(`${letter}${i}`, category, 'hard'));
    for (let i = 1; i <= 2; i++) pile.push(question(`${letter}r${i}`, category, 'hard', true));
    for (const difficulty of ['easy', 'medium'] as Difficulty[]) {
      pile.push(question(`${letter}-${difficulty}`, category, difficulty));
      pile.push(question(`${letter}r-${difficulty}`, category, difficulty, true));
    }
  }
  return pile;
}

/** A deck whose players heard these questions in earlier games: a bigger number is more recent. */
function deckWhere(heard: Record<string, number>, seed = 1): QuestionDeck {
  return new QuestionDeck(smallPile(), seededRandom(seed), (id) => heard[id] ?? null);
}

describe('dealing questions the players have not heard', () => {
  it('deals a question nobody playing has heard, whatever the luck of the draw', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const deck = deckWhere({ h1: 1, h2: 2, h4: 3 }, seed);
      expect(deck.deal('History', 'hard').id).toBe('h3');
    }
  });

  it('borrows a new held-back question before repeating one, but never for the reviewer', () => {
    const allOpenHeard = { h1: 1, h2: 2, h3: 3, h4: 4 };
    for (let seed = 1; seed <= 20; seed++) {
      expect(['hr1', 'hr2']).toContain(deckWhere(allOpenHeard, seed).deal('History', 'hard').id);
    }
    // The reviewer has heard both held-back questions; the four open ones are new to the table,
    // but the reviewer read them when reviewing. The older held-back one comes back.
    for (let seed = 1; seed <= 20; seed++) {
      expect(deckWhere({ hr1: 5, hr2: 2 }, seed).deal('History', 'hard', true).id).toBe('hr2');
    }
  });

  it('brings back the question heard longest ago once the category has nothing new, and stays in the category', () => {
    const deck = deckWhere({ h1: 14, h2: 11, h3: 13, h4: 12, hr1: 16, hr2: 15 });
    // Science still has new Hard questions, but the wheel said History.
    expect(deck.deal('History', 'hard').id).toBe('h2');
    expect(deck.deal('History', 'hard').id).toBe('h4');
    expect(deck.deal('History', 'hard').id).toBe('h3');
    expect(deck.deal('History', 'hard').id).toBe('h1');
    // Every open one has now been asked in this game: the held-back ones follow, oldest first.
    expect(deck.deal('History', 'hard').id).toBe('hr2');
    expect(deck.deal('History', 'hard').id).toBe('hr1');
  });

  it('changes category only when the whole category has been asked in this game at that difficulty', () => {
    const deck = deckWhere({});
    const first = Array.from({ length: 6 }, () => deck.deal('History', 'hard'));
    expect(first.map((q) => q.category)).toEqual(Array(6).fill('History'));
    expect(first.slice(0, 4).every((q) => !q.reserved)).toBe(true);
    expect(new Set(first.map((q) => q.id)).size).toBe(6);
    const seventh = deck.deal('History', 'hard');
    expect(seventh).toMatchObject({ category: 'Science', difficulty: 'hard', reserved: false });
  });

  it('moves the reviewer to another category rather than give them a question they reviewed', () => {
    const deck = deckWhere({});
    expect([deck.deal('History', 'hard', true).id, deck.deal('History', 'hard', true).id].sort()).toEqual(['hr1', 'hr2']);
    expect(deck.deal('History', 'hard', true)).toMatchObject({ category: 'Science', reserved: true });
    expect(deck.deal('History', 'hard', true)).toMatchObject({ category: 'Science', reserved: true });
    // Only now, with every held-back Hard question asked in this game, does an open one come.
    expect(deck.deal('History', 'hard', true)).toMatchObject({ category: 'History', reserved: false });
  });

  it('never deals a skipped question again, in this game or the next', () => {
    const deck = deckWhere({ h1: 1 });
    deck.skip('h2');
    const asked = [deck.deal('History', 'hard').id, deck.deal('History', 'hard').id];
    expect(asked.sort()).toEqual(['h3', 'h4']);
    deck.reset();
    for (let i = 0; i < 12; i++) expect(deck.deal('History', 'hard').id).not.toBe('h2');
  });

  it('says a category is out of new questions once any difficulty has been heard in full', () => {
    expect(deckWhere({}).hasAllDifficulties('History')).toBe(true);
    expect(deckWhere({ 'h-easy': 1 }).hasAllDifficulties('History')).toBe(false);
    expect(deckWhere({ 'h-easy': 1 }).hasAllDifficulties('Science')).toBe(true);
    // The held-back set is counted on its own, for the reviewer.
    expect(deckWhere({ 'h-easy': 1 }).hasAllDifficulties('History', true)).toBe(true);
    expect(deckWhere({ hr1: 1, hr2: 2 }).hasAllDifficulties('History', true)).toBe(false);
    expect(deckWhere({ h1: 1, h2: 2, h3: 3 }).hasAllDifficulties('History')).toBe(true);
  });

  it('with nothing heard before, asks every question once before repeating any', () => {
    const deck = deckWhere({});
    const pile = smallPile();
    const hard = pile.filter((q) => q.difficulty === 'hard');
    const dealt = hard.map(() => deck.deal('History', 'hard').id);
    expect(new Set(dealt).size).toBe(hard.length);
    // The next one has to be a repeat, and stays at Hard.
    expect(deck.deal('History', 'hard').difficulty).toBe('hard');
  });
});
