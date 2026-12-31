/** What answers at Velora's address. */
export type Occupant = 'velora' | 'other' | 'nothing';

export async function findAtAddress(address: string, timeoutMs: number): Promise<Occupant> {
  try {
    const response = await fetch(`${address}/api/health`, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'manual',
    });
    const body = await response.text();
    return response.status === 200 && isVeloraAnswer(body) ? 'velora' : 'other';
  } catch (error) {
    // Only a refused connection means the address is free. Silence or nonsense does not.
    return isRefused(error) ? 'nothing' : 'other';
  }
}

function isVeloraAnswer(body: string): boolean {
  try {
    const answer: unknown = JSON.parse(body);
    return (
      typeof answer === 'object' && answer !== null && 'app' in answer && answer.app === 'velora'
    );
  } catch {
    // Not JSON, so not Velora's answer.
    return false;
  }
}

function isRefused(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error && 'code' in cause && cause.code === 'ECONNREFUSED';
}
