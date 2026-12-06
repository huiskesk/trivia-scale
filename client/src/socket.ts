import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/types';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** The page's one connection to the game server. Socket.IO reconnects it by itself after a drop. */
export const socket: GameSocket = io({ autoConnect: false });
