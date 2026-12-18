// Trạng thái job và các bước chuyển hợp lệ (H8-01). Mọi thay đổi trạng thái đều đi qua canTransition.
export const STATES = Object.freeze([
  'DRAFT', 'PENDING_APPROVAL', 'QUEUED', 'RUNNING', 'PAUSE_REQUESTED', 'PAUSED',
  'WAITING_RESOURCE', 'WAITING_USER', 'FAILED', 'RETRYING', 'COMPLETED', 'CANCELLED',
]);

export const TERMINAL = new Set(['COMPLETED', 'CANCELLED']);
// Trạng thái mà worker đang giữ job (khởi động lại server phải xử lý lại).
export const ACTIVE = new Set(['RUNNING', 'PAUSE_REQUESTED', 'RETRYING']);

const T = {
  DRAFT: ['PENDING_APPROVAL', 'QUEUED', 'CANCELLED'],
  PENDING_APPROVAL: ['QUEUED', 'CANCELLED'],
  QUEUED: ['RUNNING', 'PAUSED', 'WAITING_RESOURCE', 'WAITING_USER', 'CANCELLED'],
  RUNNING: ['COMPLETED', 'FAILED', 'PAUSE_REQUESTED', 'PAUSED', 'CANCELLED', 'WAITING_RESOURCE', 'WAITING_USER', 'RETRYING', 'QUEUED'],
  PAUSE_REQUESTED: ['PAUSED', 'COMPLETED', 'FAILED', 'CANCELLED', 'WAITING_RESOURCE', 'WAITING_USER', 'QUEUED'],
  PAUSED: ['QUEUED', 'CANCELLED'],
  WAITING_RESOURCE: ['QUEUED', 'CANCELLED', 'PAUSED'],
  WAITING_USER: ['QUEUED', 'CANCELLED'],
  FAILED: ['RETRYING', 'CANCELLED'],
  RETRYING: ['QUEUED', 'CANCELLED', 'FAILED'],
  COMPLETED: [],
  CANCELLED: ['RETRYING'],
};

export function canTransition(from, to) {
  return (T[from] || []).includes(to);
}

// Hành động người dùng → trạng thái đích, theo trạng thái hiện tại.
export function actionTarget(action, state) {
  switch (action) {
    case 'approve': return state === 'PENDING_APPROVAL' || state === 'DRAFT' ? 'QUEUED' : null;
    case 'start': return ['DRAFT', 'PAUSED', 'WAITING_RESOURCE', 'WAITING_USER'].includes(state) ? 'QUEUED' : null;
    case 'pause':
      if (state === 'RUNNING') return 'PAUSE_REQUESTED';
      if (['QUEUED', 'WAITING_RESOURCE'].includes(state)) return 'PAUSED';
      return null;
    case 'resume': return ['PAUSED', 'WAITING_RESOURCE', 'WAITING_USER'].includes(state) ? 'QUEUED' : null;
    case 'cancel': return TERMINAL.has(state) ? null : 'CANCELLED';
    case 'retry': return ['FAILED', 'CANCELLED'].includes(state) ? 'RETRYING' : null;
    default: return null;
  }
}
