import { z } from "zod"
import { createPool, migrate } from "./db.mjs"
import { hashPassword } from "./auth.mjs"

const pool = createPool()
try {
  await migrate(pool)
  const [existing] = await pool.query(
    "SELECT id FROM users WHERE role = 'factory' LIMIT 1",
  )
  if (!existing.length) {
    const input = z
      .object({
        email: z
          .string()
          .trim()
          .email()
          .max(254)
          .transform((v) => v.toLowerCase()),
        password: z.string().min(12).max(128),
        name: z.string().trim().min(1).max(80),
      })
      .parse({
        email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD,
        name: process.env.ADMIN_NAME || "Administrador",
      })
    await pool.execute(
      "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'factory')",
      [input.name, input.email, await hashPassword(input.password)],
    )
    console.log(
      "Administrador criado. Remova ADMIN_PASSWORD do ambiente após a inicialização.",
    )
  }
  console.log("Banco inicializado.")
} catch (error) {
  console.error(
    error instanceof z.ZodError
      ? "Configure ADMIN_EMAIL e ADMIN_PASSWORD (mínimo 12 caracteres)."
      : `Falha ao inicializar: ${error.code || error.message}`,
  )
  process.exitCode = 1
} finally {
  await pool.end()
}
