import { spawn } from 'node:child_process'

const isWin = process.platform === 'win32'
const server = spawn(process.execPath, ['server/index.mjs'], {
  stdio: 'inherit',
  env: process.env,
})
const vite = spawn(isWin ? 'npx.cmd' : 'npx', ['vite'], {
  stdio: 'inherit',
  env: process.env,
  shell: isWin,
})

function cleanup() {
  server.kill()
  vite.kill()
}

process.on('SIGINT', () => {
  cleanup()
  process.exit(0)
})
process.on('SIGTERM', () => {
  cleanup()
  process.exit(0)
})

server.on('exit', (code) => {
  if (code && code !== 0) {
    vite.kill()
    process.exit(code)
  }
})
vite.on('exit', (code) => {
  server.kill()
  process.exit(code ?? 0)
})
