import { defineConfig, loadEnv, type Plugin } from 'vite';
import { createMultiplayerServer } from './server/server.ts';
import { handleNpcReplyRequest } from './server/ai.ts';

function multiplayerPlugin(): Plugin {
  return {
    name: 'holife-multiplayer',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '');
      if (env.RADOXAI_API_KEY && !process.env.RADOXAI_API_KEY) process.env.RADOXAI_API_KEY = env.RADOXAI_API_KEY;
      if (env.RADOXAI_BASE_URL && !process.env.RADOXAI_BASE_URL) process.env.RADOXAI_BASE_URL = env.RADOXAI_BASE_URL;
      if (env.RADOXAI_MODEL && !process.env.RADOXAI_MODEL) process.env.RADOXAI_MODEL = env.RADOXAI_MODEL;
      server.middlewares.use('/api/npc-reply', handleNpcReplyRequest);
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
