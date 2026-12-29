import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const assetsDir = path.join(__dirname, 'assets');
const threeDir = path.join(__dirname, 'node_modules', 'three');

app.use('/vendor/three', express.static(threeDir, { maxAge: '1d' }));
app.use(express.static(assetsDir, {
  setHeaders(res, filePath) {
    if (/\.glb$/i.test(filePath)) {
      res.setHeader('Content-Type', 'model/gltf-binary');
      res.setHeader('Cache-Control', 'public, max-age=86400');
    } else if (/\.(html|js|json|css)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-store, must-revalidate');
    }
  },
}));

app.get('/', (_req, res) => {
  res.sendFile(path.join(assetsDir, 'index.html'));
});

app.use((req, res) => {
  if (req.path.startsWith('/vendor/')) return res.status(404).end();
  return res.sendFile(path.join(assetsDir, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Oficina do Uno listening on http://${HOST}:${PORT}`);
});
