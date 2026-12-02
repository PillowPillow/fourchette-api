import type { DatabaseSync } from 'node:sqlite'
import type { Line, Ticket, TicketStatus } from '../../contract/ticket.ts'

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
