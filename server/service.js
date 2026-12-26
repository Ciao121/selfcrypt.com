import { createApiServer } from './app.js';

export async function startService({ config, pool, createPool, serverFactory = createApiServer }) {
  const databasePool = pool ?? createPool(config.database);
  const server = serverFactory(databasePool);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, config.host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  }).catch(async error => {
    await databasePool.end().catch(() => undefined);
    throw new Error('Backend failed to start.', { cause: error });
  });

  let closing;
  return {
    server,
    pool: databasePool,
    close() {
      if (!closing) {
        closing = new Promise(resolve => {
          server.close(resolve);
        }).then(async serverError => {
          let shutdownFailed = Boolean(serverError);
          try {
            await databasePool.end();
          } catch {
            shutdownFailed = true;
          }
          if (shutdownFailed) {
            throw new Error('Backend shutdown failed.');
          }
        });
      }
      return closing;
    }
  };
}
