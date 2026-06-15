'use strict';

const { app, BrowserWindow } = require('electron');
const path = require('path');
const http = require('http');
const https = require('https');
const fs = require('fs');

const PORT = 3456;
let mainWindow = null;
let server = null;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.binarypb': 'application/octet-stream',
  '.tflite': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.ort': 'application/octet-stream',
  '.data': 'application/octet-stream',
};

/**
 * Returns the absolute path to the Vite-built dist folder.
 * When packaged by electron-builder the dist folder is deployed as an
 * extraResource so it lives at <resources>/dist.
 */
function getDistPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'dist');
  }
  // Development: project root / dist
  return path.join(__dirname, '..', 'dist');
}

/** Spin up a local HTTP server that serves the built Vite app. */
function startServer() {
  const distPath = getDistPath();

  server = http.createServer((req, res) => {
    // Required for cross-origin isolation (SharedArrayBuffer / WASM threads)
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', '*');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const reqUrl = req.url || '/';

    // ── Proxy:  /api/*  →  https://svsinfotech.in/zooimage/*
    if (reqUrl.startsWith('/api/')) {
      const targetPath = '/zooimage/' + reqUrl.replace(/^\/api\/?/, '');
      const proxyOptions = {
        hostname: 'svsinfotech.in',
        path: targetPath,
        method: req.method,
        headers: Object.assign({}, req.headers, { host: 'svsinfotech.in' }),
        rejectUnauthorized: false,
      };

      const proxyReq = https.request(proxyOptions, (proxyRes) => {
        const headers = Object.assign({}, proxyRes.headers, {
          'Access-Control-Allow-Origin': '*',
        });
        res.writeHead(proxyRes.statusCode || 200, headers);
        proxyRes.pipe(res, { end: true });
      });

      proxyReq.on('error', (err) => {
        console.error('[Proxy Error]', err.message);
        if (!res.headersSent) {
          res.writeHead(502);
          res.end('Bad Gateway');
        }
      });

      req.pipe(proxyReq, { end: true });
      return;
    }

    // ── Static file serving
    const safeSuffix = decodeURIComponent(reqUrl.split('?')[0]);
    let filePath = path.join(distPath, safeSuffix);

    // Prevent directory traversal
    if (!filePath.startsWith(distPath)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    // SPA fallback: anything not found → index.html
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distPath, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const mimeType = MIME_TYPES[ext] || 'application/octet-stream';
    res.setHeader('Content-Type', mimeType);

    const readStream = fs.createReadStream(filePath);
    readStream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(404);
        res.end('Not Found');
      }
    });
    readStream.pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.listen(PORT, '127.0.0.1', resolve);
    server.on('error', reject);
  });
}

function createWindow() {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(__dirname, '..', 'src', 'assets', 'icon.ico');

  mainWindow = new BrowserWindow({
    fullscreen: true,
    show: false,
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(`http://127.0.0.1:${PORT}`);
  mainWindow.setMenuBarVisibility(false);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.webContents.setZoomFactor(0.5);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  try {
    await startServer();
    createWindow();
  } catch (err) {
    console.error('[Fatal] Failed to start server:', err);
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (server) server.close();
  app.quit();
});

app.on('activate', () => {
  if (mainWindow === null) createWindow();
});
