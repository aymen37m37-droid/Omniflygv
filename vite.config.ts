import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {defineConfig} from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'optional-jspdf-deps-fallback',
        enforce: 'pre',
        async resolveId(source, importer, options) {
          if (
            (source === 'canvg' || source === 'dompurify') &&
            importer &&
            importer.includes('jspdf')
          ) {
            const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
            if (resolved) return resolved;
            return `\0virtual:optional-${source}`;
          }
          return null;
        },
        load(id) {
          if (id === '\0virtual:optional-canvg' || id === '\0virtual:optional-dompurify') {
            return 'export default {}; export const Canvg = undefined;';
          }
          return null;
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      dedupe: [
        'react',
        'react-dom',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        '@tanstack/react-query',
        'wouter',
        'lucide-react',
      ],
      alias: {
        '@': path.resolve(__dirname, 'artifacts/pos-system/src'),
        '@workspace/api-client-react': path.resolve(__dirname, 'artifacts/pos-system/src/lib/api-client-react.tsx'),
        '@assets': path.resolve(__dirname, 'attached_assets'),
      },
    },
    optimizeDeps: {
      entries: ['index.html', 'artifacts/pos-system/src/main.tsx'],
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        '@tanstack/react-query',
        'wouter',
        'lucide-react',
        'qrcode',
        'recharts',
        'html2canvas',
        'jspdf',
        'pdfjs-dist',
        'xlsx',
        'html5-qrcode',
        'motion',
        'motion/react',
        'next-themes',
        'react-day-picker',
        'cmdk',
        'vaul',
        'sonner',
        'input-otp',
        'react-resizable-panels',
        'embla-carousel-react',
        'class-variance-authority',
        'clsx',
        'tailwind-merge',
        'react-hook-form',
        '@hookform/resolvers',
        'zod',
        'date-fns',
        '@radix-ui/react-accordion',
        '@radix-ui/react-alert-dialog',
        '@radix-ui/react-aspect-ratio',
        '@radix-ui/react-avatar',
        '@radix-ui/react-checkbox',
        '@radix-ui/react-collapsible',
        '@radix-ui/react-context-menu',
        '@radix-ui/react-dialog',
        '@radix-ui/react-dropdown-menu',
        '@radix-ui/react-hover-card',
        '@radix-ui/react-label',
        '@radix-ui/react-menubar',
        '@radix-ui/react-navigation-menu',
        '@radix-ui/react-popover',
        '@radix-ui/react-progress',
        '@radix-ui/react-radio-group',
        '@radix-ui/react-scroll-area',
        '@radix-ui/react-select',
        '@radix-ui/react-separator',
        '@radix-ui/react-slider',
        '@radix-ui/react-slot',
        '@radix-ui/react-switch',
        '@radix-ui/react-tabs',
        '@radix-ui/react-toast',
        '@radix-ui/react-toggle',
        '@radix-ui/react-toggle-group',
        '@radix-ui/react-tooltip',
      ],
      esbuildOptions: {
        plugins: [
          {
            name: 'esbuild-optional-jspdf-deps',
            setup(build) {
              build.onResolve({filter: /^(canvg|dompurify)$/}, (args) => {
                if (args.importer && args.importer.toLowerCase().includes('jspdf')) {
                  const candidate = path.resolve(__dirname, 'node_modules', args.path, 'package.json');
                  const nestedCandidate = path.resolve(
                    path.dirname(args.importer),
                    '..',
                    'node_modules',
                    args.path,
                    'package.json',
                  );
                  if (!fs.existsSync(candidate) && !fs.existsSync(nestedCandidate)) {
                    return {path: args.path, namespace: 'optional-jspdf-stub'};
                  }
                }
                return undefined;
              });
              build.onLoad({filter: /.*/, namespace: 'optional-jspdf-stub'}, () => ({
                contents: 'export default {}; export const Canvg = undefined;',
                loader: 'js',
              }));
            },
          },
        ],
      },
    },
    build: {
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (
              id.includes('/react/') ||
              id.includes('/react-dom/') ||
              id.includes('/scheduler/') ||
              id.includes('/wouter/') ||
              id.includes('/@tanstack/react-query')
            ) {
              return 'vendor-react';
            }
            if (
              id.includes('/@radix-ui/') ||
              id.includes('/cmdk/') ||
              id.includes('/vaul/') ||
              id.includes('/sonner/') ||
              id.includes('/class-variance-authority/') ||
              id.includes('/clsx/') ||
              id.includes('/tailwind-merge/')
            ) {
              return 'vendor-ui';
            }
            if (id.includes('/lucide-react/')) {
              return 'vendor-icons';
            }
            if (id.includes('/recharts/') || id.includes('/d3-') || id.includes('/victory-vendor/')) {
              return 'vendor-charts';
            }
            if (id.includes('/framer-motion/') || id.includes('/motion/')) {
              return 'vendor-motion';
            }
            if (id.includes('/pdfjs-dist/')) {
              return 'vendor-pdfjs';
            }
            if (id.includes('/jspdf/')) {
              return 'vendor-jspdf';
            }
            if (id.includes('/html2canvas/')) {
              return 'vendor-html2canvas';
            }
            if (id.includes('/xlsx/')) {
              return 'vendor-xlsx';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
