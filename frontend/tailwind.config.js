/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#EAF1FF',
          100: '#CFDDFE',
          200: '#A4BFFD',
          300: '#759DFC',
          400: '#4D7EF8',
          500: '#2F66F6', // Primary brand color in SVGs
          600: '#1E4DD8',
          700: '#1539B2',
          800: '#142B85',
          900: '#1B2559', // Gradient start navy
        },
        canvas: '#E9EBF0',
        viewport: '#F7F8FA',
        card: '#FFFFFF',
        subtle: '#EEF0F4',
        border: '#EEF0F4',
        text: {
          main: '#111827',
          body: '#374151',
          muted: '#6B7280',
          light: '#9CA3AF',
        },
        badge: {
          greenBg: '#E6F6EC',
          greenText: '#16A34A',
          blueBg: '#EAF1FF',
          blueText: '#2F66F6',
          orangeBg: '#FDE7D7',
          orangeText: '#F97316',
          redBg: '#FDE7EA',
          redText: '#E11D48',
          grayBg: '#F3F4F6',
          grayText: '#6B7280',
        }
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
        'card': '0 1px 3px 0 rgba(0, 0, 0, 0.04), 0 1px 2px 0 rgba(0, 0, 0, 0.02)',
        'elevate': '0 8px 24px -4px rgba(17, 24, 39, 0.06), 0 2px 6px -1px rgba(17, 24, 39, 0.04)',
        'float': '0 12px 30px -5px rgba(47, 102, 246, 0.18)',
        'glow': '0 0 20px -3px rgba(47, 102, 246, 0.35)',
        'popover': '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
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
