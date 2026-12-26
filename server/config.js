const required = ['DB_NAME', 'DB_USER', 'DB_PASSWORD'];

export function readConfig(environment) {
  for (const name of required) {
    if (typeof environment[name] !== 'string' || environment[name].trim() === '') {
      throw new Error(`Missing or invalid ${name}.`);
    }
  }

  const hasSocket = typeof environment.DB_SOCKET === 'string' && environment.DB_SOCKET.trim() !== '';
  const hasHost = typeof environment.DB_HOST === 'string' && environment.DB_HOST.trim() !== '';
  const hasPort = environment.DB_PORT !== undefined && environment.DB_PORT !== '';

  if (hasSocket && (hasHost || hasPort)) {
    throw new Error('Configure DB_SOCKET or DB_HOST and DB_PORT, not both.');
  }
  if (!hasSocket && (!hasHost || !hasPort)) {
    throw new Error('Configure DB_SOCKET or both DB_HOST and DB_PORT.');
  }

  let database;
  if (hasSocket) {
    database = { socketPath: environment.DB_SOCKET.trim() };
  } else {
    const port = Number(environment.DB_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('DB_PORT must be an integer from 1 to 65535.');
    }
    database = { host: environment.DB_HOST.trim(), port };
  }

  const host = environment.API_HOST === undefined ? '127.0.0.1' : environment.API_HOST;
  if (typeof host !== 'string' || !['127.0.0.1', '::1', 'localhost'].includes(host.trim())) {
    throw new Error('API_HOST must be a loopback address.');
  }
  const apiPort = environment.API_PORT === undefined ? 3000 : Number(environment.API_PORT);
  if (!Number.isInteger(apiPort) || apiPort < 1 || apiPort > 65535) {
    throw new Error('API_PORT must be an integer from 1 to 65535.');
  }

  return {
    database: {
      ...database,
      database: environment.DB_NAME.trim(),
      user: environment.DB_USER.trim(),
      password: environment.DB_PASSWORD,
      connectionLimit: 5,
      connectTimeout: 5000
    },
    host: host.trim(),
    port: apiPort
  };
}
