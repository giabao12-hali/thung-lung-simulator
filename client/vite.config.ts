import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Đường dẫn tương đối để chạy được cả ở gốc tên miền lẫn trong thư mục con của GitHub Pages.
  base: './',
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  assetsInclude: ['**/*.bin'],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1500 },
  test: {
    // Test chạy cả năm mô phỏng nên rất nặng. Dùng hết luồng thì chúng tranh nhau và chậm hẳn đi.
    maxWorkers: '50%',
    // Test nặng nhất mất khoảng 80 giây; để dư cho lúc máy bận. Đừng đặt giờ riêng trong từng tệp.
    testTimeout: 240_000,
  },
});
