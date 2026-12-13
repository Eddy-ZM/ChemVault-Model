import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--cv-font)'],
        mono: ['var(--cv-mono)']
      },
      fontWeight: { medium: '600', bold: '600' },
      fontSize: { xs: ['var(--cv-label)', '1.45'] },
      colors: {
        chemvault: {
          ink: 'var(--cv-text)',
          paper: 'var(--cv-bg)',
          accent: 'var(--cv-primary)',
          muted: 'var(--cv-muted)',
          halo: 'var(--cv-focus)'
        },
        slate: {
          50: 'var(--cv-bg)',
          100: 'var(--cv-subtle)',
          200: 'var(--cv-line)',
          300: 'var(--cv-control)',
          400: 'var(--cv-muted)',
          500: 'var(--cv-muted)',
          600: 'var(--cv-muted)',
          700: 'var(--cv-text)',
          800: 'var(--cv-text)',
          900: 'var(--cv-text)'
        },
        sky: {
          50: 'var(--cv-selected)',
          100: 'var(--cv-selected)',
          300: 'var(--cv-primary)',
          500: 'var(--cv-focus)',
          700: 'var(--cv-primary)',
          800: 'var(--cv-hover)'
        },
        rose: { 700: 'var(--cv-error)' },
        emerald: { 700: 'var(--cv-success)' },
        amber: { 800: 'var(--cv-warning)' }
      },
      textColor: { 'slate-950': 'var(--cv-text)' },
      borderRadius: {
        DEFAULT: 'var(--cv-radius)',
        md: 'var(--cv-radius)',
        lg: 'var(--cv-radius)',
        xl: 'var(--cv-panel)',
        '2xl': 'var(--cv-panel)',
        '3xl': 'var(--cv-panel)'
      },
      boxShadow: { sm: 'none', card: 'none', lg: 'var(--cv-shadow)', xl: 'var(--cv-shadow)', '2xl': 'var(--cv-shadow)' },
      animation: {
        fade: 'fadeIn 0.35s ease both',
        pulseSlow: 'pulse 1.8s cubic-bezier(0.4, 0, 0.6, 1) infinite'
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        }
      }
    }
  },
  plugins: []
};

export default config;
