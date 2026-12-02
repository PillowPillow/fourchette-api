import { Hono } from 'hono'
import type { Context } from 'hono'
import type { DatabaseSync } from 'node:sqlite'
import type { TicketStatus } from '../../contract/ticket.ts'
import { advance, isTicketStatus, listTickets, readTicket } from '../domain/kitchen.ts'
import { isRejection, reject } from '../rejection.ts'
import type { Rejection } from '../rejection.ts'
import { parseId, readBody } from './body.ts'

const UNKNOWN_TICKET = reject(404, 'Ticket inconnu')
const MALFORMED = reject(400, 'Requête mal formée')

async function readFrom(c: Context): Promise<TicketStatus | null | Rejection> {
  if ((await c.req.text()) === '') return null
  const body = await readBody(c)
  if (body === null) return MALFORMED
  if (!('from' in body)) return null
  return isTicketStatus(body.from) ? body.from : MALFORMED
}

export function kitchenRoutes(db: DatabaseSync): Hono {
  const routes = new Hono()

  routes.get('/kitchen/tickets', (c) => c.json(listTickets(db)))

  routes.post('/kitchen/tickets/:id/advance', async (c) => {
    const id = parseId(c.req.param('id'))
    const known = id === null ? UNKNOWN_TICKET : readTicket(db, id)
    if (id === null || isRejection(known)) return c.json({ error: 'Ticket inconnu' }, 404)
    const from = await readFrom(c)
    if (isRejection(from)) return c.json({ error: from.error }, from.status)
    const result = advance(db, id, from)
    if (isRejection(result)) return c.json({ error: result.error }, result.status)
    return c.json(result)
  })

  return routes
}
