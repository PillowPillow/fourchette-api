import type { DatabaseSync } from 'node:sqlite'
import type { Line, Ticket, TicketStatus } from '../../contract/ticket.ts'
import { isRejection, reject } from '../rejection.ts'
import type { Rejection } from '../rejection.ts'

type TicketRow = { number: number; table_number: number; status: TicketStatus; allergies: string }
type LineRow = { id: number; dish: string; quantity: number; note: string | null; cancelled: number }

function readLines(db: DatabaseSync, number: number): Line[] {
  const rows = db
    .prepare(
      `SELECT lines.id, dishes.name AS dish, lines.quantity, lines.note, lines.cancelled
       FROM lines
       JOIN dishes ON dishes.id = lines.dish_id
       JOIN categories ON categories.name = dishes.category
       WHERE lines.dispatch = ? AND categories.station = 'kitchen'
       ORDER BY lines.id`,
    )
    .all(number) as LineRow[]
  return rows.map((row) => ({
    id: row.id,
    dish: row.dish,
    quantity: row.quantity,
    note: row.note,
    cancelled: row.cancelled === 1,
  }))
}

function toTicket(db: DatabaseSync, row: TicketRow): Ticket {
  return {
    id: row.number,
    number: row.number,
    table: row.table_number,
    status: row.status,
    allergies: JSON.parse(row.allergies) as string[],
    lines: readLines(db, row.number),
  }
}

export function listTickets(db: DatabaseSync): Ticket[] {
  const rows = db
    .prepare(
      `SELECT dispatches.number, orders.table_number, dispatches.status, orders.allergies
       FROM dispatches JOIN orders ON orders.id = dispatches.order_id
       WHERE NOT (dispatches.status = 'ready' AND orders.status = 'paid')
       ORDER BY CASE dispatches.status WHEN 'todo' THEN 0 WHEN 'in-progress' THEN 1 ELSE 2 END,
                dispatches.ready_at DESC,
                CASE WHEN dispatches.status = 'ready' THEN -dispatches.number ELSE dispatches.number END`,
    )
    .all() as TicketRow[]
  return rows.map((row) => toTicket(db, row)).filter((ticket) => ticket.lines.length > 0)
}

const NEXT: Record<TicketStatus, TicketStatus | null> = { todo: 'in-progress', 'in-progress': 'ready', ready: null }

export function isTicketStatus(value: unknown): value is TicketStatus {
  return typeof value === 'string' && Object.hasOwn(NEXT, value)
}

export function readTicket(db: DatabaseSync, id: number): Ticket | Rejection {
  const row = db
    .prepare(
      `SELECT dispatches.number, orders.table_number, dispatches.status, orders.allergies
       FROM dispatches JOIN orders ON orders.id = dispatches.order_id
       WHERE dispatches.number = ?`,
    )
    .get(id) as TicketRow | undefined
  if (row === undefined) return reject(404, 'Ticket inconnu')
  const ticket = toTicket(db, row)
  return ticket.lines.length === 0 ? reject(404, 'Ticket inconnu') : ticket
}

export function advance(db: DatabaseSync, id: number, from: TicketStatus | null): Ticket | Rejection {
  const ticket = readTicket(db, id)
  if (isRejection(ticket)) return ticket
  if (from !== null && from !== ticket.status) return reject(409, 'Le ticket a déjà avancé')
  const next = NEXT[ticket.status]
  if (next === null) return reject(409, 'Ticket déjà prêt')
  db
    .prepare('UPDATE dispatches SET status = ?, ready_at = ? WHERE number = ?')
    .run(next, next === 'ready' ? Date.now() : null, id)
  return readTicket(db, id)
}
