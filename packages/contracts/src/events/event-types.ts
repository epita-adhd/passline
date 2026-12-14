/**
 * Every event in the system, grouped by the service that publishes it. Use these
 * instead of typing the name, both when publishing and when listening.
 *
 * @example
 * `@EventPattern(EVENT_TYPES.PAYMENT_SUCCEEDED)`
 */
export const EVENT_TYPES = {
  // identity
  USER_REGISTERED: 'user.registered',

  // catalog
  EVENT_PUBLISHED: 'event.published',
  EVENT_UPDATED: 'event.updated',
  EVENT_CANCELLED: 'event.cancelled',

  // booking
  ORDER_CREATED: 'order.created',
  ORDER_CONFIRMED: 'order.confirmed',
  ORDER_EXPIRED: 'order.expired',
  ORDER_CANCELLED: 'order.cancelled',
  INVENTORY_CHANGED: 'inventory.changed',

  // payments
  PAYMENT_SUCCEEDED: 'payment.succeeded',
  PAYMENT_FAILED: 'payment.failed',
  REFUND_COMPLETED: 'refund.completed',

  // ticketing
  TICKET_ISSUED: 'ticket.issued',
  TICKET_VOIDED: 'ticket.voided',
  TICKET_CHECKED_IN: 'ticket.checked_in',
} as const;

/** The name of any event, e.g. "payment.succeeded". */
export type EventType = (typeof EVENT_TYPES)[keyof typeof EVENT_TYPES];
