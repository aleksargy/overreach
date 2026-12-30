/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // the look is in src/styles/index.css; these two are the colours a component asks for by itself: a quiet label's,
      // and the paler one of whichever tab it's in
      colors: {
        fg: { 3: 'rgb(var(--fg-3) / <alpha-value>)' },
        hue: { 2: 'var(--c2)' },
      },
      fontFamily: {
        // one face for everything: M PLUS 1
        sans: ['"M PLUS 1 Variable"', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
      },
      maxWidth: { app: '520px' },
    },
  },
  plugins: [],
}
