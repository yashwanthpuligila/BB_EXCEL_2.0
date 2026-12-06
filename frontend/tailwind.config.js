/** A colour token backed by a CSS variable that holds "R G B" channels. */
const tok = (name) => `rgb(var(--${name}) / <alpha-value>)`

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // Semantic colour tokens. Values live in src/index.css as "R G B" channels
      // (:root = light, .dark = dark) so opacity modifiers like bg-primary/10 keep working.
      colors: {
        canvas: tok('canvas'),
        overlay: tok('overlay'),
        surface: {
          DEFAULT: tok('surface'),
          raised: tok('surface-raised'),
          muted: tok('surface-muted'),
          sunken: tok('surface-sunken'),
          hover: tok('surface-hover'),
          strong: tok('surface-strong'),
          emphasis: tok('surface-emphasis'),
        },
        line: {
          DEFAULT: tok('line'),
          strong: tok('line-strong'),
          hover: tok('line-hover'),
        },
        ink: {
          DEFAULT: tok('ink'),
          body: tok('ink-body'),
          secondary: tok('ink-secondary'),
          muted: tok('ink-muted'),
          faint: tok('ink-faint'),
          inverse: tok('ink-inverse'),
        },
        primary: {
          DEFAULT: tok('primary'),
          hover: tok('primary-hover'),
          active: tok('primary-active'),
          ink: tok('primary-ink'),
          accent: tok('primary-accent'),
          soft: tok('primary-soft'),
          'soft-strong': tok('primary-soft-strong'),
          muted: tok('primary-muted'),
        },
        success: { DEFAULT: tok('success'), ink: tok('success-ink'), soft: tok('success-soft'), line: tok('success-line') },
        warning: { DEFAULT: tok('warning'), ink: tok('warning-ink'), soft: tok('warning-soft'), line: tok('warning-line') },
        danger: { DEFAULT: tok('danger'), ink: tok('danger-ink'), soft: tok('danger-soft'), line: tok('danger-line') },
        accent: { DEFAULT: tok('accent'), ink: tok('accent-ink'), soft: tok('accent-soft'), line: tok('accent-line') },
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        'outer': '28px',
        'card': '16px',
        'pill': '9999px',
        'input': '10px',
      },
      boxShadow: {
        'card': 'var(--shadow-card)',
        'elevate': 'var(--shadow-elevate)',
        'popover': 'var(--shadow-popover)',
        'float': 'var(--shadow-float)',
        'shell': 'var(--shadow-shell)',
        'drawer': 'var(--shadow-drawer)',
      },
      keyframes: {
        fadeInUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.96)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        slideRight: {
          '0%': { opacity: '0', transform: 'translateX(-12px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'fade-up': 'fadeInUp 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'fade-in': 'fadeIn 0.2s ease-out forwards',
        'scale-in': 'scaleIn 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'slide-right': 'slideRight 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'pulse-subtle': 'pulse 2.5s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      }
    },
  },
  plugins: [],
}
