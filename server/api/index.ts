import type { Request, Response } from 'express';
import { store } from '../src/lib/store';
import { app } from '../src/index';

let dbInitPromise: Promise<boolean> | null = null;

export default async function handler(req: Request, res: Response) {
  if (!dbInitPromise) {
    dbInitPromise = store.initPostgres();
  }
  await dbInitPromise;
  return app(req, res);
}
