// Is the tab that runs the import still there? It holds a connection open to say so.
// No timers run in the browser, so a hidden tab is not mistaken for a closed one.

/** Closes one open connection from Velora's side. */
export type EndConnection = () => void;

export function createTabWatch(abandonAfterMs: number, onAbandoned: () => void) {
  const connections = new Set<EndConnection>();
  let countdown: ReturnType<typeof setTimeout> | undefined;
  const stopCountdown = (): void => {
    clearTimeout(countdown);
  };
  const startCountdown = (): void => {
    stopCountdown();
    countdown = setTimeout(onAbandoned, abandonAfterMs);
  };
  return {
    /** A new import: its tab has this long to open the connection. */
    expectTab: startCountdown,

    /** Returns what to call when this connection breaks. */
    connect(end: EndConnection): () => void {
      stopCountdown();
      connections.add(end);
      return () => {
        // Not there any more when Velora closed it itself: nothing to count down.
        if (connections.delete(end) && connections.size === 0) {
          startCountdown();
        }
      };
    },

    /** Stops watching and closes what is open. */
    release(): void {
      stopCountdown();
      const open = [...connections];
      connections.clear();
      for (const end of open) {
        end();
      }
    },
  };
}
