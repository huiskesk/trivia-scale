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
 * Deals questions for one game. A question asked in a game is not asked again in
 * that game, and a skipped question is set aside until the server restarts.
 *
 * The questions come in two sets. The reserved set is held back from the reviewer, who is named
 * in data/family.json: their turns draw from it and everyone else's draw from the rest. Each set
 * is used up before a turn borrows from the other.
 */
export class QuestionDeck {
  private readonly used = new Set<string>();
  private readonly skipped = new Set<string>();

  constructor(
    private readonly questions: Question[],
    private readonly random: () => number,
  ) {}

  /** Start a new game: every question that was not skipped can be asked again. */
  reset(): void {
    this.used.clear();
  }

  /** Throw out a bad question (the reader tapped Skip). */
  skip(id: string): void {
    this.skipped.add(id);
    this.used.add(id);
  }

  /** True if the category still has a fresh question at every difficulty, in the reserved set or the rest. */
  hasAllDifficulties(category: Category, reserved = false): boolean {
    return DIFFICULTIES.every((difficulty) =>
      this.questions.some(
        (q) => q.reserved === reserved && q.category === category && q.difficulty === difficulty && this.isFresh(q),
      ),
    );
  }

  /**
   * Deals a question of the wanted difficulty, from the reserved set for the reviewer or from the
   * rest for everyone else. It keeps to the category when it can. If that category has run out,
   * it takes a fresh question from another category, then borrows from the other set, and only
   * repeats a question when the difficulty has run out completely.
   */
  deal(category: Category, difficulty: Difficulty, reserved = false): Question {
    const notSkipped = (q: Question) => !this.skipped.has(q.id);
    const fresh = (q: Question) => this.isFresh(q);
    const ours = (q: Question) => q.reserved === reserved;
    const tiers: Array<(q: Question) => boolean> = [
      (q) => fresh(q) && ours(q) && q.category === category && q.difficulty === difficulty,
      (q) => fresh(q) && ours(q) && q.difficulty === difficulty,
      (q) => fresh(q) && q.category === category && q.difficulty === difficulty,
      (q) => fresh(q) && q.difficulty === difficulty,
      (q) => notSkipped(q) && ours(q) && q.category === category && q.difficulty === difficulty,
      (q) => notSkipped(q) && q.category === category && q.difficulty === difficulty,
      (q) => notSkipped(q) && q.difficulty === difficulty,
      (q) => notSkipped(q),
      () => true,
    ];
    for (const tier of tiers) {
      const pool = this.questions.filter(tier);
      if (pool.length > 0) {
        const question = pool[Math.floor(this.random() * pool.length)];
        this.used.add(question.id);
        return question;
      }
    }
    throw new Error('There are no questions to deal.');
  }

  private isFresh(question: Question): boolean {
    return !this.used.has(question.id) && !this.skipped.has(question.id);
  }
}
