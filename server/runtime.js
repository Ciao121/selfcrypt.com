import { readConfig } from './config.js';
import { startService } from './service.js';

export async function runBackend({ environment, createPool, processAdapter, writeError }) {
  let config;
  try {
    config = readConfig(environment);
  } catch (error) {
    writeError(`${error.message}\n`);
    processAdapter.exitCode = 1;
    return undefined;
  }

  let service;
  try {
    service = await startService({ config, createPool });
  } catch {
    writeError('Backend failed to start.\n');
    processAdapter.exitCode = 1;
    return undefined;
  }

  const shutdown = () => {
    void service.close().then(() => processAdapter.exit(0), () => processAdapter.exit(1));
  };
  processAdapter.once('SIGINT', shutdown);
  processAdapter.once('SIGTERM', shutdown);
  return service;
}
