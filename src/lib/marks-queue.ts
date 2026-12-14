// The account's copy of a value both computers change (pins, projects): each change is shown at once, then made again
// on the account's latest copy and sent. A change that could not reach the account waits and is sent again on the
// next change OR the next read, never left behind. Pure: the reads and writes are given. `node --test`.

export type Change<T> = (value: T) => T;

export interface QueueIo<T> {
  /** The account's copy, or null when it cannot be read. */
  read: () => Promise<T | null>;
  /** Sends the whole value; false when it did not get through. */
  write: (value: T) => Promise<boolean>;
  local: () => T;
  store: (value: T) => void;
  /** The account's copy with what only this browser holds kept (projects not sent yet). */
  merge: (server: T, local: T) => T;
  /** Told whether changes are waiting, so a reload can say one was lost. */
  waiting?: (yes: boolean) => void;
}

export function replayChanges<T>(base: T, changes: readonly Change<T>[]): T {
  return changes.reduce((m, change) => change(m), base);
}

export function marksQueue<T>(io: QueueIo<T>) {
  let pending: Change<T>[] = [];
  let busy = 0;
  // Bumped by every change: a read that left before it and comes back after is dropped.
  let generation = 0;
  let chain: Promise<void> = Promise.resolve();

  const setPending = (next: Change<T>[]) => {
    pending = next;
    io.waiting?.(pending.length > 0);
  };

  // Every waiting change, made in order on the account's latest copy, then sent.
  const send = async (): Promise<void> => {
    if (!pending.length) return;
    const server = await io.read();
    if (!server || !pending.length) return; // unreadable: nothing is sent over it, the changes keep waiting
    const sent = pending;
    const next = replayChanges(io.merge(server, io.local()), sent);
    io.store(next);
    if (await io.write(next).catch(() => false)) setPending(pending.filter((c) => !sent.includes(c)));
  };

  const queue = (): Promise<void> => {
    busy++;
    chain = chain
      .then(send)
      .catch(() => undefined)
      .finally(() => {
        busy--;
      });
    return chain;
  };

  return {
    change(change: Change<T>): T {
      const shown = change(io.local());
      io.store(shown);
      generation++;
      setPending([...pending, change]);
      void queue();
      return shown;
    },

    /** Sends what waits; otherwise the account's copy again, unless a change was made while reading. */
    async refresh(): Promise<void> {
      if (busy) return;
      if (pending.length) return queue();
      const at = generation;
      const server = await io.read();
      if (!server || busy || pending.length || at !== generation) return;
      const local = io.local();
      const next = io.merge(server, local);
      if (JSON.stringify(next) !== JSON.stringify(local)) io.store(next);
    },

    /** Resolves once nothing is being sent (tests). */
    settled: (): Promise<void> => chain,
    waiting: (): number => pending.length,
  };
}
