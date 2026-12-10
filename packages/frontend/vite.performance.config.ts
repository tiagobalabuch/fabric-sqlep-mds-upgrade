import react from '@vitejs/plugin-react-swc';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { loadAppRelease } from './release.config.ts';

const root = import.meta.dirname;

export default defineConfig(({ mode }) => ({
  define: mode === 'documentation' ? { __APP_RELEASE__: JSON.stringify(loadAppRelease()) } : {},
  root: resolve(root, 'performance'),
  envDir: false,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      ...(mode === 'documentation' ? [
        ...['@/services/migration-store', '@/services/discovery-store', '@/services/discovery-issues',
          '@/services/discovery-audit', '@/hooks/use-persistent-discovery', '@/lib/rayfin-client']
          .map(find => ({ find, replacement: resolve(root, 'src/performance/documentation-adapter.ts') })),
      ] : []),
      { find: '@/lib/rayfin-client', replacement: resolve(root, 'src/performance/blocked-client.ts') },
      { find: '@/services/migration-store', replacement: resolve(root, 'src/performance/isolated-store.ts') },
      { find: '@', replacement: resolve(root, 'src') },
    ],
    dedupe: ['react', 'react-dom'],
  },
  build: {
    rollupOptions: { input: resolve(root, `performance/${mode === 'documentation' ? 'documentation' : 'index'}.html`) },
    outDir: resolve(root, 'dist-performance'),
    emptyOutDir: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4174,
    strictPort: true,
  },
}));
