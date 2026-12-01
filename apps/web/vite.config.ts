import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backend = process.env.BACKEND_URL ?? 'http://127.0.0.1:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': { target: backend, changeOrigin: false },
      '/socket.io': { target: backend, ws: true, changeOrigin: false },
      // Modelos de la GPU (GDD §17): los sirve el servidor desde MODELS_DIR.
      '/models': { target: backend, changeOrigin: false },
    },
  },
  // Los workers como módulos ES: los de la GPU cargan transformers.js y ONNX Runtime Web con import() desde /models.
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
});
