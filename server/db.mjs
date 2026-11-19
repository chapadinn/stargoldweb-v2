import mysql from "mysql2/promise"
import { readFile } from "node:fs/promises"

export function createPool() {
  for (const key of [
    "MYSQL_HOST",
    "MYSQL_USER",
    "MYSQL_DATABASE",
  ]) {
    if (!process.env[key])
      throw new Error(`Configure ${key} antes de iniciar a API.`)
  }
  return mysql.createPool({
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD || "",
    database: process.env.MYSQL_DATABASE,
    connectionLimit: 10,
    dateStrings: true,
    charset: "utf8mb4",
    ...(process.env.MYSQL_SSL === "true"
      ? { ssl: { rejectUnauthorized: true } }
      : {}),
  })
}
export async function migrate(pool) {
  const [existingCatalog] = await pool.execute(
    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'catalog'",
  )
  const seedCatalog = existingCatalog.length === 0
  const schema = await readFile(
    new URL("./schema.sql", import.meta.url),
    "utf8",
  )
  for (const statement of schema
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)) {
    await pool.query(statement)
  }
  const [shipmentStatus] = await pool.execute(
    "SELECT COLUMN_TYPE AS definition FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'shipments' AND COLUMN_NAME = 'status'",
  )
  if (!shipmentStatus[0]?.definition.includes("'deleted'")) {
    await pool.query("ALTER TABLE shipments MODIFY status ENUM('pending', 'confirmed', 'rejected', 'deleted') NOT NULL")
  }
  if (seedCatalog) {
    const defaults = [
      ["models", "Moletom Canguru", "hoodie"],
      ["models", "Moletom com Zíper", "zip-hoodie"],
      ["models", "Moletom Básico", "crewneck"],
      ["models", "Moletom Oversized", "hoodie"],
      ["colors", "Preto", null],
      ["colors", "Cinza mescla", null],
      ["colors", "Verde militar", null],
      ["colors", "Bege", null],
      ["colors", "Azul-marinho", null],
      ["colors", "Branco", null],
      ["sizes", "P", null],
      ["sizes", "M", null],
      ["sizes", "G", null],
      ["sizes", "GG", null],
      ["sizes", "XG", null],
    ]
    for (const item of defaults) {
      await pool.execute(
        "INSERT IGNORE INTO catalog (kind, value, icon) VALUES (?, ?, ?)",
        item,
      )
    }
  }
  const [columns] = await pool.execute(
    "SELECT IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cuts' AND COLUMN_NAME = 'bank_id'",
  )
  if (columns[0]?.IS_NULLABLE === "NO") {
    await pool.query("ALTER TABLE cuts MODIFY bank_id BIGINT UNSIGNED NULL")
  }
  const [closureColumns] = await pool.execute(
    "SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cuts' AND COLUMN_NAME IN ('closed_at', 'close_reason')",
  )
  for (const [name, definition] of [
    ["closed_at", "DATETIME NULL"],
    ["close_reason", "VARCHAR(300) NULL"],
  ]) {
    if (!closureColumns.some((column) => column.name === name)) {
      await pool.query(`ALTER TABLE cuts ADD COLUMN ${name} ${definition}`)
    }
  }
  const [catalogColumns] = await pool.execute(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'catalog' AND COLUMN_NAME = 'icon'",
  )
  if (!catalogColumns.length) {
    await pool.query("ALTER TABLE catalog ADD COLUMN icon VARCHAR(32) NULL AFTER value")
  }
  const [settingsColumns] = await pool.execute(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'settings' AND COLUMN_NAME = 'low_work_threshold'",
  )
  if (!settingsColumns.length) {
    await pool.query(
      "ALTER TABLE settings ADD COLUMN low_work_threshold INT UNSIGNED NOT NULL DEFAULT 100",
    )
  }
}
export async function transaction(pool, operation) {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const result = await operation(connection)
    await connection.commit()
    return result
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}
