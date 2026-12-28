import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { BaseDatos } from './db/tipos';
import { crearMiddlewareAuth, type ModoAuth } from './lib/auth';
import { HttpError, notFound } from './lib/errores';
import { rutasApp } from './routes/app';
import { rutasAuth } from './routes/auth';
import { rutasPublicas } from './routes/publico';
import { rutasSuperadmin } from './routes/superadmin';

export interface OpcionesApp {
  modoAuth?: ModoAuth;
  /** Carpeta con el build del frontend (dist). Si no existe, solo se sirve la API. */
  distDir?: string;
}

export function crearApp(db: BaseDatos, opciones: OpcionesApp = {}) {
  const modoAuth: ModoAuth = opciones.modoAuth ?? ((process.env.AUTH_MODE ?? 'local') === 'cognito' ? 'cognito' : 'local');
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // La API siempre responde JSON y nunca se cachea (datos privados por sesión).
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.use(express.json({ limit: '300kb' }));
  app.use(crearMiddlewareAuth(db, modoAuth));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, modo_auth: modoAuth });
  });
  app.use('/api/public', rutasPublicas(db));
  app.use('/api/auth', rutasAuth(db, modoAuth));
  app.use('/api/app', rutasApp(db));
  app.use('/api/superadmin', rutasSuperadmin(db));

  app.use('/api', (_req, _res, next) => next(notFound('Este servicio no existe.')));

  // Sirve el frontend compilado (en desarrollo lo sirve Vite y hace proxy de /api).
  const distDir = opciones.distDir && fs.existsSync(path.join(opciones.distDir, 'index.html')) ? opciones.distDir : null;
  if (distDir) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next(notFound('Este servicio no existe.'));
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Manejador central de errores: mensajes claros en español, sin filtrar detalles internos.
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) {
      return res.status(error.status).json({
        error: error.message,
        codigo: error.codigo ?? null,
        ...(error.extra ?? {}),
      });
    }
    const e = error as { status?: number; type?: string; code?: string; message?: string };
    if (e?.type === 'entity.parse.failed' || (e?.status === 400 && e?.message?.includes('JSON'))) {
      return res.status(400).json({ error: 'La solicitud no es válida.', codigo: 'SOLICITUD_INVALIDA' });
    }
    if (e?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'La solicitud es demasiado grande.', codigo: 'SOLICITUD_GRANDE' });
    }
    if (e?.code === '23505') {
      return res.status(409).json({ error: 'Ya existe un registro con esos datos.', codigo: 'CONFLICTO' });
    }
    if (e?.code === '23503') {
      return res.status(409).json({ error: 'No se puede completar la operación porque hay registros relacionados.', codigo: 'CONFLICTO' });
    }
    if (e?.code === '22P02') {
      return res.status(400).json({ error: 'Uno de los identificadores no es válido.', codigo: 'SOLICITUD_INVALIDA' });
    }
    console.error('Error no controlado:', error);
    return res.status(500).json({
      error: 'Ocurrió un error inesperado. Inténtalo de nuevo en un momento.',
      codigo: 'ERROR_INTERNO',
    });
  });

  return app;
}
