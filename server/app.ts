// The game server: serves the web pages and runs the game over Socket.IO.
// Phones and the TV never talk to each other; everything passes through here.

import express from 'express';
import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, type Socket } from 'socket.io';
import { DIFFICULTIES, isCategory, type Settings } from '../shared/config';
import type { ClientToServerEvents, Ruling, ServerToClientEvents } from '../shared/types';
import { loadFamily } from './family';
import { Game } from './game';
import { loadQuestions } from './questions';
import { hostView, phoneView } from './views';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RULINGS: readonly Ruling[] = ['correct', 'wrong', 'skip'];

interface SocketData {
  role: 'host' | 'phone' | null;
  /** The seat this phone holds, if any. */
  seatId: string | null;
}
type InterServerEvents = Record<string, never>;
type GameServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

export interface ServerOptions {
  port?: number;
  /** Serve the front end through Vite's dev server, which reloads on every edit. */
  dev?: boolean;
  /** Set to false to run only the game (the tests do this). */
  serveFrontEnd?: boolean;
  questionsFile?: string;
  familyFile?: string;
  settings?: Partial<Settings>;
  quiet?: boolean;
}

export interface RunningServer {
  port: number;
  lanOrigin: string | null;
  game: Game;
  close: () => Promise<void>;
}

export async function startServer(options: ServerOptions = {}): Promise<RunningServer> {
  const log = options.quiet ? () => {} : (message: string) => console.log(`[game] ${message}`);
  const questions = loadQuestions(options.questionsFile ?? path.join(ROOT, 'data/questions.json'));
  const family = loadFamily(options.familyFile ?? path.join(ROOT, 'data/family.json'));

  const app = express();
  const httpServer = createServer(app);
  const io: GameServer = new Server(httpServer);
  let lanOrigin: string | null = null;

  const game = new Game({
    questions,
    family: family.names,
    reviewer: family.reviewer,
    settings: options.settings,
    log,
    onChange: () => broadcast(),
  });

  app.get('/healthz', (_req, res) => {
    res.type('text').send('ok');
  });
  if (options.serveFrontEnd !== false) await addFrontEnd(app, httpServer, options.dev ?? false);

  // ----- Screens -----

  /** Which socket holds each seat. */
  const seatSockets = new Map<string, string>();

  function sockets(): GameSocket[] {
    return [...io.of('/').sockets.values()];
  }

  function sendView(socket: GameSocket): void {
    if (socket.data.role === 'host') socket.emit('view', hostView(game, lanOrigin));
    else if (socket.data.role === 'phone') socket.emit('view', phoneView(game, socket.data.seatId));
  }

  /** Send every screen its own view of the game. */
  function broadcast(): void {
    forgetMissingSeats();
    for (const socket of sockets()) sendView(socket);
  }

  /** Seats can disappear (a player left, or was gone from the lobby too long): unlink their phones. */
  function forgetMissingSeats(): void {
    for (const [seatId, socketId] of seatSockets) {
      if (game.seatById(seatId)) continue;
      seatSockets.delete(seatId);
      const holder = io.of('/').sockets.get(socketId);
      if (holder?.data.seatId === seatId) holder.data.seatId = null;
    }
  }

  /** The TV, or a phone that holds a seat. Either can start a game or end one. */
  function canRunTheGame(socket: GameSocket): boolean {
    return socket.data.role === 'host' || (socket.data.role === 'phone' && game.seatById(socket.data.seatId) !== null);
  }

  /** Put a phone in a seat. Any other phone holding that seat goes back to the name picker. */
  function takeSeat(socket: GameSocket, seatId: string): void {
    const seat = game.seatById(seatId);
    if (!seat) return;
    if (socket.data.seatId && socket.data.seatId !== seatId) releaseSeat(socket);

    const previousSocketId = seatSockets.get(seatId);
    if (previousSocketId && previousSocketId !== socket.id) {
      const previous = io.of('/').sockets.get(previousSocketId);
      if (previous) {
        previous.data.seatId = null;
        previous.emit('kicked', { message: `${seat.name} was picked on another phone.` });
      }
    }
    seatSockets.set(seatId, socket.id);
    socket.data.seatId = seatId;
    game.setConnected(seatId, true);
    socket.emit('seat', { token: seat.token });
  }

  function releaseSeat(socket: GameSocket): void {
    const seatId = socket.data.seatId;
    if (!seatId) return;
    socket.data.seatId = null;
    if (seatSockets.get(seatId) === socket.id) {
      seatSockets.delete(seatId);
      game.setConnected(seatId, false);
    }
  }

  io.on('connection', (socket: GameSocket) => {
    socket.data.role = null;
    socket.data.seatId = null;

    /** Runs a handler so that a mistake in it can never crash the server. */
    const safely = (event: string, handler: () => void) => {
      try {
        handler();
      } catch (error) {
        console.error(`Error while handling "${event}":`, error);
        socket.emit('notice', { message: 'Something went wrong on the game server.' });
      }
    };
    const report = (outcome: { ok: true } | { ok: false; error: string }) => {
      if (!outcome.ok) socket.emit('notice', { message: outcome.error });
    };

    // Every screen says hello when it connects, and again after reconnecting.
    socket.on('hello', (message) =>
      safely('hello', () => {
        if (message?.role === 'host') {
          socket.data.role = 'host';
          sendView(socket);
          return;
        }
        socket.data.role = 'phone';
        // A page that is still open gets its seat back after a dropped connection: it sends the
        // token it was given. A page that was just opened has none, so it starts on the name
        // screen, even on a phone that has played before. Nothing joins a game by itself.
        const seat = game.seatByToken(typeof message?.token === 'string' ? message.token : null);
        if (seat) takeSeat(socket, seat.id);
        broadcast();
      }),
    );

    socket.on('join', (message, reply) =>
      safely('join', () => {
        const respond = typeof reply === 'function' ? reply : () => {};
        if (socket.data.role !== 'phone') return respond({ ok: false, reason: 'bad-name' });

        const outcome = game.join(message?.name);
        if (!outcome.ok) return respond({ ok: false, reason: outcome.reason });

        const { seat, existing } = outcome;
        if (existing) {
          if (seat.id === socket.data.seatId) return respond({ ok: true });
          // Taking a seat that another phone is using needs a second tap to confirm.
          if (seat.connected && message?.force !== true) return respond({ ok: false, reason: 'confirm' });
          game.renewToken(seat);
          log(`${seat.name} moved to another phone`);
        }
        takeSeat(socket, seat.id);
        respond({ ok: true });
        broadcast();
      }),
    );

    // In the lobby the seat is given up. During a game the phone keeps its seat but sits out,
    // so it can show "You left the game" with a button to rejoin.
    socket.on('leave', () =>
      safely('leave', () => {
        const seatId = socket.data.seatId;
        if (!seatId) return;
        report(game.leave(seatId));
        broadcast();
      }),
    );

    socket.on('rejoin', () =>
      safely('rejoin', () => {
        if (!socket.data.seatId) return;
        report(game.rejoin(socket.data.seatId));
        broadcast();
      }),
    );

    socket.on('start', () =>
      safely('start', () => {
        if (!canRunTheGame(socket)) return;
        report(game.start());
        broadcast();
      }),
    );

    socket.on('spin', (strength) =>
      safely('spin', () => {
        if (!socket.data.seatId) return;
        report(game.spin(socket.data.seatId, strength));
        broadcast();
      }),
    );

    socket.on('challenge', (message) =>
      safely('challenge', () => {
        if (!socket.data.seatId || typeof message !== 'object' || message === null) return;
        report(game.challenge(socket.data.seatId, message.targetId, message.blockId));
        broadcast();
      }),
    );

    socket.on('pickCategory', (category) =>
      safely('pickCategory', () => {
        if (!socket.data.seatId || !isCategory(category)) return;
        report(game.pickCategory(socket.data.seatId, category));
        broadcast();
      }),
    );

    socket.on('vote', (category) =>
      safely('vote', () => {
        if (!socket.data.seatId || !isCategory(category)) return;
        report(game.vote(socket.data.seatId, category));
        broadcast();
      }),
    );

    socket.on('chooseDifficulty', (difficulty) =>
      safely('chooseDifficulty', () => {
        if (!socket.data.seatId || !DIFFICULTIES.includes(difficulty)) return;
        report(game.chooseDifficulty(socket.data.seatId, difficulty));
        broadcast();
      }),
    );

    socket.on('rule', (ruling) =>
      safely('rule', () => {
        if (!socket.data.seatId || !RULINGS.includes(ruling)) return;
        report(game.rule(socket.data.seatId, ruling));
        broadcast();
      }),
    );

    socket.on('backToLobby', () =>
      safely('backToLobby', () => {
        if (!canRunTheGame(socket) || game.phase === 'lobby') return;
        const seat = game.seatById(socket.data.seatId);
        log(`${seat ? seat.name : 'The TV'} ended the game`);
        game.backToLobby();
        broadcast();
      }),
    );

    // Only the TV can take a player out. In the lobby the seat is given up. During a game the
    // player sits out, as if they had left, so the game can go on; they can come back.
    socket.on('removePlayer', (seatId) =>
      safely('removePlayer', () => {
        if (socket.data.role !== 'host' || typeof seatId !== 'string') return;
        if (!game.seatById(seatId)) return;
        const phone = io.of('/').sockets.get(seatSockets.get(seatId) ?? '');
        report(game.remove(seatId));
        // The seat is gone (in the lobby, or because too few players were left to carry on):
        // its phone goes back to the name screen and is told why.
        if (!game.seatById(seatId)) phone?.emit('kicked', { message: 'You were removed from the game at the TV. You can join again.' });
        broadcast();
      }),
    );

    // Only the TV can change the length of a game, and only before it starts.
    socket.on('setGameLength', (steps) =>
      safely('setGameLength', () => {
        if (socket.data.role !== 'host') return;
        report(game.setGameLength(steps));
        broadcast();
      }),
    );

    // Only the TV can put a mistake right: change the reader's last call, or take a block off a
    // tower or add one. A change that leaves a tower at the top ends the game; one that leaves a
    // finished game without a tower at the top lets it go on.
    socket.on('changeLastCall', (message) =>
      safely('changeLastCall', () => {
        if (socket.data.role !== 'host') return;
        report(game.changeLastCall(message?.turn, message?.to));
        broadcast();
      }),
    );

    socket.on('removeBlock', (message) =>
      safely('removeBlock', () => {
        if (socket.data.role !== 'host') return;
        report(game.removeBlock(message?.playerId, message?.blockId));
        broadcast();
      }),
    );

    socket.on('addBlock', (message) =>
      safely('addBlock', () => {
        if (socket.data.role !== 'host') return;
        report(game.addBlock(message?.playerId, message?.category, message?.difficulty));
        broadcast();
      }),
    );

    socket.on('disconnect', () =>
      safely('disconnect', () => {
        releaseSeat(socket);
        broadcast();
      }),
    );
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(options.port ?? 3000, '0.0.0.0', () => resolve());
  });
  const port = (httpServer.address() as AddressInfo).port;
  lanOrigin = findLanOrigin(port);

  return {
    port,
    lanOrigin,
    game,
    close: () =>
      new Promise<void>((resolve) => {
        game.dispose();
        io.close(() => resolve());
      }),
  };
}

/** Serves the web pages: /host for the TV, /play for phones, / for a simple start page. */
async function addFrontEnd(app: express.Express, httpServer: HttpServer, dev: boolean): Promise<void> {
  if (dev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      configFile: path.join(ROOT, 'vite.config.ts'),
      server: { middlewareMode: true, hmr: { server: httpServer } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    return;
  }

  const dist = path.join(ROOT, 'dist');
  const indexHtml = path.join(dist, 'index.html');
  app.use(express.static(dist, { index: false }));
  // Every page address loads the same app, which picks the screen from the address.
  app.use((req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || path.extname(req.path)) return next();
    if (!existsSync(indexHtml)) {
      res.status(503).type('text').send('The web pages have not been built yet. Run "npm start" (or "npm run build").');
      return;
    }
    res.sendFile(indexHtml);
  });
}

/** The address phones on the same Wi-Fi can use, e.g. http://192.168.1.20:3000. */
function findLanOrigin(port: number): string | null {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses ?? []) {
      const isIPv4 = address.family === 'IPv4' || (address.family as unknown) === 4;
      if (isIPv4 && !address.internal) return `http://${address.address}:${port}`;
    }
  }
  return null;
}
