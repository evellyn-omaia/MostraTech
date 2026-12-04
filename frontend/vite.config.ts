import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  if (command === 'build' && mode !== 'benchmark' && env.VITE_USE_EMULATORS === 'true') {
    throw new Error('Build de produção exige VITE_USE_EMULATORS=false. O modo benchmark é exclusivo dos testes locais.')
  }
  return { plugins: [react()] }
})
