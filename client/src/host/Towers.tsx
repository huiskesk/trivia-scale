// The towers on the left side of the TV. Each player has a lane, in turn order, and every right
// answer adds a block of marble to their tower: 1, 2 or 3 steps tall for easy, medium or hard, in
// the color of its category. The player's token stands on top. The first tower to reach the gold
// cornice wins, and its token is crowned with laurel.
//
// Blocks move by themselves: a new block falls from above, a block won in a challenge flies
// from one tower to the other, and the blocks above a gap drop down to close it.

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type RefObject } from 'react';
import type { PublicView } from '../../../shared/types';
import { Icon } from '../icons';
import { Avatar, BlockView, categoryStyle, cx, initials, Pips, playerStyle, roman } from '../ui';

type Tag = 'away' | 'offline' | 'winner' | 'up' | 'defends' | 'reads';

/** What is happening to the towers right now. It sets how the pieces move. */
type Moment = 'steal' | 'gain' | 'miss' | 'calm';

export function Towers({ view }: { view: PublicView }) {
  const { phase, players, turn, winnerId, rules } = view;
  const steps = rules.trackLength;
  // The winning block can stick out past the top, and the token stands above that.
  const headroom = Math.max(...Object.values(rules.stepsFor)) - 1;
  const rows = steps + headroom + 2.2;
  const marks = initials(players.map((player) => player.name));
  const playing = phase !== 'lobby' && phase !== 'finished';
  const questionLive = phase === 'answer' || phase === 'ruling';
  const challenge = turn?.challenge ?? null;
  const tickEvery = steps > 10 ? 4 : 2;
  const ticks = Array.from({ length: Math.floor((steps - 1) / tickEvery) }, (_, index) => (index + 1) * tickEvery);

  const right = phase === 'reveal' && turn?.result === 'correct';
  const wrong = phase === 'reveal' && turn?.result === 'wrong';
  const moment: Moment = right ? (challenge ? 'steal' : 'gain') : wrong ? 'miss' : 'calm';

  const rootRef = useRef<HTMLDivElement>(null);
  const piece = useMovingPieces(rootRef, moment);

  return (
    <div
      ref={rootRef}
      className="towers"
      data-moment={moment}
      style={{ '--steps': steps, '--rows': rows, '--tick': tickEvery } as CSSProperties}
    >
      <div className="scale" aria-hidden="true">
        <div className="scale-stack">
          {ticks.map((step) => (
            <span key={step} className="tick" style={{ '--step': step } as CSSProperties}>
              {roman(step)}
            </span>
          ))}
          <span className="tick is-top" style={{ '--step': steps } as CSSProperties}>
            Top
          </span>
        </div>
      </div>

      <ol className="lanes">
        {players.length === 0 && <li className="lanes-empty">Players appear here as they join.</li>}

        {players.map((player, index) => {
          const isUp = playing && player.id === turn?.playerId;
          const reads = playing && player.id === turn?.readerId;
          const isWinner = player.id === winnerId;
          const defends = playing && challenge?.targetId === player.id;
          let tag: Tag | null = null;
          if (player.away) tag = 'away';
          else if (!player.connected) tag = 'offline';
          else if (isWinner) tag = 'winner';
          else if (isUp) tag = 'up';
          else if (defends) tag = 'defends';
          else if (reads) tag = 'reads';

          // The block this turn is played for, drawn as an outline on top of the tower with the
          // token standing on it. A right answer drops the real block into it; a wrong one breaks it.
          const size = challenge ? challenge.block.size : turn?.difficulty ? rules.stepsFor[turn.difficulty] : 0;
          const ghost =
            isUp && turn?.category && size > 0 && (questionLive || right || wrong)
              ? { category: turn.category, state: right ? 'won' : wrong ? 'missed' : 'live' }
              : null;
          // Where the outline's bottom edge is, in steps, once it no longer holds the token up.
          const ghostAt = right ? player.step - size : player.step;
          const lost = defends && right ? challenge!.block.size : 0;

          return (
            <li
              key={player.id}
              className={cx(
                'lane',
                isUp && 'is-up',
                isWinner && 'is-winner',
                isUp && right && 'is-gaining',
                defends && questionLive && 'is-defending',
                !player.connected && 'is-offline',
                player.away && 'is-away',
              )}
              style={playerStyle(player.color)}
            >
              <div className="lane-stack">
                <div className="lane-rail" />
                <div className="tower">
                  {player.blocks.map((block) => {
                    const atStake = questionLive && challenge?.block.id === block.id;
                    const kept = wrong && challenge?.block.id === block.id;
                    const fresh = right && turn?.block?.id === block.id;
                    return (
                      <BlockView
                        key={block.id}
                        block={block}
                        blockRef={piece(block.id, player.id)}
                        className={cx(atStake && 'is-at-stake', kept && 'is-kept', fresh && 'is-fresh')}
                      >
                        {fresh && <span className="block-gain">+{block.size}</span>}
                        {kept && <Icon name="shield" className="block-shield" />}
                      </BlockView>
                    );
                  })}
                  {ghost && (
                    <div
                      key={`ghost-${turn!.number}`}
                      className={cx('tower-ghost', `is-${ghost.state}`)}
                      style={{ ...categoryStyle(ghost.category), '--size': size, '--at': ghostAt } as CSSProperties}
                    >
                      {ghost.state === 'missed' ? <Icon name="cross" /> : `+${size}`}
                    </div>
                  )}
                  <div ref={piece(`token:${player.id}`, player.id)} className={cx('tower-top', lost > 0 && 'has-loss')}>
                    <Avatar player={player} mark={marks[index]} />
                    {isWinner ? (
                      <Icon name="laurel" className="tower-crown" />
                    ) : (
                      player.step > 0 && <span className="tower-count">{player.step}</span>
                    )}
                    {lost > 0 && <span className="tower-loss">−{lost}</span>}
                  </div>
                </div>
              </div>

              <div className="lane-foot">
                <span className="lane-name" style={{ '--word': widestWord(player.name).toFixed(2) } as CSSProperties}>
                  {player.name}
                </span>
                <span className={cx('lane-tag', tag && `tag-${tag}`)}>{tag ?? ''}</span>
                {phase !== 'lobby' && <Pips left={player.challengesLeft} total={rules.challengesPerGame} />}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** A piece that moves (a block or a token), and whose tower it is in. */
interface Piece {
  node: HTMLElement;
  owner: string;
}

/** Where a piece sits, measured from the corner of the towers, and whose tower it was in. */
interface Place {
  x: number;
  y: number;
  owner: string;
}

/**
 * Animates blocks and tokens whenever they change place. It remembers where each one was drawn
 * last; after every update it looks again, and anything that has moved slides from its old spot
 * to its new one. A block seen for the first time falls in from above.
 *
 * Returns a function that gives each piece a `ref` under its own id.
 */
function useMovingPieces(rootRef: RefObject<HTMLDivElement | null>, moment: Moment) {
  const pieces = useRef(new Map<string, Piece>());
  const places = useRef(new Map<string, Place>());
  /** False until the towers have been drawn once: nothing animates on the first paint. */
  const settled = useRef(false);

  const measure = (): Map<string, Place> => {
    const found = new Map<string, Place>();
    const root = rootRef.current;
    if (root) for (const [id, { node, owner }] of pieces.current) found.set(id, { ...placeOf(node, root), owner });
    return found;
  };

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const next = measure();
    if (settled.current && !prefersLessMotion()) {
      for (const [id, place] of next) {
        const { node } = pieces.current.get(id)!;
        if (!node.animate) continue;
        const before = places.current.get(id);
        if (!before) {
          if (!id.startsWith('token:')) dropIn(node, place);
        } else if (before.owner !== place.owner) {
          fly(node, before, place, root);
        } else if (Math.abs(before.x - place.x) > 1 || Math.abs(before.y - place.y) > 1) {
          // Pieces that drop into a gap wait for the block below them to lift away first.
          const wait = place.y > before.y ? (moment === 'steal' ? 900 : 220) : 0;
          slide(node, before, place, wait);
        }
      }
    }
    places.current = next;
    settled.current = true;
  });

  // When the window changes size everything shifts at once: remember the new places without animating.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      places.current = measure();
    });
    observer.observe(root);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (id: string, owner: string) => (node: HTMLElement | null) => {
    if (!node) return;
    pieces.current.set(id, { node, owner });
    // When the piece leaves the page, forget it (unless it has already been drawn again elsewhere).
    return () => {
      if (pieces.current.get(id)?.node === node) pieces.current.delete(id);
    };
  };
}

/** Where a piece sits in the layout, ignoring any animation that is moving it right now. */
function placeOf(node: HTMLElement, root: HTMLElement): { x: number; y: number } {
  let x = 0;
  let y = 0;
  let current: HTMLElement | null = node;
  while (current && current !== root) {
    x += current.offsetLeft;
    y += current.offsetTop;
    current = current.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

const prefersLessMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** How long a new block takes to land, and a flying one to arrive. The CSS uses the same times for what happens on landing. */
const DROP = { delay: 450, duration: 950, lands: 0.6 };
const FLIGHT = { delay: 500, duration: 1700, lands: 0.88 };

/** A new block appears at the top of the towers, falls, lands with a squash, and settles. */
function dropIn(node: HTMLElement, place: Place): void {
  const height = node.offsetHeight;
  const fall = place.y;
  node.animate(
    [
      { transform: `translateY(${-fall}px)`, opacity: 0, easing: 'cubic-bezier(0.55, 0, 1, 0.55)' },
      { opacity: 1, offset: 0.16 },
      { transform: 'translateY(0) scale(1.07, 0.78)', offset: DROP.lands, easing: 'ease-out' },
      { transform: `translateY(${-height * 0.16}px) scale(0.98, 1.05)`, offset: 0.76, easing: 'ease-in' },
      { transform: 'translateY(0) scale(1.03, 0.94)', offset: 0.9 },
      { transform: 'none' },
    ],
    { duration: DROP.duration, delay: DROP.delay, fill: 'backwards' },
  );
}

/** A piece slides to a new place in its own tower, with a small bounce at the end. */
function slide(node: HTMLElement, from: Place, to: Place, wait: number): void {
  node.animate([{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` }, { transform: 'none' }], {
    duration: 620,
    delay: wait,
    fill: 'backwards',
    easing: 'cubic-bezier(0.3, 1.45, 0.5, 1)',
  });
}

/** A block won from another tower lifts off, flies over in an arc, and lands on its new tower. */
function fly(node: HTMLElement, from: Place, to: Place, root: HTMLElement): void {
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  // The top of the arc: above both ends, but never above the top of the towers.
  const peak = Math.max(0, Math.min(from.y, to.y) - root.offsetHeight * 0.2) - to.y;
  const tilt = dx > 0 ? -10 : 10;
  node.style.zIndex = '6';
  const flight = node.animate(
    [
      { transform: `translate(${dx}px, ${dy}px)`, easing: 'ease-out' },
      { transform: `translate(${dx}px, ${dy}px) scale(1.22)`, offset: 0.2, easing: 'cubic-bezier(0.4, 0, 0.3, 1)' },
      { transform: `translate(${dx * 0.5}px, ${peak}px) scale(1.3) rotate(${tilt}deg)`, offset: 0.58, easing: 'ease-in' },
      { transform: 'translate(0, 0) scale(1.08, 0.86)', offset: FLIGHT.lands, easing: 'ease-out' },
      { transform: 'none' },
    ],
    { duration: FLIGHT.duration, delay: FLIGHT.delay, fill: 'backwards' },
  );
  flight.onfinish = flight.oncancel = () => {
    node.style.zIndex = '';
  };
}

// How wide each letter is in the typeface of the names (EB Garamond, bold), in hundredths of the type size:
// a to z, then A to Z. Measured from the font, so a name of narrow letters (Illi) can be set larger than one of wide ones (Mom).
const LOWER_WIDTHS = [44, 52, 41, 54, 42, 33, 50, 56, 30, 27, 55, 29, 81, 57, 50, 55, 54, 41, 36, 38, 55, 48, 75, 51, 48, 44];
const UPPER_WIDTHS = [72, 63, 71, 77, 58, 55, 72, 80, 36, 37, 76, 59, 92, 81, 78, 61, 78, 76, 49, 70, 75, 71, 102, 75, 65, 60];

/** How wide a word is, measured in times the type size ("Grandma" is about 3.9). */
function wordWidth(word: string): number {
  let hundredths = 0;
  // Accents are split off first (é becomes e plus an accent), so that only the letter itself is counted.
  for (const letter of word.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) {
    const code = letter.charCodeAt(0);
    if (code >= 97 && code <= 122) hundredths += LOWER_WIDTHS[code - 97];
    else if (code >= 65 && code <= 90) hundredths += UPPER_WIDTHS[code - 65];
    else if (code >= 48 && code <= 57) hundredths += 53;
    else if ("-'’.".includes(letter)) hundredths += 32;
    // Anything else (a letter from another alphabet, an emoji) is counted as a wide capital, to be safe.
    else hundredths += 100;
  }
  return hundredths / 100;
}

/** The width of the widest word of a name, so CSS can shrink long names to fit their lane. */
function widestWord(name: string): number {
  // A little is added for rounding. Very short names count as wider than they are, so they do not grow huge.
  return Math.max(2.2, ...name.split(/\s+/).map((word) => wordWidth(word) * 1.03));
}
