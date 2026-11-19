import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto"
import { promisify } from "node:util"

const scrypt = promisify(scryptCallback)
export const hashToken = (token) =>
  createHash("sha256").update(token).digest("hex")
export const newToken = () => randomBytes(32).toString("hex")
export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex")
  const hash = await scrypt(password, salt, 64)
  return `scrypt:${salt}:${hash.toString("hex")}`
}
export async function verifyPassword(password, stored) {
  const [algorithm, salt, value] = stored.split(":")
  if (algorithm !== "scrypt" || !salt || !value) return false
  const expected = Buffer.from(value, "hex")
  const actual = await scrypt(password, salt, 64)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
