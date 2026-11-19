import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { setTimeout as delay } from "node:timers/promises"
import mysql from "mysql2/promise"
import { migrate } from "./db.mjs"
import { createApp } from "./app.mjs"
import { hashPassword } from "./auth.mjs"

// All integration data lives in a disposable container, never in the configured database.
const container = `stargold-test-${randomBytes(6).toString("hex")}`
const password = randomBytes(24).toString("hex")
const origin = "http://stargold.test"
let pool,
  server,
  base,
  factoryCookie,
  bankCookie,
  otherCookie,
  cutId,
  otherCutId,
  shipmentId
let started = false
before(
  async () => {
    execFileSync(
      "docker",
      [
        "run",
        "--rm",
        "-d",
        "--name",
        container,
        "-e",
        "MYSQL_ROOT_PASSWORD",
        "-e",
        "MYSQL_DATABASE=stargold_test",
        "-p",
        "127.0.0.1::3306",
        process.env.MYSQL_TEST_IMAGE || "mysql:8.4",
      ],
      {
        env: { ...process.env, MYSQL_ROOT_PASSWORD: password },
        timeout: 180000,
        stdio: ["ignore", "pipe", "pipe"],
      },
    )
    started = true
    const port = Number(
      execFileSync(
        "docker",
        [
          "inspect",
          "--format",
          '{{(index (index .NetworkSettings.Ports "3306/tcp") 0).HostPort}}',
          container,
        ],
        { encoding: "utf8" },
      ).trim(),
    )
    pool = mysql.createPool({
      host: "127.0.0.1",
      port,
      user: "root",
      password,
      database: "stargold_test",
      dateStrings: true,
      connectionLimit: 8,
    })
    let ready = false
    for (let attempt = 0; attempt < 90; attempt++) {
      try {
        await pool.query("SELECT 1")
        ready = true
        break
      } catch {
        await delay(1000)
      }
    }
    assert.equal(ready, true, "MySQL deve iniciar para os testes")
    await migrate(pool)
    await migrate(pool)
    await pool.execute(
      "INSERT INTO users (name, email, password_hash, role) VALUES ('Admin', 'admin@test.com', ?, 'factory')",
      [await hashPassword("Administrador123!")],
    )
    server = createApp(pool, { origin }).listen(0, "127.0.0.1")
    await new Promise((resolve) => server.once("listening", resolve))
    base = `http://127.0.0.1:${server.address().port}`
  },
  { timeout: 300000 },
)
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  if (pool) await pool.end()
  if (started)
    execFileSync("docker", ["stop", container], {
      stdio: "ignore",
      timeout: 30000,
    })
})
async function request(
  path,
  { method = "GET", body, cookie, from = origin } = {},
) {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      Origin: from,
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  return {
    status: response.status,
    body: await response.json(),
    cookie: response.headers.get("set-cookie"),
  }
}
const factoryRequest = (path, method = "GET", body) =>
  request(path, { method, body, cookie: factoryCookie })
const newCut = (bank, total = 200) => ({
  model: "Moletom Canguru",
  color: "Preto",
  size: "P, M",
  total,
  bank,
  due: "2026-10-10",
})

test("login, cookies e rejeição de acesso anônimo e origem não confiável", async () => {
  assert.equal((await request("/data")).status, 401)
  assert.equal(
    (
      await request("/auth/login", {
        method: "POST",
        body: { email: "admin@test.com", password: "errada" },
      })
    ).status,
    401,
  )
  assert.equal(
    (
      await request("/auth/login", {
        method: "POST",
        from: "https://evil.test",
        body: { email: "admin@test.com", password: "Administrador123!" },
      })
    ).status,
    403,
  )
  const login = await request("/auth/login", {
    method: "POST",
    body: { email: "ADMIN@test.com", password: "Administrador123!" },
  })
  assert.equal(login.status, 200)
  assert.equal(login.body.user.role, "factory")
  assert.equal(login.body.user.password_hash, undefined)
  assert.match(login.cookie, /HttpOnly/)
  assert.match(login.cookie, /SameSite=Strict/)
  factoryCookie = login.cookie.split(";")[0]
  assert.equal((await factoryRequest("/auth/me")).status, 200)
  const [sessions] = await pool.query("SELECT token_hash FROM sessions")
  assert.notEqual(sessions[0].token_hash, factoryCookie.split("=")[1])
})
test("cadastro atômico de bancas e contas, validação e catálogo", async () => {
  const first = {
    name: "Banca Ana",
    userName: "Ana",
    email: "ana@test.com",
    password: "SenhaDaBanca123!",
  }
  assert.equal(
    (await factoryRequest("/banks", "POST", { ...first, password: "curta" }))
      .status,
    400,
  )
  assert.equal((await factoryRequest("/banks", "POST", first)).status, 201)
  assert.equal(
    (
      await factoryRequest("/banks", "POST", {
        ...first,
        name: "Não deve existir",
      })
    ).status,
    409,
  )
  const [banks] = await pool.query("SELECT name FROM banks")
  assert.deepEqual(
    banks.map((b) => b.name),
    ["Banca Ana"],
  )
  assert.equal(
    (
      await factoryRequest("/banks", "POST", {
        name: "Banca Maria",
        userName: "Maria",
        email: "maria@test.com",
        password: "SenhaDaBanca123!",
      })
    ).status,
    201,
  )
  bankCookie = (
    await request("/auth/login", {
      method: "POST",
      body: { email: "ana@test.com", password: "SenhaDaBanca123!" },
    })
  ).cookie.split(";")[0]
  otherCookie = (
    await request("/auth/login", {
      method: "POST",
      body: { email: "maria@test.com", password: "SenhaDaBanca123!" },
    })
  ).cookie.split(";")[0]
  assert.equal(
    (
      await factoryRequest("/catalog", "POST", {
        kind: "colors",
        value: "Verde",
      })
    ).status,
    201,
  )
  const [catalogRow] = await pool.query(
    "SELECT id FROM catalog WHERE kind = 'colors' AND value = 'Verde' LIMIT 1",
  )
  assert.equal(
    (
      await factoryRequest(`/catalog/${catalogRow[0].id}`, "PATCH", {
        value: "Verde escuro",
      })
    ).status,
    200,
  )
  assert.equal(
    (
      await factoryRequest(`/catalog/${catalogRow[0].id}`, "DELETE")
    ).status,
    200,
  )
  assert.equal(
    (
      await factoryRequest("/catalog", "POST", {
        kind: "colors",
        value: "Verde",
      })
    ).status,
    409,
  )
  assert.equal(
    (
      await factoryRequest("/settings", "PATCH", {
        factoryName: "Fábrica Stargold",
      })
    ).status,
    200,
  )
})
test("cortes usam IDs do banco e validam catálogo, tamanhos, data e quantidade", async () => {
  for (const invalid of [
    { total: 0 },
    { total: 1.5 },
    { size: "inexistente" },
    { bank: "inexistente" },
    { due: "2026-02-30" },
    { model: "inexistente" },
  ]) {
    assert.equal(
      (
        await factoryRequest("/cuts", "POST", {
          ...newCut("Banca Ana"),
          ...invalid,
        })
      ).status,
      400,
    )
  }
  cutId = (await factoryRequest("/cuts", "POST", newCut("Banca Ana"))).body.id
  otherCutId = (await factoryRequest("/cuts", "POST", newCut("Banca Maria")))
    .body.id
  assert.notEqual(cutId, otherCutId)
  assert.equal(
    (
      await factoryRequest("/cuts", "POST", {
        ...newCut("Banca Ana", 150),
        size: "P, M, G",
      })
    ).status,
    201,
  )
  const splitCuts = (await factoryRequest("/data")).body.cuts.filter(
    (cut) => cut.model === "Moletom Canguru" && cut.color === "Preto" && cut.bank === "Banca Ana" && cut.due === "2026-10-10",
  )
  assert.deepEqual(
    splitCuts.map((cut) => ({ size: cut.size, total: cut.total })).sort((a, b) =>
      a.size.localeCompare(b.size),
    ),
    [
      { size: "G", total: 50 },
      { size: "M", total: 50 },
      { size: "P", total: 50 },
    ],
  )
  assert.equal(
    (await factoryRequest("/shipments", "POST", { cutId, quantity: 1 })).status,
    403,
  )
})
test("banca só recebe seus dados e não pode administrar ou dar baixa", async () => {
  for (const [path, method, body] of [
    ["/banks", "POST", {}],
    ["/cuts", "POST", newCut("Banca Ana")],
    ["/catalog", "POST", {}],
    ["/settings", "PATCH", {}],
    ["/receipts", "POST", { cutId, quantity: 10 }],
  ]) {
    assert.equal(
      (await request(path, { cookie: bankCookie, method, body })).status,
      403,
    )
  }
  assert.equal(
    (
      await request("/shipments", {
        cookie: bankCookie,
        method: "POST",
        body: { cutId: otherCutId, quantity: 50 },
      })
    ).status,
    404,
  )
  assert.equal(
    (
      await request("/shipments", {
        cookie: bankCookie,
        method: "POST",
        body: { cutId, quantity: -1 },
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await request("/shipments", {
        cookie: bankCookie,
        method: "POST",
        body: { cutId, quantity: 100 },
      })
    ).status,
    201,
  )
  const own = (await request("/data", { cookie: bankCookie })).body
  assert.deepEqual(
    own.cuts.map((c) => c.id),
    [cutId],
  )
  assert.deepEqual(own.banks, ["Banca Ana"])
  assert.equal(
    own.activities.every((a) => !a.description.includes("Maria")),
    true,
  )
  assert.equal(own.cuts[0].received, 0)
  shipmentId = own.shipments[0].id
  assert.equal(
    (await request("/data", { cookie: otherCookie })).body.shipments.length,
    0,
  )
})
test("confirmação concorrente contabiliza uma remessa uma única vez", async () => {
  assert.equal(
    (
      await factoryRequest("/receipts", "POST", {
        cutId,
        shipmentId,
        quantity: 99,
      })
    ).status,
    409,
  )
  assert.equal(
    (
      await factoryRequest("/receipts", "POST", {
        cutId: otherCutId,
        shipmentId,
        quantity: 100,
      })
    ).status,
    404,
  )
  const responses = await Promise.all(
    [1, 2].map(() =>
      factoryRequest("/receipts", "POST", { cutId, shipmentId, quantity: 100 }),
    ),
  )
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409])
  const data = (await factoryRequest("/data")).body
  assert.equal(data.cuts.find((c) => c.id === cutId).received, 100)
  assert.equal(
    data.shipments.find((s) => s.id === shipmentId).status,
    "confirmed",
  )
})
test("baixa direta permite 201 de 200 somente com confirmação explícita", async () => {
  const receipt = { cutId, quantity: 101 }
  assert.equal((await factoryRequest("/receipts", "POST", receipt)).status, 409)
  assert.equal(
    (await factoryRequest("/data")).body.cuts.find((c) => c.id === cutId)
      .received,
    100,
  )
  assert.equal(
    (
      await factoryRequest("/receipts", "POST", {
        ...receipt,
        allowExcess: true,
      })
    ).status,
    201,
  )
  const data = (await request("/data", { cookie: bankCookie })).body
  assert.equal(data.cuts[0].received, 201)
  assert.equal(data.shipments[0].direct, true)
  const [audit] = await pool.query(
    "SELECT excess_confirmed, confirmed_by FROM shipments WHERE direct = TRUE",
  )
  assert.equal(audit[0].excess_confirmed, 1)
  assert.ok(audit[0].confirmed_by)
  assert.equal(
    (await factoryRequest("/data")).body.factoryName,
    "Fábrica Stargold",
  )
})
test("logout e expiração revogam acesso no servidor", async () => {
  assert.equal(
    (await request("/auth/logout", { cookie: bankCookie, method: "POST" }))
      .status,
    200,
  )
  assert.equal((await request("/data", { cookie: bankCookie })).status, 401)
  await pool.query(
    "UPDATE sessions SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)",
  )
  assert.equal((await factoryRequest("/data")).status, 401)
})
