import { defineConfig, type Plugin } from 'vite';
import { createMultiplayerServer } from './server/server.ts';

function multiplayerPlugin(): Plugin {
  return {
    name: 'holife-multiplayer',
    configureServer(server) {
      if (server.httpServer) {
        console.log('[HoLife] Attached WebSocket multiplayer server to Vite HTTP server on /ws');
        createMultiplayerServer({ server: server.httpServer, tickRate: 20 });
      }
    },
  };
}

export default defineConfig({
  plugins: [multiplayerPlugin()],
  server: { port: 5173, strictPort: true, open: false },
  build: { target: 'es2022', sourcemap: false },
});
