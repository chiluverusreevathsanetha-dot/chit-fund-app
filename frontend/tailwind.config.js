import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootPosix = __dirname.replace(/\\/g, '/');

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    `${rootPosix}/index.html`,
    `${rootPosix}/src/**/*.{js,jsx}`,
  ],
  theme: {
    extend: {
      colors: {
        sidebar: '#17243A',
        canvas: '#F5F7FA',
        surface: '#FFFFFF',
        raised: '#ECEFF4',
        brand: {
          DEFAULT: '#356AE6',
          hover: '#2957C8',
          subtle: '#EEF3FD',
        },
        ink: {
          primary: '#202B3C',
          secondary: '#778397',
          muted: '#8A95A7',
        },
        status: {
          success: '#16865C',
          'success-bg': '#EAF6F1',
          warning: '#D99A28',
          'warning-bg': '#FCF5E8',
          danger: '#D94F4F',
          'danger-bg': '#FDECEC',
        },
        border: {
          DEFAULT: '#E5E9F0',
          strong: '#D0D7E2',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: {
        control: '8px',
        card: '12px',
        panel: '16px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(32, 43, 60, 0.05)',
        floating: '0 8px 24px rgba(32, 43, 60, 0.08)',
      },
      transitionTimingFunction: {
        fintech: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
};
