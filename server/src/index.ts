import fs from 'node:fs';
import path from 'node:path';
import express, { Express } from 'express';
import { loadEnv } from './lib/env';
import { store } from './lib/store';
import { evalRouter } from './routes/eval';
import { opsRouter } from './routes/ops';
import { authRouter } from './routes/auth';

loadEnv();

export function createApp(): Express {
  const app = express();
  app.use(express.json());

  let dbInitPromise: Promise<boolean> | null = null;
  app.use(async (_req, _res, next) => {
    if (!dbInitPromise && process.env.NODE_ENV !== 'test') {
      dbInitPromise = store.initPostgres();
    }
    if (dbInitPromise) {
      await dbInitPromise.catch(() => {});
    }
    next();
  });

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      tms_configured: Boolean(process.env.TMS_API_KEY),
      gemini_configured: Boolean(process.env.GEMINI_API_KEY),
      eval_enabled: process.env.EVAL_ENABLED === 'true',
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', opsRouter);

  if (process.env.EVAL_ENABLED === 'true') {
    app.use('/api/eval', evalRouter);
  } else {
    app.all('/api/eval/*', (_req, res) => res.status(404).json({ error: 'disabled' }));
  }

  // Serve built React frontend in single-service production mode
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return app;
}

export const app = createApp();

export default app;

if (require.main === module) {
  void store.initPostgres();
  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, () => {
    console.log(`RescueFlow server listening on port ${port}`);
  });
}
