import express from "express"
import helmet from "helmet"
import rateLimit from "express-rate-limit"
import { z } from "zod"
import { hashPassword, verifyPassword, newToken, hashToken } from "./auth.mjs"
import { transaction } from "./db.mjs"

const positive = z.number().int().min(1).max(1000000)
const text = (max) => z.string().trim().min(1).max(max)
const localDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 16) === value
  })
const garmentIconValues = [
  "hoodie",
  "zip-hoodie",
  "crewneck",
  "pants",
  "shorts",
  "cropped-zip-hoodie",
]
const garmentIcon = z.enum(garmentIconValues)
const inferGarmentIcon = (value) => {
  const model = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
  if (model.includes("cropped")) return "cropped-zip-hoodie"
  if (model.includes("bermuda") || model.includes("shorts")) return "shorts"
  if (model.includes("calca") || model.includes("pants")) return "pants"
  if (model.includes("zip") || model.includes("ziper")) return "zip-hoodie"
  if (model.includes("careca") || model.includes("basico")) return "crewneck"
  return "hoodie"
}
const credentials = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((s) => s.toLowerCase()),
  password: z.string().min(1).max(128),
})
const bankSchema = z.object({
  name: text(60),
  userName: text(80),
  email: credentials.shape.email,
  password: z.string().min(12).max(128),
})
const cutSchema = z.object({
  model: text(50),
  color: text(50),
  size: text(500),
  total: positive,
  bank: z.string().max(60).trim().optional().transform((value) => value || ""),
  due: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((v) => {
      const date = new Date(`${v}T00:00:00Z`)
      return (
        !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === v
      )
    }),
})
const receiptSchema = z.object({
  cutId: z.string().regex(/^\d+$/),
  quantity: positive,
  shipmentId: z
    .string()
    .regex(/^R\d+$/)
    .optional(),
  allowExcess: z.boolean().default(false),
})
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status })
}
const splitTotals = (total, sizes) => {
  const base = Math.floor(total / sizes.length)
  const remainder = total % sizes.length
  return sizes.map((size, index) => ({
    size,
    total: base + (index < remainder ? 1 : 0),
  }))
}
const publicUser = (u) => ({
  id: String(u.id),
  name: u.name,
  role: u.role,
  bank: u.bank || null,
})
const cuttingNoteId = z.string().regex(/^[1-9]\d{0,14}$/)
const cuttingNote = (row) => ({ id: String(row.id), text: row.note_text, done: Boolean(row.done) })
const dateLabel = (value) =>
  new Date(`${value.replace(" ", "T")}Z`).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  })
const cookieName = "stargold_session"
const sessionOptions = {
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.NODE_ENV === "production",
  path: "/api",
}

export function createApp(pool, { origin = process.env.APP_ORIGIN } = {}) {
  if (!origin)
    throw new Error("Configure APP_ORIGIN com a origem pública do aplicativo.")
  const allowedOrigins = new Set(
    origin
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
      .map((value) => new URL(value).origin),
  )
  if (!allowedOrigins.size)
    throw new Error("Configure ao menos uma origem válida em APP_ORIGIN.")
  const app = express()
  app.disable("x-powered-by")
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS || 0)
  if (!Number.isInteger(proxyHops) || proxyHops < 0 || proxyHops > 5)
    throw new Error("TRUST_PROXY_HOPS deve ser um inteiro entre 0 e 5.")
  if (proxyHops) app.set("trust proxy", proxyHops)
  app.use(helmet())
  app.use(
    "/api",
    rateLimit({
      windowMs: 60000,
      limit: 240,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        message: "Muitas solicitações. Tente novamente em um minuto.",
      },
    }),
  )
  app.use(express.json({ limit: "16kb" }))
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store")
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      !allowedOrigins.has(req.get("origin") || "")
    )
      return res
        .status(403)
        .json({ message: "Origem da solicitação não permitida." })
    next()
  })
  app.get("/api/health", async (_req, res) => {
    await pool.query("SELECT 1")
    res.json({ ok: true })
  })
  const loginLimiter = rateLimit({
    windowMs: 15 * 60000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message: "Muitas tentativas de acesso. Aguarde 15 minutos." },
  })
  app.post("/api/auth/login", loginLimiter, async (req, res) => {
    const input = credentials.parse(req.body)
    const [users] = await pool.execute(
      "SELECT u.*, b.name AS bank FROM users u LEFT JOIN banks b ON b.id = u.bank_id WHERE u.email = ?",
      [input.email],
    )
    const user = users[0]
    // Perform the same expensive verification when the account does not exist.
    const dummy = "scrypt:00000000000000000000000000000000:" + "00".repeat(64)
    const valid = await verifyPassword(
      input.password,
      user?.password_hash || dummy,
    )
    if (!user || !valid) fail(401, "E-mail ou senha inválidos.")
    const token = newToken()
    await pool.execute(
      "DELETE FROM sessions WHERE expires_at <= UTC_TIMESTAMP()",
    )
    const previous = req.headers.cookie
      ?.split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1)
    if (previous)
      await pool.execute("DELETE FROM sessions WHERE token_hash = ?", [
        hashToken(previous),
      ])
    await pool.execute(
      "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 12 HOUR))",
      [hashToken(token), user.id],
    )
    res.cookie(cookieName, token, { ...sessionOptions, maxAge: 12 * 3600000 })
    res.json({ user: publicUser(user) })
  })
  app.use("/api", async (req, _res, next) => {
    const token = req.headers.cookie
      ?.split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1)
    if (!token || !/^[a-f0-9]{64}$/.test(token))
      fail(401, "Entre na sua conta para continuar.")
    const [users] = await pool.execute(
      "SELECT u.*, b.name AS bank FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN banks b ON b.id = u.bank_id WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()",
      [hashToken(token)],
    )
    if (!users[0]) fail(401, "Sua sessão expirou. Entre novamente.")
    req.user = users[0]
    req.sessionToken = token
    next()
  })
  const factory = (req, _res, next) => {
    if (req.user.role !== "factory")
      fail(403, "Esta operação é exclusiva da fábrica.")
    next()
  }
  app.get("/api/auth/me", (req, res) =>
    res.json({ user: publicUser(req.user) }),
  )
  app.post("/api/auth/logout", async (req, res) => {
    await pool.execute("DELETE FROM sessions WHERE token_hash = ?", [
      hashToken(req.sessionToken),
    ])
    res.clearCookie(cookieName, sessionOptions).json({ ok: true })
  })
  app.get("/api/data", async (req, res) => {
    const data = await transaction(pool, async (db) => {
      const isBank = req.user.role === "bank"
      const scope = isBank ? " WHERE c.bank_id = ?" : ""
      const params = isBank ? [req.user.bank_id] : []
      const [cuts] = await db.execute(
        `SELECT c.*, b.name AS bank FROM cuts c LEFT JOIN banks b ON b.id = c.bank_id${scope} ORDER BY c.id DESC`,
        params,
      )
      const [shipments] = await db.execute(
        `SELECT s.* FROM shipments s JOIN cuts c ON c.id = s.cut_id${scope} ORDER BY s.id DESC`,
        params,
      )
      const [milestones] = await db.execute(
        `SELECT m.* FROM cut_milestones m JOIN cuts c ON c.id = m.cut_id${scope} ORDER BY m.due_at, m.id`,
        params,
      )
      const [issues] = await db.execute(
        `SELECT i.*, reporter.name AS reporter FROM cut_issues i JOIN cuts c ON c.id = i.cut_id JOIN users reporter ON reporter.id = i.reported_by${scope} ORDER BY i.created_at DESC, i.id DESC`,
        params,
      )
      const [activities] = await db.execute(
        `SELECT a.* FROM activities a JOIN cuts c ON c.id = a.cut_id${scope} ORDER BY a.id DESC LIMIT 100`,
        params,
      )
      const [catalogRows] = await db.query(
        "SELECT kind, value, icon FROM catalog ORDER BY id",
      )
      const [banks] = await db.execute(
        `SELECT name FROM banks${isBank ? " WHERE id = ?" : ""} ORDER BY id`,
        params,
      )
      const [settings] = await db.query(
        "SELECT factory_name, low_work_threshold FROM settings WHERE id = 1",
      )
      const catalog = { models: [], colors: [], sizes: [], modelIcons: {} }
      for (const item of catalogRows) {
        if (item.kind === "models") {
          catalog.models.push(item.value)
          catalog.modelIcons[item.value] = garmentIconValues.includes(item.icon)
            ? item.icon
            : inferGarmentIcon(item.value)
        } else {
          catalog[item.kind].push(item.value)
        }
      }
      return {
        cuts: cuts.map((c) => ({
          id: String(c.id),
          model: c.model,
          color: c.color,
          size: c.size,
          total: c.total,
          received: c.received,
          discarded: shipments.filter(s => String(s.cut_id) === String(c.id) && s.status === "deleted").reduce((sum, s) => sum + s.quantity, 0),
          pending: shipments.filter(s => String(s.cut_id) === String(c.id) && s.status === "pending").reduce((sum, s) => sum + s.quantity, 0),
          closedAt: c.closed_at,
          closeReason: c.close_reason,
          bank: c.bank || "",
          due: c.due,
        })),
        shipments: shipments.filter(s => s.status !== "deleted").map((s) => ({
          id: `R${s.id}`,
          cutId: String(s.cut_id),
          quantity: s.quantity,
          status: s.status,
          date: dateLabel(s.created_at),
          confirmedAt: s.confirmed_at || null,
          direct: !!s.direct,
        })),
        milestones: milestones.map((m) => ({
          id: String(m.id),
          cutId: String(m.cut_id),
          targetQuantity: m.target_quantity,
          dueAt: m.due_at,
        })),
        issues: issues.map((i) => ({
          id: String(i.id),
          cutId: String(i.cut_id),
          title: i.title,
          description: i.description,
          status: i.status,
          reporter: i.reporter,
          createdAt: dateLabel(i.created_at),
          resolvedAt: i.resolved_at ? dateLabel(i.resolved_at) : null,
        })),
        activities: activities.map((a) => ({
          id: String(a.id),
          title: a.title,
          description: a.description,
          type: a.type,
          time: dateLabel(a.created_at),
        })),
        catalog,
        banks: banks.map((b) => b.name),
        bankAccounts: isBank
          ? []
          : (await db.execute(
              "SELECT u.id, u.name AS user_name, u.email, b.name AS bank_name FROM users u JOIN banks b ON b.id = u.bank_id WHERE u.role = 'bank' ORDER BY b.id, u.id",
            ))[0].map((account) => ({
              id: String(account.id),
              bank: account.bank_name,
              userName: account.user_name,
              email: account.email,
            })),
        factoryName: settings[0].factory_name,
        lowWorkThreshold: settings[0].low_work_threshold,
      }
    })
    res.json(data)
  })
  app.get("/api/cutting-notes", factory, async (_req, res) => {
    const [rows] = await pool.query("SELECT id, note_text, done FROM cutting_notes ORDER BY id DESC")
    res.json(rows.map(cuttingNote))
  })
  app.post("/api/cutting-notes", factory, async (req, res) => {
    const input = z.object({ text: text(1000) }).parse(req.body)
    const [result] = await pool.execute("INSERT INTO cutting_notes (note_text) VALUES (?)", [input.text])
    res.status(201).json({ id: String(result.insertId), text: input.text, done: false })
  })
  app.patch("/api/cutting-notes/:id", factory, async (req, res) => {
    const id = cuttingNoteId.parse(req.params.id)
    const input = z.object({ text: text(1000).optional(), done: z.boolean().optional() })
      .refine(value => value.text !== undefined || value.done !== undefined).parse(req.body)
    const note = await transaction(pool, async (db) => {
      const [rows] = await db.execute("SELECT id, note_text, done FROM cutting_notes WHERE id = ? FOR UPDATE", [id])
      if (!rows[0]) fail(404, "Anotação não encontrada.")
      const next = { id, text: input.text ?? rows[0].note_text, done: input.done ?? Boolean(rows[0].done) }
      await db.execute("UPDATE cutting_notes SET note_text = ?, done = ? WHERE id = ?", [next.text, next.done, id])
      return next
    })
    res.json(note)
  })
  app.delete("/api/cutting-notes/:id", factory, async (req, res) => {
    const id = cuttingNoteId.parse(req.params.id)
    const [result] = await pool.execute("DELETE FROM cutting_notes WHERE id = ?", [id])
    if (!result.affectedRows) fail(404, "Anotação não encontrada.")
    res.json({ ok: true })
  })
  app.post("/api/admins", factory, async (req, res) => {
    const input = z.object({
      name: text(80),
      email: credentials.shape.email,
      password: bankSchema.shape.password,
    }).parse(req.body)
    await pool.execute(
      "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'factory')",
      [input.name, input.email, await hashPassword(input.password)],
    )
    res.status(201).json({ ok: true })
  })
  app.post("/api/banks", factory, async (req, res) => {
    const input = bankSchema.parse(req.body)
    const hash = await hashPassword(input.password)
    await transaction(pool, async (db) => {
      const [bank] = await db.execute("INSERT INTO banks (name) VALUES (?)", [
        input.name,
      ])
      await db.execute(
        "INSERT INTO users (name, email, password_hash, role, bank_id) VALUES (?, ?, ?, 'bank', ?)",
        [input.userName, input.email, hash, bank.insertId],
      )
    })
    res.status(201).json({ ok: true })
  })
  app.patch("/api/banks/access", factory, async (req, res) => {
    const input = z
      .object({
        userId: z.string().regex(/^\d+$/).max(20),
        email: credentials.shape.email,
        password: z.string().min(12).max(128).optional(),
      })
      .parse(req.body)
    const passwordHash = input.password
      ? await hashPassword(input.password)
      : null
    await transaction(pool, async (db) => {
      const [accounts] = await db.execute(
        "SELECT id FROM users WHERE id = ? AND role = 'bank' FOR UPDATE",
        [input.userId],
      )
      if (!accounts[0]) fail(404, "Conta de banca não encontrada.")
      await db.execute(
        "UPDATE users SET email = ?, password_hash = COALESCE(?, password_hash) WHERE id = ? AND role = 'bank'",
        [input.email, passwordHash, input.userId],
      )
      await db.execute("DELETE FROM sessions WHERE user_id = ?", [input.userId])
    })
    res.json({ ok: true })
  })
  app.delete("/api/banks", factory, async (req, res) => {
    const input = z.object({ name: text(60) }).parse(req.body)
    await transaction(pool, async (db) => {
      const [banks] = await db.execute("SELECT id FROM banks WHERE name = ?", [
        input.name,
      ])
      const bank = banks[0]
      if (!bank) fail(404, "Banca não encontrada.")
      const [cuts] = await db.execute("SELECT id FROM cuts WHERE bank_id = ?", [
        bank.id,
      ])
      const cutIds = cuts.map((cut) => cut.id)
      if (cutIds.length) {
        await db.execute(
          `DELETE FROM shipments WHERE cut_id IN (${cutIds.map(() => "?").join(",")})`,
          cutIds,
        )
        await db.execute(
          `DELETE FROM activities WHERE cut_id IN (${cutIds.map(() => "?").join(",")})`,
          cutIds,
        )
      }
      await db.execute("DELETE FROM users WHERE bank_id = ?", [bank.id])
      await db.execute("DELETE FROM cuts WHERE bank_id = ?", [bank.id])
      await db.execute("DELETE FROM banks WHERE id = ?", [bank.id])
    })
    res.json({ ok: true })
  })
  app.get("/api/catalog", async (req, res) => {
    const kind = req.query.kind
    const [catalogRows] = await pool.query(
      "SELECT kind, value FROM catalog ORDER BY id",
    )
    const catalog = { models: [], colors: [], sizes: [] }
    for (const item of catalogRows) catalog[item.kind].push(item.value)
    if (typeof kind === "string" && kind in catalog) {
      return res.json(catalog[kind])
    }
    res.json(catalog)
  })
  app.post("/api/catalog", factory, async (req, res) => {
    const input = z
      .object({
        kind: z.enum(["models", "colors", "sizes"]),
        value: text(50),
        icon: garmentIcon.optional(),
      })
      .parse(req.body)
    const icon =
      input.kind === "models"
        ? input.icon || inferGarmentIcon(input.value)
        : null
    await pool.execute(
      "INSERT INTO catalog (kind, value, icon) VALUES (?, ?, ?)",
      [input.kind, input.value, icon],
    )
    res.status(201).json({ ok: true })
  })
  app.patch("/api/catalog", factory, async (req, res) => {
    const input = z
      .object({
        kind: z.enum(["models", "colors", "sizes"]),
        value: text(50),
        nextValue: text(50).optional(),
        newValue: text(50).optional(),
        icon: garmentIcon.optional(),
      })
      .parse(req.body)
    const nextValue = input.nextValue ?? input.newValue ?? input.value
    const [rows] = await pool.execute(
      "SELECT kind, value, icon FROM catalog WHERE id = ? OR (kind = ? AND value = ?)",
      [
        Number.isInteger(Number(req.body?.id)) ? Number(req.body.id) : -1,
        input.kind,
        input.value,
      ],
    )
    const row = rows[0]
    if (!row) fail(404, "Item do catálogo não encontrado.")
    const [existing] = await pool.execute(
      "SELECT id FROM catalog WHERE kind = ? AND value = ? AND id <> ?",
      [input.kind, nextValue, row.id],
    )
    if (existing[0]) fail(409, "Essa opção já está cadastrada.")
    const nextIcon =
      input.kind === "models"
        ? input.icon || row.icon || inferGarmentIcon(nextValue)
        : row.icon
    await pool.execute(
      "UPDATE catalog SET value = ?, icon = ? WHERE id = ?",
      [nextValue, nextIcon, row.id],
    )
    res.json({ ok: true })
  })
  app.delete("/api/catalog", factory, async (req, res) => {
    const input = z
      .object({ kind: z.enum(["models", "colors", "sizes"]), value: text(50) })
      .parse(req.body)
    const [rows] = await pool.execute(
      "SELECT id FROM catalog WHERE kind = ? AND value = ? LIMIT 1",
      [input.kind, input.value],
    )
    if (!rows[0]) fail(404, "Item do catálogo não encontrado.")
    await pool.execute("DELETE FROM catalog WHERE id = ?", [rows[0].id])
    res.json({ ok: true })
  })
  app.patch("/api/settings", factory, async (req, res) => {
    const input = z
      .object({
        factoryName: text(80).optional(),
        lowWorkThreshold: z.number().int().min(0).max(1000000).optional(),
      })
      .refine(
        (value) =>
          value.factoryName !== undefined ||
          value.lowWorkThreshold !== undefined,
      )
      .parse(req.body)
    const [settings] = await pool.query(
      "SELECT factory_name, low_work_threshold FROM settings WHERE id = 1",
    )
    await pool.execute(
      "UPDATE settings SET factory_name = ?, low_work_threshold = ? WHERE id = 1",
      [
        input.factoryName ?? settings[0].factory_name,
        input.lowWorkThreshold ?? settings[0].low_work_threshold,
      ],
    )
    res.json({ ok: true })
  })
  app.post("/api/cuts", factory, async (req, res) => {
    const input = cutSchema.parse(req.body)
    const result = await transaction(pool, async (db) => {
      let bankId = null
      if (input.bank) {
        const [banks] = await db.execute("SELECT id FROM banks WHERE name = ?", [
          input.bank,
        ])
        if (!banks[0]) fail(400, "Banca não cadastrada.")
        bankId = banks[0].id
      }
      const [catalog] = await db.query("SELECT kind, value FROM catalog")
      const sizes = input.size
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
      const uniqueSizes = [...new Set(sizes)]
      for (const [kind, values] of [
        ["models", [input.model]],
        ["colors", [input.color]],
        ["sizes", uniqueSizes],
      ]) {
        if (
          !values.length ||
          values.some(
            (v) =>
              !catalog.some((item) => item.kind === kind && item.value === v),
          )
        )
          fail(400, "Selecione opções válidas do catálogo.")
      }
      const distributed = splitTotals(input.total, uniqueSizes)
      const ids = []
      for (const [index, item] of distributed.entries()) {
        const [cut] = await db.execute(
          "INSERT INTO cuts (model, color, size, total, bank_id, due) VALUES (?, ?, ?, ?, ?, ?)",
          [
            input.model,
            input.color,
            item.size,
            item.total,
            bankId,
            input.due,
          ],
        )
        await db.execute(
          "INSERT INTO activities (cut_id, title, description, type) VALUES (?, 'Novo corte distribuído', ?, 'cut')",
          [
            cut.insertId,
            bankId
              ? `Corte #${cut.insertId} enviado para ${input.bank}${uniqueSizes.length > 1 ? ` (${item.size})` : ""}.`
              : `Corte #${cut.insertId} criado sem banca definida${uniqueSizes.length > 1 ? ` (${item.size})` : ""}.`,
          ],
        )
        ids.push(String(cut.insertId))
        if (index === 0) {
          ids[0] = String(cut.insertId)
        }
      }
      return { id: ids[0], ids }
    })
    res.status(201).json(result)
  })
  app.patch("/api/cuts", factory, async (req, res) => {
    const input = z
      .object({
        cutIds: z.array(z.string().regex(/^\d+$/)).min(1).max(500),
        bank: text(60),
      })
      .parse(req.body)
    await transaction(pool, async (db) => {
      const cutIds = [...new Set(input.cutIds)].map(Number)
      const placeholders = cutIds.map(() => "?").join(",")
      const [cuts] = await db.execute(
        `SELECT id, bank_id, received FROM cuts WHERE id IN (${placeholders}) FOR UPDATE`,
        cutIds,
      )
      if (cuts.length !== cutIds.length)
        fail(404, "Um ou mais cortes não foram encontrados.")
      if (cuts.some((cut) => cut.bank_id !== null || cut.received !== 0))
        fail(409, "Somente cortes disponíveis podem ser enviados para uma banca.")
      const [banks] = await db.execute("SELECT id FROM banks WHERE name = ?", [
        input.bank,
      ])
      if (!banks[0]) fail(400, "Banca não cadastrada.")
      for (const cut of cuts) {
        await db.execute("UPDATE cuts SET bank_id = ? WHERE id = ?", [
          banks[0].id,
          cut.id,
        ])
        await db.execute(
          "INSERT INTO activities (cut_id, title, description, type) VALUES (?, 'Corte enviado para banca', ?, 'cut')",
          [cut.id, `Corte #${cut.id} enviado para ${input.bank}.`],
        )
      }
    })
    res.json({ ok: true, count: new Set(input.cutIds).size })
  })
  app.delete("/api/cuts", factory, async (req, res) => {
    const input = z.object({ cutId: z.string().regex(/^\d+$/) }).parse(req.body)
    await transaction(pool, async (db) => {
      const [cutRows] = await db.execute("SELECT id FROM cuts WHERE id = ?", [
        Number(input.cutId),
      ])
      const cut = cutRows[0]
      if (!cut) fail(404, "Corte não encontrado.")
      await db.execute("DELETE FROM shipments WHERE cut_id = ?", [cut.id])
      await db.execute("DELETE FROM activities WHERE cut_id = ?", [cut.id])
      await db.execute("DELETE FROM cuts WHERE id = ?", [cut.id])
    })
    res.json({ ok: true })
  })
  app.post("/api/cuts/close", factory, async (req, res) => {
    const input = receiptSchema
      .pick({ cutId: true })
      .extend({ reason: z.string().trim().min(1).max(300) })
      .parse(req.body)
    await transaction(pool, async (db) => {
      const [cuts] = await db.execute(
        "SELECT * FROM cuts WHERE id = ? FOR UPDATE",
        [input.cutId],
      )
      const cut = cuts[0]
      if (!cut) fail(404, "Corte não encontrado.")
      if (cut.closed_at) return
      const missing = cut.total - cut.received
      if (!cut.bank_id || missing <= 0)
        fail(409, "Somente cortes distribuídos com peças pendentes podem ser encerrados com perda.")
      const [pending] = await db.execute(
        "SELECT id FROM shipments WHERE cut_id = ? AND status = 'pending' LIMIT 1",
        [cut.id],
      )
      if (pending.length)
        fail(409, "Confira as remessas pendentes antes de finalizar este corte.")
      await db.execute(
        "UPDATE cuts SET closed_at = UTC_TIMESTAMP(), close_reason = ? WHERE id = ?",
        [input.reason, cut.id],
      )
      await db.execute(
        "INSERT INTO activities (cut_id, title, description, type) VALUES (?, 'Corte finalizado com perda', ?, 'cut')",
        [cut.id, `Corte #${cut.id} encerrado com ${missing} peça(s) não recebida(s). Motivo: ${input.reason}`],
      )
    })
    res.json({ ok: true })
  })
  app.post("/api/cut-milestones", factory, async (req, res) => {
    const input = z
      .object({
        cutId: z.string().regex(/^\d+$/),
        targetQuantity: positive,
        dueAt: localDateTime,
      })
      .parse(req.body)
    const dueAt = `${input.dueAt.replace("T", " ")}:00`
    const milestone = await transaction(pool, async (db) => {
      const [cuts] = await db.execute(
        "SELECT id, total, closed_at FROM cuts WHERE id = ? FOR UPDATE",
        [Number(input.cutId)],
      )
      const cut = cuts[0]
      if (!cut) fail(404, "Corte não encontrado.")
      if (cut.closed_at) fail(409, "Este corte já foi finalizado.")
      if (input.targetQuantity > cut.total)
        fail(400, "A meta não pode ultrapassar a quantidade total do corte.")
      const [previousRows] = await db.execute(
        "SELECT target_quantity, due_at FROM cut_milestones WHERE cut_id = ? ORDER BY due_at DESC, id DESC LIMIT 1",
        [cut.id],
      )
      const previous = previousRows[0]
      if (
        previous &&
        (input.targetQuantity <= previous.target_quantity ||
          dueAt <= previous.due_at)
      )
        fail(400, "Cada etapa deve ter uma meta maior e um horário posterior à etapa anterior.")
      const [result] = await db.execute(
        "INSERT INTO cut_milestones (cut_id, target_quantity, due_at, created_by) VALUES (?, ?, ?, ?)",
        [cut.id, input.targetQuantity, dueAt, req.user.id],
      )
      return result.insertId
    })
    res.status(201).json({ id: String(milestone) })
  })
  app.delete("/api/cut-milestones", factory, async (req, res) => {
    const input = z.object({ milestoneId: z.string().regex(/^\d+$/) }).parse(req.body)
    const [result] = await pool.execute(
      "DELETE FROM cut_milestones WHERE id = ?",
      [Number(input.milestoneId)],
    )
    if (!result.affectedRows) fail(404, "Etapa não encontrada.")
    res.json({ ok: true })
  })
  app.post("/api/cut-issues", async (req, res) => {
    const input = z
      .object({
        cutId: z.string().regex(/^\d+$/),
        title: text(100),
        description: text(500),
      })
      .parse(req.body)
    const [cuts] = await pool.execute(
      "SELECT id, bank_id FROM cuts WHERE id = ?",
      [Number(input.cutId)],
    )
    const cut = cuts[0]
    if (
      !cut ||
      (req.user.role === "bank" &&
        String(cut.bank_id) !== String(req.user.bank_id))
    )
      fail(404, "Corte não encontrado.")
    const [result] = await pool.execute(
      "INSERT INTO cut_issues (cut_id, title, description, reported_by) VALUES (?, ?, ?, ?)",
      [cut.id, input.title, input.description, req.user.id],
    )
    res.status(201).json({ id: String(result.insertId) })
  })
  app.patch("/api/cut-issues", factory, async (req, res) => {
    const input = z.object({ issueId: z.string().regex(/^\d+$/) }).parse(req.body)
    const [result] = await pool.execute(
      "UPDATE cut_issues SET status = 'resolved', resolved_by = ?, resolved_at = UTC_TIMESTAMP() WHERE id = ? AND status = 'open'",
      [req.user.id, Number(input.issueId)],
    )
    if (!result.affectedRows) fail(404, "Problema aberto não encontrado.")
    res.json({ ok: true })
  })
  app.post("/api/shipments", async (req, res) => {
    if (req.user.role !== "bank")
      fail(403, "Somente a banca pode informar uma remessa.")
    const input = receiptSchema
      .pick({ cutId: true, quantity: true, allowExcess: true })
      .parse(req.body)
    await transaction(pool, async (db) => {
      const [cuts] = await db.execute(
        "SELECT * FROM cuts WHERE id = ? AND bank_id = ? FOR UPDATE",
        [input.cutId, req.user.bank_id],
      )
      if (!cuts[0]) fail(404, "Corte não encontrado.")
      if (cuts[0].closed_at) fail(409, "Este corte já foi finalizado.")
      const [pendingRows] = await db.execute("SELECT COALESCE(SUM(quantity), 0) AS quantity FROM shipments WHERE cut_id = ? AND status IN ('pending', 'deleted')", [input.cutId])
      const available = Math.max(0, cuts[0].total - cuts[0].received - Number(pendingRows[0].quantity))
      if (input.quantity > available && !input.allowExcess)
        fail(409, `Há apenas ${available} peça(s) disponíveis para envio. As remessas pendentes já estão reservadas. Confira e autorize o excedente se necessário.`)
      await db.execute(
        "INSERT INTO shipments (cut_id, quantity, status, created_by) VALUES (?, ?, 'pending', ?)",
        [input.cutId, input.quantity, req.user.id],
      )
      await db.execute(
        "INSERT INTO activities (cut_id, title, description, type) VALUES (?, 'Nova remessa para conferir', ?, 'send')",
        [
          input.cutId,
          `${req.user.bank} enviou ${input.quantity} peças do corte #${input.cutId}.`,
        ],
      )
    })
    res.status(201).json({ ok: true })
  })
  app.post("/api/shipments/:id/delete", factory, async (req, res) => {
    const id = z.string().regex(/^R\d+$/).parse(req.params.id).slice(1)
    await transaction(pool, async (db) => {
      const [lookup] = await db.execute("SELECT cut_id FROM shipments WHERE id = ?", [id])
      if (!lookup[0]) fail(404, "Remessa não encontrada.")
      // Use the same lock order as submission and confirmation.
      await db.execute("SELECT id FROM cuts WHERE id = ? FOR UPDATE", [lookup[0].cut_id])
      const [rows] = await db.execute("SELECT * FROM shipments WHERE id = ? FOR UPDATE", [id])
      const shipment = rows[0]
      if (shipment.status !== "pending") fail(409, "Esta remessa já foi conferida.")
      await db.execute("UPDATE shipments SET status = 'deleted', confirmed_by = ?, confirmed_at = UTC_TIMESTAMP() WHERE id = ?", [req.user.id, id])
      await db.execute("INSERT INTO activities (cut_id, title, description, type) VALUES (?, 'Remessa deletada', ?, 'receive')", [shipment.cut_id, `Remessa R${id} deletada. ${shipment.quantity} peças mantidas descontadas do saldo da banca, sem registrar recebimento.`])
    })
    res.json({ ok: true })
  })
  app.post("/api/receipts", factory, async (req, res) => {
    const input = receiptSchema.parse(req.body)
    await transaction(pool, async (db) => {
      const [cuts] = await db.execute(
        "SELECT * FROM cuts WHERE id = ? FOR UPDATE",
        [input.cutId],
      )
      const cut = cuts[0]
      if (!cut) fail(404, "Corte não encontrado.")
      if (cut.closed_at) fail(409, "Este corte já foi finalizado.")
      if (input.shipmentId) {
        const [shipments] = await db.execute(
          "SELECT * FROM shipments WHERE id = ? AND cut_id = ? FOR UPDATE",
          [input.shipmentId.slice(1), input.cutId],
        )
        const shipment = shipments[0]
        if (!shipment) fail(404, "Remessa não encontrada.")
        if (shipment.status !== "pending")
          fail(409, "Esta remessa já foi conferida.")
        if (shipment.quantity !== input.quantity)
          fail(409, "A quantidade deve ser igual à remessa enviada.")
      }
      const excess = cut.received + input.quantity > cut.total
      if (excess && !input.allowExcess)
        fail(
          409,
          "O recebimento excede o total do corte. Atualize os dados e confirme explicitamente o excedente.",
        )
      await db.execute("UPDATE cuts SET received = received + ? WHERE id = ?", [
        input.quantity,
        input.cutId,
      ])
      if (input.shipmentId) {
        await db.execute(
          "UPDATE shipments SET status = 'confirmed', confirmed_by = ?, confirmed_at = UTC_TIMESTAMP(), excess_confirmed = ? WHERE id = ?",
          [req.user.id, excess, input.shipmentId.slice(1)],
        )
      } else {
        await db.execute(
          "INSERT INTO shipments (cut_id, quantity, status, direct, created_by, confirmed_by, confirmed_at, excess_confirmed) VALUES (?, ?, 'confirmed', TRUE, ?, ?, UTC_TIMESTAMP(), ?)",
          [input.cutId, input.quantity, req.user.id, req.user.id, excess],
        )
      }
      await db.execute(
        "INSERT INTO activities (cut_id, title, description, type) VALUES (?, 'Recebimento confirmado', ?, 'receive')",
        [
          input.cutId,
          `${input.quantity} peças recebidas do corte #${input.cutId}${
            excess ? " — com excedente" : ""
          }.`,
        ],
      )
    })
    res.status(201).json({ ok: true })
  })
  app.use("/api", (_req, res) =>
    res.status(404).json({ message: "Recurso não encontrado." }),
  )
  app.use((error, _req, res, _next) => {
    if (error instanceof z.ZodError) return res.status(400).json({
        message:
          "Confira os campos informados. A senha de uma nova conta deve ter pelo menos 12 caracteres.",
      })
    if (error.code === "ER_DUP_ENTRY")
      return res
        .status(409)
        .json({ message: "Este nome ou e-mail já está cadastrado." })
    if (error.type === "entity.parse.failed")
      return res.status(400).json({ message: "Dados inválidos." })
    if (error.type === "entity.too.large")
      return res.status(413).json({ message: "Solicitação muito grande." })
    if (!error.status) console.error("Falha na API:", error.code || error.name)
    res.status(error.status || 500).json({
      message: error.status
        ? error.message
        : "Não foi possível concluir a operação. Tente novamente.",
    })
  })
  return app
}
