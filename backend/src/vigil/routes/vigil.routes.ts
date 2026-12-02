export const VIGIL_ROUTES = {
  BASE: 'vigil',
  SETTINGS: 'settings',
  QUEUE: 'queue',
  QUEUE_ITEM: 'queue/:vigilQueueItemId',
  QUEUE_CLEAR: 'queue/clear',
  ENQUEUE: 'queue/enqueue',
  QUEUE_ITEM_REQUEUE: 'queue/:vigilQueueItemId/requeue',
} as const;
