import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function flexsheetSharePlugin() {
  const store = new Map();

  const makeId = () => {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let id = '';
    for (let i = 0; i < 6; i++) {
      id += chars[Math.floor(Math.random() * chars.length)];
    }
    return store.has(id) ? makeId() : id;
  };

  const attachMiddleware = (middlewares) => {
    middlewares.use('/api/share', (req, res, next) => {
      const urlPath = (req.url || '/').split('?')[0];
      const id = urlPath.replace(/^\/+/, '').trim();

      res.setHeader('Content-Type', 'application/json');

      if (req.method === 'GET' && id) {
        const entry = store.get(id);
        if (!entry) {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: 'Share link not found or expired' }));
          return;
        }
        res.statusCode = 200;
        res.end(JSON.stringify(entry));
        return;
      }

      if (req.method === 'POST' || req.method === 'PUT') {
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 5 * 1024 * 1024) req.destroy();
        });
        req.on('end', () => {
          try {
            const payload = JSON.parse(body || '{}');
            if (!payload.workbook || !Array.isArray(payload.workbook.sheets)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: 'Invalid workbook payload' }));
              return;
            }
            const targetId = id || (payload.id && /^[a-z0-9_-]{4,16}$/i.test(payload.id) ? payload.id : makeId());
            const entry = {
              id: targetId,
              workbook: payload.workbook,
              updatedAt: Date.now()
            };
            store.set(targetId, entry);
            res.statusCode = 200;
            res.end(JSON.stringify({ id: targetId, updatedAt: entry.updatedAt }));
          } catch {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Invalid JSON' }));
          }
        });
        return;
      }

      next();
    });
  };

  return {
    name: 'flexsheet-share-api',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    }
  };
}

export default defineConfig({
  plugins: [react(), flexsheetSharePlugin()],
});
