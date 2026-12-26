import mariadb from 'mariadb';
import { runBackend } from './runtime.js';

await runBackend({
  environment: process.env,
  createPool: options => mariadb.createPool(options),
  processAdapter: process,
  writeError: message => process.stderr.write(message)
});
