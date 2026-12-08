import { defineConfig } from 'vite';
import path from 'node:path';

// Lineamiento: leer variables desde el ÚNICO .env en la raíz del proyecto
// y exponer EXCLUSIVAMENTE variables públicas con prefijo VITE_.
export default defineConfig({
  envDir: path.resolve(__dirname, '..'),
  envPrefix: 'VITE_',
  server: {
    port: 5173,
    strictPort: false
  }
});
