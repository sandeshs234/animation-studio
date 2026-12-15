import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createWorkstationApp } from './server/app.js';
import { buildPortableRelease } from './server/portable-builder.js';

async function startServer() {
  const projectRoot = process.env.WORKSTATION_PROJECT_ROOT || process.cwd();
  const dataDir = process.env.WORKSTATION_DATA_DIR || undefined;
  const { app, db, attachLiveTranslation } = createWorkstationApp({ projectRoot, dataDir });
  const PORT = Number(process.env.PORT || 3000);
  const HOST = process.env.WORKSTATION_HOST || '0.0.0.0';

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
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
  if (!fs.existsSync(releaseManifest) && process.env.WORKSTATION_SKIP_AUTOBUILD_RELEASE !== '1') {
    buildPortableRelease(projectRoot)
      .then(() => {
        db.addAuditLog('INFO', 'Release', 'Pre-built Portable Edition ZIP and SHA256SUMS.txt.');
      })
      .catch((err) => {
        console.error('Portable release pre-build error:', err);
      });
  }

  const httpServer = app.listen(PORT, HOST, () => {
    console.log(`Local AI Workstation Hub listening on http://${HOST}:${PORT}`);
  });
  attachLiveTranslation(httpServer);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
