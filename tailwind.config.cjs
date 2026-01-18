/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{vue,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        base: '#0b0b0d',
        panel: '#1e1e1e',
        panelStrong: '#242424',
        input: '#2a2a2a',
        muted: '#8a8a8a',
        accent: '#10b981',
        accentBlue: '#3b82f6',
      },
      fontFamily: {
        sans: ['Sora', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Menlo', 'monospace'],
      },
      boxShadow: {
        soft: '0 14px 30px rgba(0, 0, 0, 0.45)',
      },
      maxWidth: {
        content: '1200px',
        thread: '920px',
        bubble: '920px',
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
}
