// The climb on the left side of the TV. Each player has their own lane, in turn order,
// from Start at the bottom to the Top. A token with the player's initials climbs the lane
// over a bar of their color, so the leader is easy to spot from across the room.
// Tokens never share a spot, so nobody's token hides anyone else's.

import type { CSSProperties } from 'react';
import type { Difficulty } from '../../../shared/config';
import type { Phase, PlayerInfo, TurnInfo } from '../../../shared/types';
import { cx, playerStyle } from '../ui';

interface ClimbProps {
  phase: Phase;
  players: PlayerInfo[];
  turn: TurnInfo | null;
  winnerId: string | null;
  trackLength: number;
  stepsFor: Record<Difficulty, number>;
}

type Tag = 'away' | 'offline' | 'winner' | 'up' | 'reads';

export function Climb({ phase, players, turn, winnerId, trackLength, stepsFor }: ClimbProps) {
  const rows = trackLength + 1;
  const marks = initials(players.map((player) => player.name));
  const playing = phase !== 'lobby' && phase !== 'finished';
  const questionLive = phase === 'answer' || phase === 'ruling';
  const stepsTopDown = Array.from({ length: rows }, (_, index) => trackLength - index);

  return (
    <div className="climb" style={{ '--rows': rows } as CSSProperties}>
      <div className="climb-scale" aria-hidden="true">
        <div className="climb-scale-steps">
          {stepsTopDown.map((step) => (
            <span
              key={step}
              className={cx('climb-label', step === trackLength && 'is-top')}
              style={{ '--step': step } as CSSProperties}
            >
              {step === 0 ? 'Start' : step === trackLength ? 'Top' : step}
            </span>
          ))}
        </div>
        <div className="lane-footer" />
      </div>

      <ol className="climb-lanes">
        {players.length === 0 && <li className="climb-empty">Players appear here as they join.</li>}

        {players.map((player, index) => {
          const isUp = playing && player.id === turn?.playerId;
          const reads = playing && player.id === turn?.readerId;
          const isWinner = player.id === winnerId;
          // While a question is live, a dashed ring shows where a right answer takes the player.
          const target =
            isUp && questionLive && turn?.difficulty
              ? Math.min(trackLength, player.step + stepsFor[turn.difficulty])
              : null;
          const missed = isUp && phase === 'reveal' && turn?.result === 'wrong';
          let tag: Tag | null = null;
          if (player.away) tag = 'away';
          else if (!player.connected) tag = 'offline';
          else if (isWinner) tag = 'winner';
          else if (isUp) tag = 'up';
          else if (reads) tag = 'reads';

          return (
            <li
              key={player.id}
              className={cx(
                'lane',
                isUp && 'is-up',
                isWinner && 'is-winner',
                !player.connected && 'is-offline',
                player.away && 'is-away',
              )}
              style={{ ...playerStyle(player.color), '--step': player.step } as CSSProperties}
            >
              <div className="lane-track">
                <div className="lane-summit" />
                <div className="lane-fill" />
                {target !== null && (
                  <div className="lane-goal" style={{ '--target': target } as CSSProperties}>
                    <div className="lane-reach" />
                    <div className="lane-target">{target === trackLength ? 'Top' : `+${target - player.step}`}</div>
                  </div>
                )}
                <div className={cx('lane-token', missed && 'is-missed')} title={player.name}>
                  {marks[index]}
                  {isWinner && (
                    <span className="lane-crown" aria-hidden="true">
                      👑
                    </span>
                  )}
                </div>
              </div>
              <div className="lane-footer">
                <span className="lane-name" style={{ '--word': longestWord(player.name) } as CSSProperties}>
                  {player.name}
                </span>
                {tag && <span className={`lane-tag tag-${tag}`}>{tag}</span>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * One or two letters for each token: "Kevin" → K, "Grandma Jo" → GJ, "Player 2" → P2.
 * When two one-word names start with the same letter, both get two letters: Ke, Ka.
 */
export function initials(names: string[]): string[] {
  const words = names.map((name) => name.trim().split(/\s+/).filter(Boolean));
  const firstLetter = (word: string | undefined) => (word ? Array.from(word)[0].toUpperCase() : '?');
  const short = words.map((parts) =>
    parts.length > 1 ? firstLetter(parts[0]) + firstLetter(parts[parts.length - 1]) : firstLetter(parts[0]),
  );
  return short.map((mark, index) => {
    const clashes = short.some((other, otherIndex) => otherIndex !== index && other === mark);
    if (!clashes || words[index].length !== 1) return mark;
    const letters = Array.from(words[index][0]);
    return letters[0].toUpperCase() + (letters[1] ?? '').toLowerCase();
  });
}

/** Letters in the longest word of a name, so CSS can shrink long names to fit their lane. */
function longestWord(name: string): number {
  return Math.max(4, ...name.split(/\s+/).map((word) => Array.from(word).length));
}
