import { useEffect, useRef, useState } from 'react';

interface UseLiveChannelOptions<T> {
  channel: 'admin' | 'podium' | 'quiz';
  messageType: string;
  enabled?: boolean;
  onMessage: (payload: T) => void;
}

export function useLiveChannel<T>({
  channel,
  messageType,
  enabled = true,
  onMessage,
}: UseLiveChannelOptions<T>): { connected: boolean } {
  const [connected, setConnected] = useState(false);
  const callbackRef = useRef(onMessage);

  useEffect(() => {
    callbackRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws?channel=${channel}`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (!cancelled) setConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          if (parsed && parsed.type === messageType) {
            callbackRef.current(parsed.payload as T);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (!cancelled) {
          setConnected(false);
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [channel, enabled, messageType]);

  return { connected };
}
