import path from 'path';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApiRouter } from './src/routes/api.ts';

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;
  const isProd = process.env['NODE_ENV'] === 'production';

  app.set('trust proxy', 1);

  // Scoped CORS for API routes (allow same-origin and configured APP_URL / FRONTEND_URL)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const allowedOrigins = new Set(
      [process.env['APP_URL'], process.env['FRONTEND_URL'], 'http://localhost:3000']
        .filter((v): v is string => Boolean(v && v.trim()))
        .map((v) => v.replace(/\/$/, '')),
    );
    if (origin && allowedOrigins.has(origin.replace(/\/$/, ''))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Mount REST API routes before Vite / static SPA fallback
  app.use('/api', createApiRouter());

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VeritasLens server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
