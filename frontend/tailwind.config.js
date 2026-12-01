/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        base: '#0a0c12',
        card: '#131620',
        elevated: '#1a1d2b',
        border: '#252840',
        'border-light': '#313659',
        accent: '#f59e0b',
        'accent-dim': '#d97706',
        'accent-muted': '#78350f',
        success: '#10b981',
        'success-dim': '#065f46',
        error: '#f43f5e',
        'error-dim': '#881337',
        warning: '#fbbf24',
        info: '#38bdf8',
        'text-primary': '#e8eaf2',
        'text-secondary': '#7c82a0',
        'text-muted': '#3d4268',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans Variable"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', 'ui-monospace', 'monospace'],
      },
      animation: {
        'fade-in': 'fadeIn 0.2s ease-out',
        'slide-up': 'slideUp 0.3s ease-out',
        'pulse-slow': 'pulse 3s infinite',
      },
      keyframes: {
        fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } },
        slideUp: { from: { opacity: 0, transform: 'translateY(10px)' }, to: { opacity: 1, transform: 'translateY(0)' } },
      },
    },
  },
  plugins: [],
};
