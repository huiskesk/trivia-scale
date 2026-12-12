// While a question is live, every phone but the reader's shows who is answering and which block
// is at stake. The question itself is only ever on the reader's phone.

import { difficultyLabel } from '../../../shared/config';
import type { PhoneView } from '../../../shared/types';
import { Icon } from '../icons';
import { Clock, findPlayer, Name, roman } from '../ui';
import { blockAtStake, StakeBlock, Watching } from './parts';

export function Listening({ view, clockOffset }: { view: PhoneView; clockOffset: number }) {
  const me = view.me!;
  const turn = view.turn!;
  const player = findPlayer(view, turn.playerId);
  const reader = findPlayer(view, turn.readerId);
  const challenge = turn.challenge;
  const target = findPlayer(view, challenge?.targetId);
  const block = blockAtStake(view);
  const timeUp = view.phase === 'ruling';
  const challengeTitle = (
    <p className="challenge-title">
      <Icon name="swords" /> Challenge{turn.playerId === me.id && '!'}
    </p>
  );
  const waitingForRuling = (
    <>
      Waiting for <Name player={reader} />
      's ruling…
    </>
  );
  // In a challenge, the block is in someone's tower already, so it says whose.
  const owner = challenge?.targetId === me.id ? 'Your' : target ? `${target.name}'s` : 'Their';
  const stake = block && (
    <StakeBlock
      block={block}
      note={challenge ? `${owner} block · ${difficultyLabel(block.difficulty)} · +${block.size}` : undefined}
    />
  );

  // The player who is up: listen, then answer before the clock runs out.
  if (turn.playerId === me.id) {
    return (
      <div className="center-stack live">
        {challenge ? challengeTitle : <p className="kicker">Your question</p>}
        {stake}
        {timeUp ? (
          <>
            <h1>Time's up!</h1>
            <p className="muted">{waitingForRuling}</p>
          </>
        ) : (
          <>
            <h1>
              Listen to <Name player={reader} />, then answer out loud!
            </h1>
            <Clock deadline={turn.deadline} clockOffset={clockOffset} totalSeconds={view.rules.answerSeconds} className="clock-phone" />
          </>
        )}
      </div>
    );
  }

  // The player whose block is at stake in a challenge.
  if (challenge && challenge.targetId === me.id) {
    return (
      <Watching view={view} className="live">
        {challengeTitle}
        <h1>
          <Name player={player} /> is challenging for your {challenge.block.category} block!
        </h1>
        {stake}
        <p>{timeUp ? waitingForRuling : 'If they get it right, they take it.'}</p>
      </Watching>
    );
  }

  // Everyone else listens in.
  return (
    <Watching view={view} className="live">
      {challenge ? challengeTitle : <p className="kicker">Turn {roman(turn.number)}</p>}
      <h1>
        {challenge ? (
          <>
            <Name player={player} /> challenges <Name player={target} /> for a block
          </>
        ) : timeUp ? (
          waitingForRuling
        ) : (
          <>
            <Name player={reader} /> is reading <Name player={player} />
            's question.
          </>
        )}
      </h1>
      {stake}
      <p className="muted">{challenge && timeUp ? waitingForRuling : 'Listen in!'}</p>
    </Watching>
  );
}
