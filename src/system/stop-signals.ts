/** Ctrl+C raises SIGINT; closing the window raises SIGHUP, also on Windows. */
export function onStopRequest(stop: () => Promise<void>): void {
  for (const signal of ['SIGINT', 'SIGHUP'] as const) {
    process.on(signal, () => void stop());
  }
}
