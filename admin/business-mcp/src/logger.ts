// stdout belongs to the MCP stdio transport. Any diagnostic must go to
// stderr or it corrupts the JSON-RPC stream.
function write(level: string, message: string): void {
  process.stderr.write(`[ebano-mcp] ${level} ${message}\n`);
}

export const logger = {
  info: (message: string): void => write('info', message),
  warn: (message: string): void => write('warn', message),
  error: (message: string): void => write('error', message),
};
