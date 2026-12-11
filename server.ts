import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createWorkstationApp } from './server/app.js';
import { buildPortableRelease } from './server/portable-builder.js';

async function startServer() {
  const projectRoot = process.cwd();
  const { app, db } = createWorkstationApp({ projectRoot });
  const PORT = Number(process.env.PORT || 3000);
  const HOST = process.env.WORKSTATION_HOST || '0.0.0.0';

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(projectRoot, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Ensure initial Portable ZIP release artifacts exist on startup if missing
  const releaseManifest = path.join(projectRoot, 'release', 'release-manifest.json');
  if (!fs.existsSync(releaseManifest)) {
    buildPortableRelease(projectRoot)
      .then(() => {
        db.addAuditLog('INFO', 'Release', 'Pre-built Portable Edition ZIP and SHA256SUMS.txt.');
      })
      .catch((err) => {
        console.error('Portable release pre-build error:', err);
      });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Local AI Workstation Hub listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
