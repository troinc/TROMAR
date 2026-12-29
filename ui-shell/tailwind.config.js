import containerQueries from '@tailwindcss/container-queries';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#090B10', 925: '#0C0E14', 900: '#0F1117', 875: '#11141C', 850: '#13161F',
          800: '#161922', 750: '#1A1E29', 700: '#202635', 650: '#283046', 600: '#323C55',
        },
        line: { DEFAULT: '#232A3B', strong: '#323C54' },
        accent: { DEFAULT: '#7C3AED', 400: '#A78BFA', 500: '#8B5CF6', 600: '#7C3AED', indigo: '#6366F1' },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', '"Segoe UI"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      boxShadow: {
        panel: '0 14px 36px rgba(0,0,0,.45)',
        glow: '0 0 0 1px rgba(124,58,237,.55), 0 6px 20px rgba(124,58,237,.28)',
        pop: '0 10px 28px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.04)',
      },
    },
  },
  plugins: [containerQueries],
};
