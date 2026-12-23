import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { outDir: 'docs', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 2000 }, worker: { format: 'es' }, server: { port: 5199 } });
