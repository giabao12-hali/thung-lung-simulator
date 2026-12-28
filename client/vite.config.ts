import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Đường dẫn tương đối để chạy được cả ở gốc tên miền lẫn trong thư mục con của GitHub Pages.
  base: './',
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  assetsInclude: ['**/*.bin'],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1500 },
});
