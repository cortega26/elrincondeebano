// stdout belongs to the MCP stdio transport. Any diagnostic must go to
// stderr or it corrupts the JSON-RPC stream. Mirror the tools logger shape
// (one JSON line with ISO timestamp) but always on stderr.
function write(level: string, message: string): void {
  const line = JSON.stringify({ level, message, timestamp: new Date().toISOString() });
  process.stderr.write(`${line}\n`);
}

export const logger = {
  info: (message: string): void => write('info', message),
  warn: (message: string): void => write('warn', message),
  error: (message: string): void => write('error', message),
};
