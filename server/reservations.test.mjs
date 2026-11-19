import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from './app.mjs'

// Exercise the real HTTP routes with an isolated database double. MySQL locking
// is covered separately by app.test.mjs in its disposable MySQL container.
async function fixture(run) {
  const cut = { id: 1, bank_id: 7, total: 20, received: 0, closed_at: null }
  const shipments = []
  let role = 'bank'
  const db = {
    async execute(sql, args = []) {
      if (sql.includes('FROM sessions')) return [[{ id: 2, role, bank_id: 7, bank: 'Banca' }]]
      if (sql.startsWith('SELECT * FROM cuts')) return [[{ ...cut }]]
      if (sql.startsWith('SELECT id FROM cuts')) return [[{ id: 1 }]]
      if (sql.includes('SUM(quantity)')) return [[{ quantity: shipments.filter(s => ['pending', 'deleted'].includes(s.status)).reduce((n, s) => n + s.quantity, 0) }]]
      if (sql.startsWith('INSERT INTO shipments')) {
        shipments.push({ id: shipments.length + 1, cut_id: 1, quantity: args[1], status: 'pending' }); return [{}]
      }
      if (sql.startsWith('SELECT cut_id FROM shipments')) return [shipments.filter(s => s.id === Number(args[0])).map(s => ({ cut_id: s.cut_id }))]
      if (sql.startsWith('SELECT * FROM shipments')) return [shipments.filter(s => s.id === Number(args[0]) && (args[1] === undefined || s.cut_id === Number(args[1]))).map(s => ({ ...s }))]
      if (sql.startsWith('UPDATE shipments')) {
        shipments.find(s => s.id === Number(args.at(-1))).status = sql.includes("'deleted'") ? 'deleted' : 'confirmed'; return [{}]
      }
      if (sql.startsWith('UPDATE cuts SET received')) { cut.received += args[0]; return [{}] }
      if (sql.startsWith('INSERT INTO activities')) return [{}]
      throw Error('Unhandled SQL: ' + sql)
    },
    async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
    async getConnection() { return this },
  }
  const server = createApp(db, { origin: 'http://stargold.test' }).listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  async function post(path, body = {}) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method: 'POST', headers: { Origin: 'http://stargold.test', Cookie: `stargold_session=${'a'.repeat(64)}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    return { status: response.status, body: await response.json() }
  }
  try { await run({ post, cut, shipments, factory: () => { role = 'factory' }, bank: () => { role = 'bank' } }) }
  finally { await new Promise(resolve => server.close(resolve)) }
}

test('pending shipment reserves stock and prevents sending the same 20 twice', () => fixture(async ({ post, cut, shipments }) => {
  assert.equal((await post('/shipments', { cutId: '1', quantity: 20 })).status, 201)
  assert.equal(cut.received, 0)
  assert.equal((await post('/shipments', { cutId: '1', quantity: 20 })).status, 409)
  assert.equal(shipments.length, 1)
}))
test('factory deletion keeps stock deducted and cannot be repeated or confirmed', () => fixture(async ({ post, cut, shipments, factory, bank }) => {
  await post('/shipments', { cutId: '1', quantity: 20 })
  assert.equal((await post('/shipments/R1/delete')).status, 403)
  factory()
  assert.equal((await post('/shipments/R1/delete')).status, 200)
  assert.equal(shipments[0].status, 'deleted')
  assert.equal(cut.received, 0)
  assert.equal((await post('/shipments/R1/delete')).status, 409)
  assert.equal((await post('/receipts', { cutId: '1', shipmentId: 'R1', quantity: 20 })).status, 409)
  bank()
  assert.equal((await post('/shipments', { cutId: '1', quantity: 20 })).status, 409)
}))
test('confirmation deducts quantity exactly once', () => fixture(async ({ post, cut, shipments, factory }) => {
  await post('/shipments', { cutId: '1', quantity: 20 })
  factory()
  const receipt = { cutId: '1', shipmentId: 'R1', quantity: 20 }
  assert.equal((await post('/receipts', receipt)).status, 201)
  assert.equal((await post('/receipts', receipt)).status, 409)
  assert.equal((await post('/shipments/R1/delete')).status, 409)
  assert.equal(cut.received, 20)
  assert.equal(shipments[0].status, 'confirmed')
}))
test('partial shipments use the unreserved remainder', () => fixture(async ({ post, shipments }) => {
  assert.equal((await post('/shipments', { cutId: '1', quantity: 12 })).status, 201)
  assert.equal((await post('/shipments', { cutId: '1', quantity: 9 })).status, 409)
  assert.equal((await post('/shipments', { cutId: '1', quantity: 8 })).status, 201)
  assert.equal(shipments.length, 2)
}))
test('real excess still requires explicit authorization', () => fixture(async ({ post }) => {
  assert.equal((await post('/shipments', { cutId: '1', quantity: 21 })).status, 409)
  assert.equal((await post('/shipments', { cutId: '1', quantity: 21, allowExcess: true })).status, 201)
}))

