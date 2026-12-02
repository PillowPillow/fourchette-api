import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Hono } from 'hono'
import type { Ticket } from '../contract/ticket.ts'
import { createApp } from '../src/app.ts'
import { openDb } from '../src/db.ts'
import { emptyApp, serviceApp, call } from '../test-utils/app.ts'

const list = async (app: Hono) => (await call<Ticket[]>(app, 'GET', '/api/kitchen/tickets')).body

test('the advance route answers 501, not yet available', async () => {
  const { status, body } = await call(emptyApp(), 'POST', '/api/kitchen/tickets/1/advance')
  assert.equal(status, 501)
  assert.deepEqual(body, { error: 'Pas encore disponible' })
})

test('one ticket per dispatch with kitchen lines, oldest first, all to do', async () => {
  const tickets = await list(serviceApp())
  assert.deepEqual(tickets.map((ticket) => ticket.number), [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12])
  assert.ok(tickets.every((ticket) => ticket.status === 'todo' && ticket.id === ticket.number))
})

test('a ticket carries its table and its kitchen lines, without drinks', async () => {
  assert.deepEqual((await list(serviceApp()))[0], {
    id: 1,
    number: 1,
    table: 6,
    status: 'todo',
    allergies: [],
    lines: [
      { id: 1, dish: 'Œuf mayonnaise « valeur sûre »', quantity: 1, note: null, cancelled: false },
      { id: 2, dish: 'Foie gras « premium »', quantity: 1, note: null, cancelled: false },
    ],
  })
})

test('a new dispatch arrives; allergies declared afterwards show on it', async () => {
  const app = serviceApp()
  await call(app, 'POST', '/api/orders/7/send')
  const find = async () => (await list(app)).find((ticket) => ticket.number === 13)
  assert.deepEqual((await find())?.allergies, ['arachide'])
  await call(app, 'PUT', '/api/orders/7/allergies', { allergies: ['lait'] })
  assert.deepEqual((await find())?.allergies, ['lait'])
})

test('cancelled lines and edited notes are up to date; a fully cancelled ticket stays', async () => {
  const app = serviceApp()
  await call(app, 'PATCH', '/api/orders/1/lines/1', { note: 'sans sel' })
  await call(app, 'DELETE', '/api/orders/1/lines/1')
  await call(app, 'DELETE', '/api/orders/1/lines/2')
  assert.deepEqual((await list(app))[0]?.lines.map((line) => [line.note, line.cancelled]), [['sans sel', true], [null, true]])
})

test('order: to do, in progress, then ready with the latest first; a tie puts the highest number first', async () => {
  const db = openDb('service')
  db.exec("UPDATE dispatches SET status = 'in-progress' WHERE number IN (2, 1)")
  db.exec("UPDATE dispatches SET status = 'ready', ready_at = 100 WHERE number IN (6, 7)")
  db.exec("UPDATE dispatches SET status = 'ready', ready_at = 200 WHERE number = 3")
  assert.deepEqual((await list(createApp(db))).map((ticket) => ticket.number), [4, 8, 9, 10, 11, 12, 1, 2, 3, 7, 6])
})

test('payment removes ready tickets only', async () => {
  const db = openDb('service')
  db.exec("UPDATE dispatches SET status = 'ready', ready_at = 1 WHERE number = 1")
  const app = createApp(db)
  await call(app, 'POST', '/api/orders/1/pay')
  const numbers = (await list(app)).map((ticket) => ticket.number)
  assert.ok(!numbers.includes(1))
  assert.ok(numbers.includes(3) && numbers.includes(10))
})
