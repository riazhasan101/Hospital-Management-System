import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // `npm run dev` talks to the API started with: cd ../api && flask --app app run --port 8000
  server: { proxy: { '/api': 'http://localhost:8000' } },
})
