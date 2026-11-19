import { createPool } from "./db.mjs"
import { createApp } from "./app.mjs"

const pool = createPool()
await pool.query("SELECT 1 FROM settings LIMIT 1")
const app = createApp(pool)
const server = app.listen(
  Number(process.env.API_PORT || 3001),
  process.env.API_HOST || "127.0.0.1",
  () => console.log("API Stargold iniciada."),
)
const cleanup = setInterval(() => {
  pool
    .execute("DELETE FROM sessions WHERE expires_at <= UTC_TIMESTAMP()")
    .catch((error) => console.error("Falha ao limpar sessões:", error.code))
}, 3600000)
cleanup.unref()
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    clearInterval(cleanup)
    server.close(async () => {
      await pool.end()
      process.exit(0)
    })
  })
}
