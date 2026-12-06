// Runs the real game server and connects to it the way the TV and phones do.

import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '../server/app';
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
  server = await startServer({ port: 0, serveFrontEnd: false, quiet: true, settings: { revealSeconds: 0.02 } });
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
}

function openHost(url: string): Host {
  const host: Host = { socket: open(url), view: null };
  host.socket.on('connect', () => host.socket.emit('hello', { role: 'host' }));
  host.socket.on('view', (view) => {
    host.view = view as HostView;
  });
  return host;
}

interface Phone {
  socket: Client;
  view: PhoneView | null;
  token: string | null;
  kicked: string | null;
  /** Set if this phone was ever sent a question card while it was not the reader. */
  sawSomeoneElsesCard: boolean;
}

function openPhone(url: string, tokens: { token: string | null; weakToken: string | null } = { token: null, weakToken: null }): Phone {
  const phone: Phone = { socket: open(url), view: null, token: null, kicked: null, sawSomeoneElsesCard: false };
  phone.socket.on('connect', () => phone.socket.emit('hello', { role: 'phone', ...tokens }));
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
  return phone;
}

function join(phone: Phone, name: string, force = false): Promise<JoinResult> {
  return new Promise((resolve) => phone.socket.emit('join', { name, force }, resolve));
}

/** Makes a phone play its part on every turn: pick Hard when it is up, tap Correct when it reads. */
function autoPlay(phone: Phone): void {
  const done = new Set<string>();
  phone.socket.on('view', (view) => {
    const { phase, turn, me, card } = view as PhoneView;
    if (!turn || !me) return;
    const key = `${phase}:${turn.number}`;
    if (done.has(key)) return;
    if (phase === 'difficulty' && turn.playerId === me.id) {
      done.add(key);
      phone.socket.emit('chooseDifficulty', 'hard');
    } else if (phase === 'answer' && card) {
      done.add(key);
      phone.socket.emit('rule', 'correct');
    }
  });
}

describe('the game server', () => {
  it('plays a whole game to the top step with a TV and three phones', async () => {
    const url = await startTestServer();
    const host = openHost(url);
    const phones = [openPhone(url), openPhone(url), openPhone(url)];
    await waitFor(() => host.view !== null && phones.every((phone) => phone.view !== null), 'the screens to connect');
    expect(phones[0].view!.names.map((choice) => choice.name)).toContain('Kevin');

    const names = ['Kevin', 'Player 2', 'Player 3'];
    for (const [index, name] of names.entries()) {
      expect(await join(phones[index], name)).toEqual({ ok: true });
    }
    await waitFor(() => host.view!.players.length === 3 && host.view!.canStart, 'three players in the lobby');
    expect(host.view!.players.every((player) => player.connected)).toBe(true);

    phones.forEach(autoPlay);
    host.socket.emit('start');
    await waitFor(() => host.view?.phase === 'finished', 'the game to finish', 8000);

    const view = host.view!;
    const winner = view.players.find((player) => player.id === view.winnerId)!;
    expect(winner.step).toBe(8);
    // Everyone answers Hard correctly, so the first player reaches the top on their third turn: turn 7.
    expect(view.turn!.number).toBe(7);
    expect(view.turn!.answer).not.toBeNull();
    expect(phones.some((phone) => phone.sawSomeoneElsesCard)).toBe(false);

    host.socket.emit('backToLobby');
    await waitFor(() => host.view?.phase === 'lobby', 'the lobby');
    expect(host.view!.players).toHaveLength(3);
  });

  it('lets a dropped phone take its seat back with the token it kept', async () => {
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

    // The same browser tab comes back with its token.
    const back = openPhone(url, { token, weakToken: token });
    await waitFor(() => back.view?.me?.name === 'Kevin', 'Kevin to be back');
    await waitFor(() => host.view?.players[0]?.connected === true, 'the TV to show Kevin online');

    // Another tab in the same browser shares the browser's token, but can't take a seat that is in use.
    const otherTab = openPhone(url, { token: null, weakToken: token });
    await waitFor(() => otherTab.view !== null, 'the other tab to connect');
    expect(otherTab.view!.me).toBeNull();

    // Picking a name that is in use needs a confirmation; confirming moves the seat.
    expect(await join(otherTab, 'kevin')).toEqual({ ok: false, reason: 'confirm' });
    expect(await join(otherTab, 'kevin', true)).toEqual({ ok: true });
    await waitFor(() => back.kicked !== null, 'the old phone to be told');
    await waitFor(() => otherTab.view?.me?.name === 'Kevin' && back.view?.me === null, 'the seat to move');

    // The old token no longer works.
    const stale = openPhone(url, { token, weakToken: null });
    await waitFor(() => stale.view !== null, 'the stale phone to connect');
    expect(stale.view!.me).toBeNull();
  });

  it('lets a player rejoin mid-game by scanning again and picking their name', async () => {
    const url = await startTestServer();
    const host = openHost(url);
    const phones = [openPhone(url), openPhone(url), openPhone(url)];
    await waitFor(() => phones.every((phone) => phone.view !== null), 'the phones to connect');
    for (const [index, name] of ['Kevin', 'Player 2', 'Player 3'].entries()) await join(phones[index], name);
    await waitFor(() => host.view?.canStart === true, 'the lobby to fill');
    host.socket.emit('start');
    await waitFor(() => host.view?.phase === 'difficulty', 'the first turn');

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
    expect(fresh.view!.phase).toBe('difficulty');
    expect(fresh.view!.turn!.playerId).toBe(upId);
    fresh.socket.emit('chooseDifficulty', 'easy');
    await waitFor(() => host.view?.phase === 'answer', 'the game to carry on');
  });
});
