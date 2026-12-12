// The two choices a phone can be asked to make in a turn: a category (on Player's Choice, or as
// a vote on Family's Choice) and a difficulty.

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { DIFFICULTIES, difficultyLabel, stepsLabel, type Category, type Difficulty } from '../../../shared/config';
import type { PhoneView } from '../../../shared/types';
import { Icon } from '../icons';
import { socket } from '../socket';
import { CATEGORY_ICONS, CategoryName, categoryStyle, cx, findPlayer, marbleStyle, Name } from '../ui';
import { keepScreenAwake } from '../wakeLock';

/** Buttons for the categories, each in its own color: for Player's Choice, or for a vote on Family's Choice. */
export function CategoryPicker(props: {
  options: Category[];
  /** The choice the server has recorded, if any. */
  picked?: Category | null;
  /** Lock the buttons after a tap (for a choice that can't be changed). */
  lock?: boolean;
  onPick: (category: Category) => void;
  children: ReactNode;
}) {
  const [tapped, setTapped] = useState<Category | null>(null);
  const chosen = props.picked ?? tapped;

  // If nothing happened after a tap (a lost message), let the player tap again.
  useEffect(() => {
    if (!tapped || !props.lock) return;
    const timer = window.setTimeout(() => setTapped(null), 4000);
    return () => window.clearTimeout(timer);
  }, [tapped, props.lock]);

  return (
    <div className="choose">
      {props.children}
      <div className={cx('category-buttons', chosen && 'has-pick')}>
        {props.options.map((category) => (
          <button
            key={category}
            className={cx('category-button', chosen === category && 'is-picked')}
            style={{ ...categoryStyle(category), ...marbleStyle(category) }}
            disabled={Boolean(props.lock && tapped)}
            onClick={() => {
              keepScreenAwake();
              setTapped(category);
              props.onPick(category);
            }}
          >
            <span className="category-icon">
              <Icon name={CATEGORY_ICONS[category]} />
            </span>
            <span>{category}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The difficulty buttons are drawn as the blocks they would win: Easy is one step tall, Medium two
 * and Hard three, in the category's color. Each says where the tower would get to.
 */
export function ChooseDifficulty({ view }: { view: PhoneView }) {
  const turn = view.turn!;
  const reader = findPlayer(view, turn.readerId);
  const myStep = findPlayer(view, view.me?.id)?.step ?? 0;
  const { trackLength, stepsFor } = view.rules;
  const [chosen, setChosen] = useState<Difficulty | null>(null);

  // If nothing happened after a tap (a lost message), let the player tap again.
  useEffect(() => {
    if (!chosen) return;
    const timer = window.setTimeout(() => setChosen(null), 4000);
    return () => window.clearTimeout(timer);
  }, [chosen]);

  const choose = (difficulty: Difficulty) => {
    keepScreenAwake();
    setChosen(difficulty);
    socket.emit('chooseDifficulty', difficulty);
  };

  return (
    <div className="choose">
      <p className="kicker center">Your turn!</p>
      {turn.category && (
        <div className="category-pill" style={categoryStyle(turn.category)}>
          <CategoryName category={turn.category} />
        </div>
      )}
      <h2 className="center">How hard?</h2>
      <div className="difficulty-blocks" style={turn.category ? categoryStyle(turn.category) : undefined}>
        {DIFFICULTIES.map((difficulty) => {
          const size = stepsFor[difficulty];
          const landing = myStep + size;
          return (
            <button
              key={difficulty}
              className={cx('block', 'difficulty-block', `d-${difficulty}`, chosen === difficulty && 'is-chosen')}
              style={{ ...marbleStyle(difficulty), '--size': size } as CSSProperties}
              disabled={chosen !== null}
              onClick={() => choose(difficulty)}
            >
              {/* A little stack of squares, one for each step the block is tall. */}
              <span className="size-pips" aria-hidden="true">
                {Array.from({ length: size }, (_, index) => (
                  <i key={index} />
                ))}
              </span>
              <span className="difficulty-name">
                {difficultyLabel(difficulty)} <small>· {stepsLabel(size)}</small>
              </span>
              <span className="difficulty-landing">{landing >= trackLength ? 'to the top!' : `to ${landing}`}</span>
            </button>
          );
        })}
      </div>
      <p className="muted center">
        <Name player={reader} /> will read your question.
      </p>
    </div>
  );
}
