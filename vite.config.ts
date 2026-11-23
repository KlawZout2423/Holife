import { defineConfig, type Plugin } from 'vite';
import { createMultiplayerServer } from './server/server.ts';

function multiplayerPlugin(): Plugin {
  return {
    name: 'holife-multiplayer',
    configureServer(server) {
      const http = server.httpServer;
      if (http) {
        console.log('[HoLife] Attached WebSocket multiplayer server to Vite HTTP server on /ws');
        const mp = createMultiplayerServer({ server: http as import('node:http').Server, tickRate: 20 });
        // Vite makes a new HTTP server when it restarts (e.g. after a config edit): stop this one's timers with it.
        http.once('close', () => mp.close());
      }
    },
  };
}

export default defineConfig({
  plugins: [multiplayerPlugin()],
  server: { port: 5173, strictPort: true, open: false },
  build: { target: 'es2022', sourcemap: false },
});
