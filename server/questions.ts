// Loads the question file and deals questions during a game.

import { readFileSync } from 'node:fs';
import { CATEGORIES, DIFFICULTIES, type Category, type Difficulty } from '../shared/config';
import type { Question } from '../shared/types';

export function loadQuestions(file: string): Question[] {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`Could not read questions from ${file}: ${(error as Error).message}`);
  }
  return validateQuestions(data);
}

/** Checks the questions match the Question format, and explains any problem it finds. */
export function validateQuestions(data: unknown): Question[] {
  if (!Array.isArray(data)) throw new Error('The questions file must hold a list (a JSON array) of questions.');

  const problems: string[] = [];
  const seenIds = new Set<string>();
  const questions: Question[] = [];

  data.forEach((raw, index) => {
    const where = `question #${index + 1}`;
    if (typeof raw !== 'object' || raw === null) {
      problems.push(`${where} is not an object`);
      return;
    }
    const item = raw as Record<string, unknown>;
    const text = (key: string) => (typeof item[key] === 'string' ? (item[key] as string).trim() : '');

    const id = text('id');
    if (!id) problems.push(`${where} has no id`);
    else if (seenIds.has(id)) problems.push(`${where} repeats the id "${id}"`);
    seenIds.add(id);

    const category = text('category');
    if (!(CATEGORIES as readonly string[]).includes(category)) {
      problems.push(`${id || where} has an unknown category "${category}"`);
    }
    const difficulty = text('difficulty');
    if (!(DIFFICULTIES as readonly string[]).includes(difficulty)) {
      problems.push(`${id || where} has an unknown difficulty "${difficulty}" (use easy, medium or hard)`);
    }
    if (!text('question')) problems.push(`${id || where} has no question text`);
    if (!text('answer')) problems.push(`${id || where} has no answer`);

    const accepted = Array.isArray(item.accepted)
      ? item.accepted.filter((a): a is string => typeof a === 'string' && a.trim() !== '').map((a) => a.trim())
      : [];

    questions.push({
      id,
      category: category as Category,
      difficulty: difficulty as Difficulty,
      era: text('era'),
      question: text('question'),
      answer: text('answer'),
      accepted,
      pronunciation: text('pronunciation'),
      source: text('source'),
      reviewed_by: text('reviewed_by'),
      status: text('status'),
      reserved: item.reserved === true,
    });
  });

  if (problems.length > 0) {
    throw new Error(`The questions file has problems:\n- ${problems.join('\n- ')}`);
  }
  for (const difficulty of DIFFICULTIES) {
    if (!questions.some((q) => q.difficulty === difficulty)) {
      throw new Error(`The questions file needs at least one ${difficulty} question.`);
    }
  }
  return questions;
}

/**
 * Deals the questions. Nobody is asked a question they have heard while the category still has a
 * new one at that level. A question asked in a game is not asked again in that game, and the
 * game tells the deck, through `lastHeard`, which questions the players heard in earlier games.
 * Once a category has nothing new, the question heard longest ago comes back first.
 * A skipped question is set aside until the server restarts.
 *
 * The questions come in two sets. The reserved set is held back from the reviewer, who is named
 * in data/family.json: their turns draw from it and everyone else's draw from the rest.
 */
export class QuestionDeck {
  /** Asked in this game. */
  private readonly used = new Set<string>();
  private readonly skipped = new Set<string>();

  constructor(
    private readonly questions: Question[],
    private readonly random: () => number,
    /**
     * How recently anyone now playing heard this question, or null if none of them has.
     * A bigger number is more recent. Left out, the deck only knows about the current game.
     */
    private readonly lastHeard: (id: string) => number | null = () => null,
  ) {}

  /** Start a new game. Questions the players heard in earlier games still count as heard. */
  reset(): void {
    this.used.clear();
  }

  /** Throw out a bad question (the reader tapped Skip). */
  skip(id: string): void {
    this.skipped.add(id);
    this.used.add(id);
  }

  /** True if the category still has a new question at every difficulty, in the reserved set or the rest. */
  hasAllDifficulties(category: Category, reserved = false): boolean {
    return DIFFICULTIES.every((difficulty) =>
      this.questions.some(
        (q) => q.reserved === reserved && q.category === category && q.difficulty === difficulty && this.isNew(q),
      ),
    );
  }

  /**
   * Deals a question in this category at this difficulty: from the reserved set for the reviewer,
   * from the rest for everyone else. The first of these that exists wins:
   *
   * 1. A question nobody playing has heard.
   * 2. For everyone but the reviewer: a new question borrowed from the reserved set.
   * 3. The question heard longest ago, as long as it was not in this game.
   *
   * The category only changes once its questions at this difficulty (for the reviewer: its
   * reserved ones) have all been asked in this game. The reviewer gets a question from outside
   * the reserved set only once every reserved question at this difficulty has been.
   */
  deal(category: Category, difficulty: Difficulty, reserved = false): Question {
    type Test = (q: Question) => boolean;
    const notSkipped: Test = (q) => !this.skipped.has(q.id);
    const unused: Test = (q) => notSkipped(q) && !this.used.has(q.id);
    const isNew: Test = (q) => this.isNew(q);
    const ours: Test = (q) => q.reserved === reserved;
    const level: Test = (q) => q.difficulty === difficulty;
    const here: Test = (q) => level(q) && q.category === category;

    const tiers: Test[] = [
      (q) => isNew(q) && ours(q) && here(q),
      // Borrowing is one-way. The reviewer has read every question outside the reserved set.
      ...(reserved ? [] : [(q: Question) => isNew(q) && here(q)]),
      (q) => unused(q) && ours(q) && here(q),
      // All of this category's reserved questions at this difficulty were asked in this game:
      // the reviewer changes category rather than take a question they have reviewed.
      ...(reserved ? [(q: Question) => unused(q) && ours(q) && level(q)] : []),
      (q) => unused(q) && here(q),
      (q) => unused(q) && ours(q) && level(q),
      (q) => unused(q) && level(q),
      // Every question at this difficulty has been asked in this game.
      (q) => notSkipped(q) && ours(q) && here(q),
      (q) => notSkipped(q) && here(q),
      (q) => notSkipped(q) && level(q),
      notSkipped,
      () => true,
    ];
    for (const tier of tiers) {
      const pool = this.questions.filter(tier);
      if (pool.length > 0) {
        const question = this.heardLongestAgo(pool);
        this.used.add(question.id);
        return question;
      }
    }
    throw new Error('There are no questions to deal.');
  }

  /** New: not asked in this game, not skipped, and never heard by anyone now playing. */
  private isNew(question: Question): boolean {
    return !this.used.has(question.id) && !this.skipped.has(question.id) && this.lastHeard(question.id) === null;
  }

  /** A question nobody playing has heard, or else the one heard longest ago. Ties are drawn at random. */
  private heardLongestAgo(pool: Question[]): Question {
    const NEVER = -Infinity;
    let oldest = Infinity;
    let candidates: Question[] = [];
    for (const question of pool) {
      const heard = this.lastHeard(question.id) ?? NEVER;
      if (heard < oldest) {
        oldest = heard;
        candidates = [question];
      } else if (heard === oldest) {
        candidates.push(question);
      }
    }
    return candidates[Math.floor(this.random() * candidates.length)];
  }
}
