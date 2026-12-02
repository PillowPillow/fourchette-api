import { Hono } from 'hono'
import type { DatabaseSync } from 'node:sqlite'
import { listTickets } from '../domain/kitchen.ts'

const NOT_YET = { error: 'Pas encore disponible' }

export function kitchenRoutes(db: DatabaseSync): Hono {
  const routes = new Hono()

  routes.get('/kitchen/tickets', (c) => c.json(listTickets(db)))

  routes.post('/kitchen/tickets/:id/advance', (c) => c.json(NOT_YET, 501))

  return routes
}
