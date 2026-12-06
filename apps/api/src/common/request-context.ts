import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';

/** IP-ja e kërkesës HTTP aktuale, që regjistri i veprimeve ta marrë pa e kaluar nëpër çdo funksion */
const store = new AsyncLocalStorage<{ ip?: string }>();

export const requestContext = (req: Request, _res: Response, next: NextFunction) => store.run({ ip: req.ip }, next);

export const currentIp = () => store.getStore()?.ip;
