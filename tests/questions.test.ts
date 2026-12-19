import { describe, expect, it } from 'vitest';
import { CATEGORIES, DIFFICULTIES } from '../shared/config';
import { validateQuestions } from '../server/questions';
import { questions } from './helpers';

describe('the question file', () => {
  it('has 600 questions: 20 for every category and difficulty', () => {
    expect(questions).toHaveLength(600);
    for (const category of CATEGORIES) {
      for (const difficulty of DIFFICULTIES) {
        const matching = questions.filter((q) => q.category === category && q.difficulty === difficulty);
        expect(matching, `${category} / ${difficulty}`).toHaveLength(20);
      }
    }
  });

  it('holds back 150 questions from the reviewer: 5 for every category and difficulty', () => {
    expect(questions.filter((q) => q.reserved)).toHaveLength(150);
    for (const category of CATEGORIES) {
      for (const difficulty of DIFFICULTIES) {
        const held = questions.filter((q) => q.reserved && q.category === category && q.difficulty === difficulty);
        expect(held, `${category} / ${difficulty}`).toHaveLength(5);
      }
    }
  });

  it('gives every question a unique id, an era, a question and an answer', () => {
    expect(new Set(questions.map((q) => q.id)).size).toBe(questions.length);
    for (const q of questions) {
      expect(q.id).toMatch(/^[a-z]+-[emh]-\d{4}$/);
      expect(q.id.split('-')[1]).toBe(q.difficulty[0]);
      expect(q.era, q.id).not.toBe('');
      expect(q.question, q.id).not.toBe('');
      expect(q.answer, q.id).not.toBe('');
      expect(q.source === '' || q.source.startsWith('http'), q.id).toBe(true);
      expect(q.status).toBe('unreviewed');
    }
  });

  it('stores the page that confirmed the answer for every question from the second 300 on', () => {
    const later = questions.filter((q) => Number(q.id.slice(-4)) > 10);
    expect(later).toHaveLength(300);
    for (const q of later) expect(q.source, q.id).toMatch(/^https:\/\//);
  });

  it('never repeats an answer', () => {
    const answers = questions.map((q) => q.answer.toLowerCase());
    expect(new Set(answers).size).toBe(answers.length);
  });
});

describe('checking a question file', () => {
  const good = {
    id: 'hist-m-0042',
    category: 'History',
    difficulty: 'medium',
    era: '1960s',
    question: 'Which U.S. president signed the Civil Rights Act of 1964?',
    answer: 'Lyndon B. Johnson',
    accepted: ['Johnson', 'LBJ'],
    pronunciation: '',
    source: '',
    reviewed_by: '',
    status: 'approved',
  };
  const easy = { ...good, id: 'x-e-0001', difficulty: 'easy' };
  const hard = { ...good, id: 'x-h-0001', difficulty: 'hard' };

  it('accepts the format from the design doc', () => {
    expect(validateQuestions([good, easy, hard])).toHaveLength(3);
  });

  it('explains what is wrong with a bad question', () => {
    const bad = { ...good, id: 'bad-1', category: 'Cooking', answer: '' };
    expect(() => validateQuestions([good, easy, hard, bad])).toThrow(/unknown category "Cooking"[\s\S]*has no answer/);
    expect(() => validateQuestions([good, easy, hard, { ...good }])).toThrow(/repeats the id/);
    expect(() => validateQuestions({ questions: [] })).toThrow(/must hold a list/);
  });
});
