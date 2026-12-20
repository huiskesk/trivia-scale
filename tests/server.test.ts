// Runs the real game server and connects to it the way the TV and phones do.

import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '../server/app';
import type { Category } from '../shared/config';
import type { ClientToServerEvents, HostView, JoinResult, PhoneView, ServerToClientEvents } from '../shared/types';
import { waitFor } from './helpers';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let server: RunningServer | null = null;
const clients: Client[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) client.close();
  await server?.close();
  server = null;
});

async function startTestServer(): Promise<string> {
  server = await startServer({
    port: 0,
    serveFrontEnd: false,
    quiet: true,
    settings: { spinSeconds: 0.01, landedSeconds: 0.01, voteSeconds: 0.5, revealSeconds: 0.02 },
  });
  return `http://127.0.0.1:${server.port}`;
}

function open(url: string): Client {
  const socket: Client = connect(url, { transports: ['websocket'], forceNew: true, reconnection: false });
  clients.push(socket);
  return socket;
}

interface Host {
  socket: Client;
  view: HostView | null;
  /** The last "that didn't work" message the server sent the TV. */
  notice: string | null;
}

function openHost(url: string): Host {
  const host: Host = { socket: open(url), view: null, notice: null };
  host.socket.on('connect', () => host.socket.emit('hello', { role: 'host' }));
  host.socket.on('view', (view) => {
    host.view = view as HostView;
  });
  host.socket.on('notice', ({ message }) => {
    host.notice = message;
  });
  return host;
}

interface Phone {
  socket: Client;
  view: PhoneView | null;
  token: string | null;
  kicked: string | null;
  /** The last "that didn't work" message the server sent this phone. */
  notice: string | null;
  /** Set if this phone was ever sent a question card while it was not the reader. */
  sawSomeoneElsesCard: boolean;
}

/**
 * Opens a phone page. `hello` is what the page says when it connects: a page that has been open
 * all along sends the token it was given, and a page that was just opened has none.
 * `weakToken` is what older versions of the page also sent: a copy kept in the browser.
 */
function openPhone(url: string, hello: { token: string | null; weakToken?: string | null } = { token: null }): Phone {
  const phone: Phone = { socket: open(url), view: null, token: null, kicked: null, notice: null, sawSomeoneElsesCard: false };
  phone.socket.on('connect', () => phone.socket.emit('hello', { role: 'phone', ...hello }));
  phone.socket.on('view', (view) => {
    const phoneView = view as PhoneView;
    phone.view = phoneView;
    if (phoneView.card && phoneView.turn?.readerId !== phoneView.me?.id) phone.sawSomeoneElsesCard = true;
  });
  phone.socket.on('seat', ({ token }) => {
    phone.token = token;
  });
  phone.socket.on('kicked', ({ message }) => {
    phone.kicked = message;
  });
  phone.socket.on('notice', ({ message }) => {
    phone.notice = message;
  });
  return phone;
}

function join(phone: Phone, name: string, force = false): Promise<JoinResult> {
  return new Promise((resolve) => phone.socket.emit('join', { name, force }, resolve));
}

/**
 * Makes a phone play its part on every turn: spin, pick the first category offered,
 * pick Hard when it is up, vote for the first category, and tap Correct when it reads.
 * With `varied`, it picks and votes for a different category each turn instead of the first.
 */
function autoPlay(phone: Phone, varied = false): void {
  const choose = (options: Category[], turnNumber: number) => options[varied ? turnNumber % options.length : 0];
  const done = new Set<string>();
  phone.socket.on('view', (view) => {
    const { phase, turn, me, card } = view as PhoneView;
    if (phase === 'lobby') done.clear(); // turn numbers start over in the next game
    if (!turn || !me) return;
    const key = `${phase}:${turn.number}`;
    if (done.has(key)) return;
    const isUp = turn.playerId === me.id;
    if (phase === 'spin' && isUp) {
      done.add(key);
      phone.socket.emit('spin', 0.7);
    } else if (phase === 'choose' && isUp) {
      done.add(key);
      phone.socket.emit('pickCategory', choose(turn.options, turn.number));
    } else if (phase === 'vote' && turn.vote?.voterIds.includes(me.id)) {
      done.add(key);
      phone.socket.emit('vote', choose(turn.options, turn.number));
    } else if (phase === 'difficulty' && isUp) {
      done.add(key);
      phone.socket.emit('chooseDifficulty', 'hard');
    } else if (phase === 'answer' && card) {
      done.add(key);
      phone.socket.emit('rule', 'correct');
    }
  });
}

/** Opens a TV and phones, and seats a player on each phone. */
async function seatPlayers(url: string, names: string[]): Promise<{ host: Host; phones: Phone[] }> {
  const host = openHost(url);
  const phones = names.map(() => openPhone(url));
  await waitFor(() => host.view !== null && phones.every((phone) => phone.view !== null), 'the screens to connect');
  for (const [index, name] of names.entries()) {
    expect(await join(phones[index], name)).toEqual({ ok: true });
  }
  await waitFor(() => host.view!.players.length === names.length, 'everyone in the lobby');
  return { host, phones };
}

function phoneOf(phones: Phone[], playerId: string): Phone {
  return phones.find((phone) => phone.view?.me?.id === playerId)!;
}

/**
 * Plays the turn that is waiting for a spin, tap by tap: the player spins and picks Hard, the
 * reader makes the call, and the reveal runs out. Returns the id of the player who was up.
 */
async function playTurnByHand(host: Host, phones: Phone[], ruling: 'correct' | 'wrong'): Promise<string> {
  const { number, playerId } = host.view!.turn!;
  phoneOf(phones, playerId).socket.emit('spin', 0.5);
  await waitFor(() => ['choose', 'vote', 'difficulty'].includes(host.view!.phase), 'the wheel to land');
  const landed = host.view!;
  if (landed.phase === 'choose') phoneOf(phones, playerId).socket.emit('pickCategory', landed.turn!.options[0]);
  if (landed.phase === 'vote') {
    for (const voterId of landed.turn!.vote!.voterIds) phoneOf(phones, voterId).socket.emit('vote', landed.turn!.options[0]);
  }
  await waitFor(() => host.view?.phase === 'difficulty', 'the difficulty pick');
  phoneOf(phones, playerId).socket.emit('chooseDifficulty', 'hard');
  await waitFor(() => host.view?.phase === 'answer', 'the question');
  phoneOf(phones, host.view!.turn!.readerId).socket.emit('rule', ruling);
  await waitFor(() => host.view?.phase === 'finished' || host.view?.turn?.number === number + 1, 'the turn to end');
  return playerId;
}

const pause = (ms = 50) => new Promise((resolve) => setTimeout(resolve, ms));

describe('the game server', () => {
  it('plays a whole game to the top step with a TV and three phones', async () => {
    const url = await startTestServer();
    const { host, phones } = await seatPlayers(url, ['Kevin', 'Ann', 'Ben']);
    expect(host.view!.canStart).toBe(true);
    expect(host.view!.players.every((player) => player.connected)).toBe(true);

    phones.forEach((phone) => autoPlay(phone));
    host.socket.emit('start');
    await waitFor(() => host.view?.phase === 'finished', 'the game to finish', 15000);

    const view = host.view!;
    const winner = view.players.find((player) => player.id === view.winnerId)!;
    // Everyone answers Hard correctly: a 3-step block a turn, so the first player's tower passes
    // the top (16) on their sixth turn, which is turn 16, and stands 18 tall.
    expect(winner.step).toBe(18);
    expect(winner.blocks.map((block) => block.size)).toEqual([3, 3, 3, 3, 3, 3]);
    expect(view.turn!.number).toBe(16);
    expect(view.turn!.answer).not.toBeNull();
    expect(phones.some((phone) => phone.sawSomeoneElsesCard)).toBe(false);

    host.socket.emit('backToLobby');
    await waitFor(() => host.view?.phase === 'lobby', 'the lobby');
    expect(host.view!.players).toHaveLength(3);
  });

  it('asks nothing in the next game that it asked in the last one', async () => {
    const url = await startTestServer();
    const { host, phones } = await seatPlayers(url, ['Ann', 'Ben', 'Cara']);
    phones.forEach((phone) => autoPlay(phone, true));
    for (let round = 1; round <= 2; round++) {
      host.socket.emit('start');
      await waitFor(() => host.view?.phase === 'finished', `game ${round} to finish`, 15000);
      host.socket.emit('backToLobby');
      await waitFor(() => host.view?.phase === 'lobby', 'the lobby');
    }

    // Each game is 16 Hard questions, as in the test above: 32 of the 100 Hard questions in all.
    const asked = server!.game.history.entries;
    expect(asked).toHaveLength(32);
    expect(new Set(asked.map((entry) => entry.id)).size).toBe(32);
    expect(new Set(asked.map((entry) => entry.game)).size).toBe(2);
    expect(asked.every((entry) => entry.result === 'correct' && entry.heardBy.length === 3)).toBe(true);
  });

  it('plays a challenge: a right answer moves the block from one tower to the other', async () => {
    const url = await startTestServer();
    const { host, phones } = await seatPlayers(url, ['Kevin', 'Ann', 'Ben']);
    host.socket.emit('start');
    await waitFor(() => host.view?.phase === 'spin', 'the first turn');

    // Turn 1: the first player wins a Hard block the usual way.
    const firstId = host.view!.turn!.playerId;
    phoneOf(phones, firstId).socket.emit('spin', 0.5);
    await waitFor(() => ['choose', 'vote', 'difficulty'].includes(host.view!.phase), 'the wheel to land');
    const landed = host.view!;
    if (landed.phase === 'choose') phoneOf(phones, firstId).socket.emit('pickCategory', landed.turn!.options[0]);
    if (landed.phase === 'vote') {
      for (const voterId of landed.turn!.vote!.voterIds) phoneOf(phones, voterId).socket.emit('vote', landed.turn!.options[0]);
    }
    await waitFor(() => host.view?.phase === 'difficulty', 'the difficulty pick');
    phoneOf(phones, firstId).socket.emit('chooseDifficulty', 'hard');
    await waitFor(() => host.view?.phase === 'answer', 'the question');
    phoneOf(phones, host.view!.turn!.readerId).socket.emit('rule', 'correct');
    await waitFor(() => host.view?.phase === 'spin' && host.view.turn?.number === 2, 'the second turn');

    const prize = host.view!.players.find((player) => player.id === firstId)!.blocks[0];
    expect(prize).toMatchObject({ difficulty: 'hard', size: 3, wonFrom: null });
    const challengerId = host.view!.turn!.playerId;
    const thirdId = host.view!.players.find((player) => player.id !== firstId && player.id !== challengerId)!.id;

    // It isn't the third player's turn, so their challenge is refused.
    phoneOf(phones, thirdId).socket.emit('challenge', { targetId: firstId, blockId: prize.id });
    await waitFor(() => phoneOf(phones, thirdId).notice !== null, 'the refusal');
    expect(phoneOf(phones, thirdId).notice).toBe('It is not your turn.');
    expect(host.view!.phase).toBe('spin');

    // The player who is up challenges for it instead of spinning.
    phoneOf(phones, challengerId).socket.emit('challenge', { targetId: firstId, blockId: prize.id });
    await waitFor(() => host.view?.phase === 'answer', 'the challenge question');
    const turn = host.view!.turn!;
    expect(turn.challenge).toMatchObject({ targetId: firstId, block: prize });
    expect(turn).toMatchObject({ category: prize.category, difficulty: 'hard', spin: null });
    // The first player would normally read, but their block is at stake, so the third player does.
    expect(turn.readerId).toBe(thirdId);
    await waitFor(() => phoneOf(phones, thirdId).view?.card != null, 'the reader to get the card');
    expect(phoneOf(phones, firstId).view!.card).toBeNull();
    expect(phoneOf(phones, challengerId).view!.card).toBeNull();

    phoneOf(phones, thirdId).socket.emit('rule', 'correct');
    const player = (id: string) => host.view!.players.find((candidate) => candidate.id === id)!;
    await waitFor(() => player(challengerId).blocks.length === 1, 'the block to move');
    expect(player(challengerId).blocks[0]).toEqual({ ...prize, wonFrom: firstId });
    expect(player(challengerId)).toMatchObject({ step: 3, challengesLeft: 0 });
    expect(player(firstId)).toMatchObject({ step: 0, blocks: [], challengesLeft: 1 });
    expect(phones.some((phone) => phone.sawSomeoneElsesCard)).toBe(false);
  });

  it('gives a seat back to the page that held it, and never seats a phone that just opened the page', async () => {
    const url = await startTestServer();
    const host = openHost(url);
    const first = openPhone(url);
    await waitFor(() => first.view !== null, 'the phone to connect');
    expect(await join(first, 'Kevin')).toEqual({ ok: true });
    await waitFor(() => first.token !== null && first.view?.me?.name === 'Kevin', 'Kevin to be seated');
    const token = first.token!;

    // The phone drops, and the TV shows it.
    first.socket.close();
    await waitFor(() => host.view?.players[0]?.connected === false, 'the TV to show Kevin offline');

    // The same phone opens the page afresh (a new scan of the code, a new tab, a reload). It has
    // played before, and older versions sent a copy of the token kept in the browser. Even so,
    // and although Kevin's seat is free to take, it starts on the name screen.
    const reopened = openPhone(url, { token: null, weakToken: token });
    await waitFor(() => reopened.view !== null, 'the reopened page to connect');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(reopened.view!.me).toBeNull();
    expect(reopened.token).toBeNull();
    expect(host.view!.players[0].connected).toBe(false);
    reopened.socket.close();

    // A page that stayed open reconnects with the token it was given, and is back in its seat.
    const back = openPhone(url, { token });
    await waitFor(() => back.view?.me?.name === 'Kevin', 'Kevin to be back');
    await waitFor(() => host.view?.players[0]?.connected === true, 'the TV to show Kevin online');

    // Picking a name that is in use needs a confirmation; confirming moves the seat.
    const other = openPhone(url);
    await waitFor(() => other.view !== null, 'the other phone to connect');
    expect(other.view!.me).toBeNull();
    expect(await join(other, 'kevin')).toEqual({ ok: false, reason: 'confirm' });
    expect(await join(other, 'kevin', true)).toEqual({ ok: true });
    await waitFor(() => back.kicked !== null, 'the old phone to be told');
    await waitFor(() => other.view?.me?.name === 'Kevin' && back.view?.me === null, 'the seat to move');

    // The old token no longer works.
    const stale = openPhone(url, { token });
    await waitFor(() => stale.view !== null, 'the stale phone to connect');
    expect(stale.view!.me).toBeNull();
  });

  it('lets a player rejoin mid-game by scanning again and picking their name', async () => {
    const url = await startTestServer();
    const { host, phones } = await seatPlayers(url, ['Kevin', 'Ann', 'Ben']);
    host.socket.emit('start');
    await waitFor(() => host.view?.phase === 'spin', 'the first turn');

    // The player who is up loses their phone.
    const upId = host.view!.turn!.playerId;
    const upName = host.view!.players.find((player) => player.id === upId)!.name;
    const upPhone = phones.find((phone) => phone.view?.me?.id === upId)!;
    upPhone.socket.close();
    await waitFor(() => host.view!.players.find((player) => player.id === upId)?.connected === false, 'the TV to show them offline');

    // A fresh phone sees only the seated names, and can't add a new one.
    const fresh = openPhone(url);
    await waitFor(() => fresh.view !== null, 'the new phone to connect');
    expect(fresh.view!.canJoin).toBe(false);
    expect(fresh.view!.names.find((choice) => choice.name === upName)?.status).toBe('offline');
    expect(await join(fresh, 'Somebody New')).toEqual({ ok: false, reason: 'closed' });

    // Picking their own name puts them straight back, and it's still their turn.
    expect(await join(fresh, upName)).toEqual({ ok: true });
    await waitFor(() => fresh.view?.me?.id === upId, 'them to be back in their seat');
    expect(fresh.view!.phase).toBe('spin');
    expect(fresh.view!.turn!.playerId).toBe(upId);
    fresh.socket.emit('spin', 1);
    await waitFor(() => host.view?.phase === 'spinning', 'the wheel to spin');
    expect(host.view!.turn!.spin).toMatchObject({ turns: 6, direction: 1 });
  });

  it('lets any player start a game, and end it for everyone', async () => {
    const url = await startTestServer();
    const { host, phones } = await seatPlayers(url, ['Kevin', 'Ann']);
    const watcher = openPhone(url); // a phone that has not picked a name
    await waitFor(() => phones[1].view?.canStart === true && watcher.view !== null, 'the phones to see the lobby');

    watcher.socket.emit('start');
    phones[1].socket.emit('spin', 1); // nothing to spin in the lobby
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(host.view!.phase).toBe('lobby');

    phones[1].socket.emit('start');
    await waitFor(() => host.view?.phase === 'spin', 'the game to start');
    phones[0].socket.emit('backToLobby');
    await waitFor(() => host.view?.phase === 'lobby', 'the game to end');
    expect(host.view!.players.map((player) => player.name).sort()).toEqual(['Ann', 'Kevin']);
  });

  it('lets a player leave mid-game and come back, keeping their place', async () => {
    const url = await startTestServer();
    const { host, phones } = await seatPlayers(url, ['Kevin', 'Ann', 'Ben']);
    host.socket.emit('start');
    await waitFor(() => host.view?.phase === 'spin', 'the first turn');

    // A player who is not up leaves: they keep their seat, but sit out.
    const turn = host.view!.turn!;
    const leaver = host.view!.players.find((player) => player.id !== turn.playerId && player.id !== turn.readerId)!;
    const leaverPhone = phoneOf(phones, leaver.id);
    leaverPhone.socket.emit('leave');
    await waitFor(() => host.view!.players.find((player) => player.id === leaver.id)?.away === true, 'the TV to show them away');
    expect(leaverPhone.view!.me?.id).toBe(leaver.id);

    leaverPhone.socket.emit('rejoin');
    await waitFor(() => host.view!.players.find((player) => player.id === leaver.id)?.away === false, 'them to be back');

    // When the player who is up leaves, the next player is up.
    phoneOf(phones, turn.playerId).socket.emit('leave');
    await waitFor(() => host.view!.turn!.number === 2, 'the next turn');
    expect(host.view!.turn!.playerId).not.toBe(turn.playerId);
  });

  it('lets the TV, and only the TV, remove a player from the lobby', async () => {
    const url = await startTestServer();
    const { host, phones } = await seatPlayers(url, ['Kevin', 'Ann', 'Ben']);
    const ann = host.view!.players.find((player) => player.name === 'Ann')!;

    // A phone can't remove anyone.
    phones[0].socket.emit('removePlayer', ann.id);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(host.view!.players.map((player) => player.name)).toEqual(['Kevin', 'Ann', 'Ben']);

    host.socket.emit('removePlayer', ann.id);
    await waitFor(() => host.view!.players.length === 2, 'Ann to be gone');
    expect(host.view!.players.map((player) => player.name)).toEqual(['Kevin', 'Ben']);
    // Ann's phone is told, and is back on the name screen. It can join again.
    await waitFor(() => phones[1].kicked !== null && phones[1].view?.me === null, "Ann's phone to be told");
    expect(phones[1].kicked).toMatch(/removed/);
    expect(await join(phones[1], 'Ann')).toEqual({ ok: true });
    await waitFor(() => host.view!.players.length === 3, 'Ann to be back');
  });

  it('lets the TV take out the player the game is waiting for, so the next player is up', async () => {
    const url = await startTestServer();
    const { host, phones } = await seatPlayers(url, ['Kevin', 'Ann', 'Ben']);
    host.socket.emit('start');
    await waitFor(() => host.view?.phase === 'spin', 'the first turn');

    // The player who is up has gone, phone and all. Nobody else can spin for them.
    const upId = host.view!.turn!.playerId;
    const upName = host.view!.players.find((player) => player.id === upId)!.name;
    phoneOf(phones, upId).socket.close();
    await waitFor(() => host.view!.players.find((player) => player.id === upId)?.connected === false, 'the TV to show them offline');
    expect(host.view!.turn).toMatchObject({ number: 1, playerId: upId });

    host.socket.emit('removePlayer', upId);
    await waitFor(() => host.view!.turn!.number === 2, 'the next turn');
    expect(host.view!.turn!.playerId).not.toBe(upId);
    expect(host.view!.players.find((player) => player.id === upId)).toMatchObject({ away: true });

    // They come back later on another phone: tapping their name puts them back in the game.
    const fresh = openPhone(url);
    await waitFor(() => fresh.view !== null, 'the new phone to connect');
    expect(fresh.view!.names.find((choice) => choice.name === upName)?.status).toBe('offline');
    expect(await join(fresh, upName)).toEqual({ ok: true });
    await waitFor(() => host.view!.players.find((player) => player.id === upId)?.away === false, 'them to be back in the game');
    expect(fresh.view!.me).toEqual({ id: upId, name: upName, removed: false });
  });

  it('tells a phone that is still connected that its player was taken out, and lets it rejoin', async () => {
    const url = await startTestServer();
    const { host, phones } = await seatPlayers(url, ['Kevin', 'Ann', 'Ben']);
    host.socket.emit('start');
    await waitFor(() => host.view?.phase === 'spin', 'the first turn');
    const turn = host.view!.turn!;
    const bystander = host.view!.players.find((player) => player.id !== turn.playerId && player.id !== turn.readerId)!;
    const phone = phoneOf(phones, bystander.id);

    host.socket.emit('removePlayer', bystander.id);
    await waitFor(() => phone.view?.me?.removed === true, 'the phone to be told');
    expect(phone.kicked).toBeNull(); // it keeps its seat, and sits out
    expect(phone.view!.players.find((player) => player.id === bystander.id)).toMatchObject({ away: true, connected: true });
    expect(host.view!.turn).toMatchObject({ number: 1, playerId: turn.playerId }); // the turn goes on

    phone.socket.emit('rejoin');
    await waitFor(() => phone.view?.me?.removed === false, 'the phone to be back in');
    expect(host.view!.players.find((player) => player.id === bystander.id)).toMatchObject({ away: false });
  });

  it('ends the game when the TV removes one of the last two players', async () => {
    const url = await startTestServer();
    const { host, phones } = await seatPlayers(url, ['Kevin', 'Ann']);
    host.socket.emit('start');
    await waitFor(() => host.view?.phase === 'spin', 'the first turn');
    const gone = host.view!.players[0];
    const gonePhone = phoneOf(phones, gone.id);

    host.socket.emit('removePlayer', gone.id);
    await waitFor(() => host.view?.phase === 'lobby', 'the game to end');
    expect(host.view!.players.map((player) => player.id)).toEqual([host.view!.players[0].id]);
    expect(host.view!.players[0].id).not.toBe(gone.id);
    // The removed player's seat is gone with the game: their phone is back on the name screen.
    await waitFor(() => gonePhone.kicked !== null && gonePhone.view?.me === null, 'the removed phone to be told');
  });

  it('lets the TV, and only the TV, pick the length of a game, and only before it starts', async () => {
    const url = await startTestServer();
    const { host, phones } = await seatPlayers(url, ['Kevin', 'Ann']);
    expect(host.view!.rules.trackLength).toBe(16);

    // A phone can't change it.
    phones[0].socket.emit('setGameLength', 10);
    await pause();
    expect(host.view!.rules.trackLength).toBe(16);

    host.socket.emit('setGameLength', 10);
    await waitFor(() => phones.every((phone) => phone.view?.rules.trackLength === 10), 'every phone to hear of it');
    expect(host.view!.rules.trackLength).toBe(10);
    // Only the lengths on offer are taken.
    host.socket.emit('setGameLength', 11);
    await waitFor(() => host.notice !== null, 'the refusal');
    expect(host.notice).toBe('A game can be 10, 12, 14, 16, 18, 20 steps long.');
    expect(host.view!.rules.trackLength).toBe(10);

    phones[1].socket.emit('start'); // a phone starts the game: it is played to the length the TV picked
    await waitFor(() => host.view?.phase === 'spin', 'the first turn');
    host.notice = null;
    host.socket.emit('setGameLength', 20);
    await waitFor(() => host.notice !== null, 'the refusal');
    expect(host.notice).toBe('The length of a game can only be changed before it starts.');
    expect(host.view!.rules.trackLength).toBe(10);

    // Hard answers are 3 steps each: the first player is over the top at 10 on their fourth turn.
    phones.forEach((phone) => autoPlay(phone));
    phoneOf(phones, host.view!.turn!.playerId).socket.emit('spin', 0.5);
    await waitFor(() => host.view?.phase === 'finished', 'the game to finish', 15000);
    const winner = host.view!.players.find((player) => player.id === host.view!.winnerId)!;
    expect(winner.step).toBe(12);
    expect(host.view!.turn!.number).toBe(7);

    // The length stays for the next game.
    host.socket.emit('backToLobby');
    await waitFor(() => host.view?.phase === 'lobby', 'the lobby');
    expect(host.view!.rules.trackLength).toBe(10);
  });

  it('lets the TV, and only the TV, change the last call and the towers', async () => {
    const url = await startTestServer();
    const { host, phones } = await seatPlayers(url, ['Kevin', 'Ann', 'Ben']);
    host.socket.emit('start');
    await waitFor(() => host.view?.phase === 'spin', 'the first turn');
    expect(host.view!.lastCall).toBeNull();
    const firstId = await playTurnByHand(host, phones, 'correct'); // the reader meant to tap Not quite
    const player = (id: string) => host.view!.players.find((candidate) => candidate.id === id)!;
    const [prize] = player(firstId).blocks;
    expect(prize).toMatchObject({ difficulty: 'hard', size: 3 });
    expect(host.view!.lastCall).toMatchObject({ turn: 1, playerId: firstId, result: 'correct', size: 3, targetId: null, changed: false });
    expect(phones.every((phone) => !('lastCall' in phone.view!))).toBe(true);
    const otherId = host.view!.players.find((candidate) => candidate.id !== firstId)!.id;

    // No phone can change a call or a tower, not even the reader's.
    for (const phone of phones) {
      phone.socket.emit('changeLastCall', { turn: 1, to: 'wrong' });
      phone.socket.emit('removeBlock', { playerId: firstId, blockId: prize.id });
      phone.socket.emit('addBlock', { playerId: otherId, category: 'Science', difficulty: 'hard' });
    }
    await pause();
    expect(player(firstId).blocks).toEqual([prize]);
    expect(player(otherId).blocks).toEqual([]);
    expect(host.view!.lastCall).toMatchObject({ result: 'correct', changed: false });

    // The TV can. Every screen sees the tower change, and the game carries on where it was.
    host.socket.emit('changeLastCall', { turn: 1, to: 'wrong' });
    await waitFor(() => phones.every((phone) => phone.view!.players.find((each) => each.id === firstId)!.step === 0), 'the block to come off');
    expect(player(firstId).blocks).toEqual([]);
    expect(host.view!.lastCall).toMatchObject({ turn: 1, result: 'wrong', changed: true });
    expect(host.view).toMatchObject({ phase: 'spin', turn: { number: 2 } });
    expect(server!.game.history.entries[0].result).toBe('wrong');

    host.socket.emit('addBlock', { playerId: otherId, category: 'Science', difficulty: 'medium' });
    await waitFor(() => player(otherId).step === 2, 'the block to be added');
    const [added] = player(otherId).blocks;
    expect(added).toMatchObject({ category: 'Science', difficulty: 'medium', size: 2, wonFrom: null });
    host.socket.emit('removeBlock', { playerId: otherId, blockId: added.id });
    await waitFor(() => player(otherId).step === 0, 'the block to come off');

    // A change that can't be made is explained, and a message that makes no sense does no harm.
    host.socket.emit('removeBlock', { playerId: otherId, blockId: added.id });
    await waitFor(() => host.notice !== null, 'the refusal');
    expect(host.notice).toMatch(/no longer in .*'s tower/);
    host.socket.emit('addBlock', null as never);
    host.socket.emit('removeBlock', undefined as never);
    host.socket.emit('changeLastCall', 'wrong' as never);
    host.socket.emit('addBlock', { playerId: otherId, category: 'History', difficulty: 'easy' });
    await waitFor(() => player(otherId).step === 1, 'the server to carry on');
    expect(host.view).toMatchObject({ phase: 'spin', turn: { number: 2 } });
  });

  it('ends the game when a fix at the TV takes a tower to the top, and carries on when the fix is undone', async () => {
    const url = await startTestServer();
    const { host, phones } = await seatPlayers(url, ['Kevin', 'Ann', 'Ben']);
    host.socket.emit('setGameLength', 12);
    await waitFor(() => host.view!.rules.trackLength === 12, 'the game length');
    host.socket.emit('start');
    await waitFor(() => host.view?.phase === 'spin', 'the first turn');
    const firstId = await playTurnByHand(host, phones, 'correct');
    const upId = host.view!.turn!.playerId;
    const player = (id: string) => host.view!.players.find((candidate) => candidate.id === id)!;

    // Three more Hard blocks put the first player's tower at 12: the top.
    for (let i = 0; i < 3; i++) host.socket.emit('addBlock', { playerId: firstId, category: 'History', difficulty: 'hard' });
    await waitFor(() => host.view?.phase === 'finished', 'the game to end');
    expect(host.view!.winnerId).toBe(firstId);
    expect(player(firstId).step).toBe(12);
    await waitFor(() => phones.every((phone) => phone.view?.phase === 'finished' && phone.view.winnerId === firstId), 'the phones to hear of it');

    // One of them comes off again: the game goes on, with the player whose turn was cut short.
    host.socket.emit('removeBlock', { playerId: firstId, blockId: player(firstId).blocks[3].id });
    await waitFor(() => host.view?.phase === 'spin', 'the game to go on');
    expect(host.view).toMatchObject({ winnerId: null, turn: { number: 3, playerId: upId } });
    expect(player(firstId).step).toBe(9);
    await playTurnByHand(host, phones, 'wrong');
    expect(host.view!.turn!.number).toBe(4);
  });
});
