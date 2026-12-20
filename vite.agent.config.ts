// vite.agent.config.ts
//
// Build bundle chuyển đổi headless cho server (chạy Node 22, không trình
// duyệt). Không external gì cả — bundle tự chứa (kể cả yjs RIÊNG của nó, xem
// ghi chú ranh giới trong src/agent/chuyenDoiHeadless.ts); jsdom do phía nạp
// bundle cung cấp qua globals TRƯỚC khi import.
import { defineConfig } from 'vite'

export default defineConfig({
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: 'server/agent-bundle',
    emptyOutDir: true,
    minify: false,
    target: 'node22',
    lib: {
      entry: 'src/agent/chuyenDoiHeadless.ts',
      formats: ['es'],
      fileName: () => 'chuyenDoi.mjs',
    },
  },
})
