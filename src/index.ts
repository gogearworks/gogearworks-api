import { buildApp } from './server.js';
import { PORT } from './config.js';

// Entry point. Railway provides PORT — bind 0.0.0.0.
buildApp()
  .then(app => app.listen({ port: PORT, host: '0.0.0.0' }).then(() => app.log.info(`gearworks-api listening on :${PORT}`)))
  .catch(err => { console.error(err); process.exit(1); });
