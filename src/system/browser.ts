import { spawn } from 'node:child_process';

/** Opens the address in the default browser with the Windows `start` command. */
export function openBrowser(address: string, onFailure: (error: Error) => void): void {
  // The address is built by Velora itself, so cmd gets nothing it could misread.
  const command = spawn('cmd', ['/c', 'start', address], { stdio: 'ignore' });
  command.on('error', onFailure);
  command.on('exit', (code) => {
    if (code !== 0) {
      onFailure(new Error(`The browser could not be opened (code ${String(code)}).`));
    }
  });
}
