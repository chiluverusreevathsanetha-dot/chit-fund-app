/**
 * Pure append-only Audit Log engine for ChitManager (Phase 6).
 * Every state-changing administrative operation creates an immutable AuditLog entry.
 */

const SENSITIVE_KEY_PATTERN = /(password|secret|token|jwt|apikey|authkey|privatekey)/i;

/**
 * Recursively strip sensitive fields and keep audit state concise and safe.
 */
export function sanitizeAuditState(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditState(item));
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) continue;
      clean[k] = sanitizeAuditState(v);
    }
    return clean;
  }
  return value;
}

/**
 * Create an immutable audit log record with sequential unique ID.
 */
export function createAuditRecord({
  existingLogs = [],
  eventType,
  category,
  entityType,
  entityId,
  action,
  actor = 'Organizer Admin',
  reason = '',
  beforeState = null,
  afterState = null,
  relatedIds = [],
  nowIso = new Date().toISOString(),
}) {
  if (!eventType || !entityType || !entityId || !action) {
    throw new Error('Audit record requires eventType, entityType, entityId, and action.');
  }

  const nextSeq =
    existingLogs.reduce((max, log) => {
      const n = Number(String(log.id || '').replace(/\D/g, ''));
      return Number.isFinite(n) ? Math.max(max, n) : max;
    }, 1000) + 1;

  return Object.freeze({
    id: `AUD-${nextSeq}`,
    eventType,
    category: category || 'system',
    entityType,
    entityId,
    action,
    timestamp: nowIso,
    actor,
    reason: String(reason || '').trim(),
    beforeState: sanitizeAuditState(beforeState),
    afterState: sanitizeAuditState(afterState),
    relatedIds: Array.from(new Set((relatedIds || []).filter(Boolean))),
  });
}

/**
 * Append-only insertion — never deletes or overwrites historical entries.
 */
export function appendAuditRecord(existingLogs = [], newRecord) {
  if (!newRecord || !newRecord.id) {
    throw new Error('Invalid audit record.');
  }
  if (existingLogs.some((l) => l.id === newRecord.id)) {
    throw new Error(`Duplicate audit ID ${newRecord.id}.`);
  }
  return [newRecord, ...existingLogs];
}

/**
 * Filter audit logs by search query, category, entityType, actor, and date range.
 */
export function filterAuditLogs(
  logs = [],
  { search = '', category = 'all', entityType = 'all', actor = 'all', dateFrom = '', dateTo = '' } = {}
) {
  const q = String(search || '').trim().toLowerCase();

  return logs.filter((log) => {
    if (category !== 'all' && log.category !== category) return false;
    if (entityType !== 'all' && log.entityType !== entityType) return false;
    if (actor !== 'all' && log.actor !== actor) return false;

    const datePart = String(log.timestamp || '').slice(0, 10);
    if (dateFrom && datePart < dateFrom) return false;
    if (dateTo && datePart > dateTo) return false;

    if (q) {
      const hay = `${log.id} ${log.eventType} ${log.entityType} ${log.entityId} ${log.action} ${
        log.actor
      } ${log.reason || ''} ${(log.relatedIds || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
