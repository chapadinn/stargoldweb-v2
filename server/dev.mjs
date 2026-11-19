import { spawn } from "node:child_process"

const children = [
  spawn(
    process.execPath,
    ["--env-file-if-exists=.env", "server/index.mjs"],
    { stdio: "inherit", env: process.env },
  ),
  spawn(process.execPath, ["node_modules/vite/bin/vite.js"], {
    stdio: "inherit",
    env: process.env,
  }),
]

let stopping = false
function stopAll(exitCode = 0) {
  if (stopping) return
  stopping = true
  for (const child of children) {
    if (child.exitCode === null && !child.killed) child.kill()
  }
  setTimeout(() => process.exit(exitCode), 500)
}

for (const child of children) {
  child.on("error", (error) => {
    console.error("Falha ao iniciar um serviço de desenvolvimento:", error.message)
    stopAll(1)
  })
  child.on("exit", (code) => {
    if (!stopping) stopAll(code ?? 1)
  })
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => stopAll(0))
}
