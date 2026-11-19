import { test } from "node:test"
import assert from "node:assert/strict"
import { hashPassword, verifyPassword, hashToken, newToken } from "./auth.mjs"

test("senhas são salgadas e verificadas sem armazenar texto puro", async () => {
  const password = "Senha de teste segura 123"
  const first = await hashPassword(password)
  const second = await hashPassword(password)
  assert.notEqual(first, second)
  assert.equal(first.includes(password), false)
  assert.equal(await verifyPassword(password, first), true)
  assert.equal(await verifyPassword("senha incorreta", first), false)
  assert.equal(await verifyPassword(password, "invalid"), false)
})
test("tokens de sessão são aleatórios e armazenados como hash", () => {
  const token = newToken()
  assert.match(token, /^[a-f0-9]{64}$/)
  assert.notEqual(token, newToken())
  assert.notEqual(hashToken(token), token)
  assert.equal(hashToken(token), hashToken(token))
})
