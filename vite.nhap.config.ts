// vite.nhap.config.ts
//
// Build bundle chuyển đổi HTML cho script nhập Notion (chạy Node 22, không
// trình duyệt). Cùng khuôn với vite.agent.config.ts: tự chứa, không external;
// jsdom do phía nạp bundle cung cấp qua globals TRƯỚC khi import.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: 'scripts/nhap-notion/.bundle',
    emptyOutDir: true,
    minify: false,
    target: 'node22',
    lib: {
      entry: 'scripts/nhap-notion/htmlSangMarkdown.ts',
      formats: ['es'],
      fileName: () => 'htmlSangMarkdown.mjs',
    },
  },
})
