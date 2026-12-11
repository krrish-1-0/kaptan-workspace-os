/**
 * Cross-Tab State Sync (BroadcastChannel + localStorage Auto-Save Hook)
 *
 * Persists JSON-serializable state to localStorage with debounced writes
 * and synchronizes live updates across all open tabs of the same origin.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

interface SyncEnvelope<T> {
  sourceTabId: string;
  updatedAt: number;
  payload: T;
}

export interface CrossTabSyncOptions<T> {
  /** localStorage key for persistence. */
  storageKey: string;
  /** BroadcastChannel name (defaults to `sync:${storageKey}`). */
  channelName?: string;
  /** Debounce delay in milliseconds before writing to localStorage (default: 250). */
  debounceMs?: number;
  /** Optional validator/migrator invoked when hydrating from storage or peers. */
  deserialize?: (raw: unknown) => T;
}

function createTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readStoredState<T>(
  storageKey: string,
  fallback: T,
  deserialize?: (raw: unknown) => T
): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return deserialize ? deserialize(parsed) : (parsed as T);
  } catch {
    return fallback;
  }
}

/**
 * React hook that keeps state persisted in localStorage and synced across tabs.
 */
export function useCrossTabSync<T>(
  initialValue: T | (() => T),
  options: CrossTabSyncOptions<T>
): readonly [T, (next: T | ((prev: T) => T)) => void, { lastSavedAt: number | null }] {
  const { storageKey, debounceMs = 250, deserialize } = options;
  const channelName = options.channelName ?? `sync:${storageKey}`;

  const tabIdRef = useRef<string>(createTabId());
  const channelRef = useRef<BroadcastChannel | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isRemoteUpdateRef = useRef(false);

  const [state, setStateInternal] = useState<T>(() => {
    const fallback =
      typeof initialValue === 'function'
        ? (initialValue as () => T)()
        : initialValue;
    return readStoredState(storageKey, fallback, deserialize);
  });

  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);

  // Subscribe to BroadcastChannel and fallback window 'storage' events
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(channelName);
      channelRef.current = channel;

      channel.onmessage = (event: MessageEvent<SyncEnvelope<T>>) => {
        const data = event.data;
        if (!data || data.sourceTabId === tabIdRef.current) return;
        isRemoteUpdateRef.current = true;
        const hydrated = deserialize ? deserialize(data.payload) : data.payload;
        setStateInternal(hydrated);
        setLastSavedAt(data.updatedAt);
      };
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key !== storageKey || event.newValue === null) return;
      try {
        const parsed: unknown = JSON.parse(event.newValue);
        isRemoteUpdateRef.current = true;
        setStateInternal(deserialize ? deserialize(parsed) : (parsed as T));
        setLastSavedAt(Date.now());
      } catch {
        // Ignore malformed external writes
      }
    };

    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('storage', onStorage);
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
      if (channel) {
        channel.close();
        channelRef.current = null;
      }
    };
  }, [channelName, deserialize, storageKey]);

  // Debounced localStorage write + BroadcastChannel fanout on local changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isRemoteUpdateRef.current) {
      isRemoteUpdateRef.current = false;
      return;
    }

    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
    }

    timerRef.current = setTimeout(() => {
      const updatedAt = Date.now();
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(state));
        setLastSavedAt(updatedAt);
      } catch {
        // Handle QuotaExceededError or private-mode restrictions gracefully
      }

      const envelope: SyncEnvelope<T> = {
        sourceTabId: tabIdRef.current,
        updatedAt,
        payload: state,
      };
      try {
        channelRef.current?.postMessage(envelope);
      } catch {
        // Channel closed or payload not structured-cloneable
      }
    }, debounceMs);
  }, [debounceMs, state, storageKey]);

  const setState = useCallback((next: T | ((prev: T) => T)) => {
    setStateInternal(next);
  }, []);

  return [state, setState, { lastSavedAt }] as const;
}
