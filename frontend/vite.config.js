import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxyTarget = process.env.VITE_API_PROXY_TARGET || env.VITE_API_PROXY_TARGET;
  const productionDevPanelStub = {
    name: 'exclude-local-control-panel-from-production',
    enforce: 'pre',
    resolveId(source) {
      if (mode !== 'development' && source === './pages/dev/LocalControlPanel') {
        return '\0production-dev-panel-placeholder';
      }
      return null;
    },
    load(id) {
      if (id === '\0production-dev-panel-placeholder') {
        return 'export default function DevPanelPlaceholder() { return null; }';
      }
      return null;
    },
  };
  if (mode === 'development' && !proxyTarget) {
    throw new Error('VITE_API_PROXY_TARGET is required. Run the root setup and dev commands.');
  }

  return {
    plugins: [productionDevPanelStub, react()],
    base: '/garment-erp/',
    server: {
      port: 5173,
      proxy: proxyTarget ? {
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
        },
      } : {},
    },
  };
});