import { useEffect, useState } from 'react';
import { useResource } from '../../hooks/useResource';
import type { PlayerMessage } from '../../domain/reports';
import { messagesSeen, myMessages } from '../../services/repositories/reports';

export interface Messages {
  messages: PlayerMessage[];
  unread: number;
  loading: boolean;
  error: string | null;
  markRead: () => Promise<void>;
}

/** The decisions a player should know of, and how many they haven't read. Empty while loading or when the read fails. */
export function useMessages(userId: string): Messages {
  const r = useResource('messages:' + userId, myMessages);
  const [readFor, setReadFor] = useState<string | null>(null);
  const messages = r.data ?? [];
  return {
    messages, loading: r.loading, error: r.error,
    unread: readFor === userId ? 0 : messages.filter(m => !m.seen).length,
    markRead: async () => { if ((await messagesSeen()).ok) setReadFor(userId); },
  };
}

/** Marks the messages read once they are on screen. */
export function useMarkRead({ unread, markRead }: Messages) {
  useEffect(() => {
    if (unread > 0) void markRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per unread count: markRead is rebuilt every render
  }, [unread]);
}
