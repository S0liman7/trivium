import path from 'node:path';
import compression from 'compression';
import express from 'express';
import type { RequestHandler, Router } from 'express';

/**
 * What the browser may do on our pages: only our own files, nothing inside a frame of another site.
 * The 3D models keep their pictures inside the .glb, and Three.js opens those as blob: addresses.
 */
const ALLOWED = [
  "default-src 'self'",
  "connect-src 'self' blob:",
  "img-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const protect: RequestHandler = (_req, res, next) => {
  res.set({ 'Content-Security-Policy': ALLOWED, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' });
  next();
};

/** The finished website, made by `npm run build`. While developing, Vite serves it instead. */
export function siteRoutes(folder: string): Router {
  const site = express.Router();
  site.use(protect);
  // These names change whenever their content does, so a browser never has to ask for them again.
  site.use('/assets', express.static(path.join(folder, 'assets'), { immutable: true, maxAge: '1y', index: false, redirect: false }));
  site.use(express.static(folder, { index: false, redirect: false }));
  // Every page of the app is the same file. An address with a dot is a file that does not exist.
  site.get(/^[^.]*$/, (_req, res) => res.sendFile('index.html', { root: folder }));
  return site;
}

/** Makes answers about four times smaller on the way: the 3D models, the scripts and the seat maps. */
export const makeSmaller = compression();
