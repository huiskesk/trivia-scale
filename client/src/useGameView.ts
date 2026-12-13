import { useEffect, useRef, useState } from 'react';
import type { HelloMessage, HostView, PhoneView } from '../../shared/types';
import { addMeasurement, clockOffsetFrom } from './serverClock';
import { socket } from './socket';

export interface Connection<V> {
  /** The latest view the server sent, or null before the first one arrives. */
  view: V | null;
  connected: boolean;
  /** Add this to Date.now() to get the server's clock, so every countdown agrees. */
  clockOffset: number;
}

/**
 * Connects to the game server and keeps the latest view it sends.
 * `hello` is called on every connect and reconnect, so a reloaded or dropped screen picks up where it was.
 */
export function useGameView<V extends HostView | PhoneView>(hello: () => HelloMessage): Connection<V> {
  const [state, setState] = useState<Connection<V>>({ view: null, connected: false, clockOffset: 0 });
  /** Recent measurements of the server's clock against ours: see serverClock.ts. */
  const measurements = useRef<number[]>([]);

  useEffect(() => {
    const onConnect = () => {
      setState((current) => ({ ...current, connected: true }));
      socket.emit('hello', hello());
    };
    const onDisconnect = () => setState((current) => ({ ...current, connected: false }));
    const onView = (view: HostView | PhoneView) => {
      measurements.current = addMeasurement(measurements.current, view.serverNow - Date.now());
      setState({ view: view as V, connected: true, clockOffset: clockOffsetFrom(measurements.current) });
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('view', onView);
    if (socket.connected) onConnect();
    else socket.connect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('view', onView);
    };
  }, [hello]);

  return state;
}
