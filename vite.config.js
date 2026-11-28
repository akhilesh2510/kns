import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { dbApiPlugin } from './server/dbApiPlugin.js'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), dbApiPlugin()],
  server: {
    port: 5174,
  },
})
