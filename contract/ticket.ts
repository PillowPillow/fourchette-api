export type Line = {
  id: number
  dish: string
  quantity: number
  note: string | null
  cancelled: boolean
}

export type TicketStatus = 'todo' | 'in-progress' | 'ready'

export type Ticket = {
  id: number
  number: number // numéro d'envoi
  table: number
  status: TicketStatus
  allergies: string[]
  lines: Line[]
}

// GET  /api/kitchen/tickets              → Ticket[], dans l'ordre d'affichage
// POST /api/kitchen/tickets/:id/advance  → Ticket, ou 409 { error: string }
//      corps facultatif { from: TicketStatus } : 409 si le ticket n'est plus à ce statut
