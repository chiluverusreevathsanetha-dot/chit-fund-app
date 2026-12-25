import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Lock,
  Search,
} from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  Drawer,
  Input,
  MetricCard,
  Select,
  StatusBadge,
} from '../components/ui';
import { useDashboardData } from '../data/DashboardContext';
import { filterAuditLogs } from '../domain/auditEngine';
import { cn, formatDate } from '../utils/formatters';

function renderStateEntries(stateObj) {
  if (!stateObj || typeof stateObj !== 'object') {
    return (
      <p className="text-xs italic text-ink-secondary">No prior state (new record created)</p>
    );
  }
  const entries = Object.entries(stateObj);
  if (entries.length === 0) {
    return <p className="text-xs italic text-ink-secondary">Empty snapshot</p>;
  }
  return (
    <dl className="divide-y divide-border text-xs">
      {entries.map(([key, val]) => (
        <div key={key} className="flex items-start justify-between gap-3 py-2">
          <dt className="font-mono text-[11px] text-ink-secondary">{key}</dt>
          <dd className="text-right font-medium text-ink-primary break-all">
            {typeof val === 'object' ? JSON.stringify(val) : String(val ?? '—')}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function AuditLogsPage() {
  const { auditLogs, settings } = useDashboardData();

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [entityType, setEntityType] = useState('all');
  const [actor, setActor] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [selectedAudit, setSelectedAudit] = useState(null);

  const pageSize = settings?.preferences?.tablePageSize || 10;

  const actorOptions = useMemo(() => {
    const actors = Array.from(new Set(auditLogs.map((l) => l.actor).filter(Boolean)));
    return [
      { value: 'all', label: 'All administrators' },
      ...actors.map((a) => ({ value: a, label: a })),
    ];
  }, [auditLogs]);

  const categoryOptions = useMemo(() => {
    const cats = Array.from(new Set(auditLogs.map((l) => l.category).filter(Boolean))).sort();
    return [
      { value: 'all', label: 'All categories' },
      ...cats.map((c) => ({ value: c, label: c.charAt(0).toUpperCase() + c.slice(1) })),
    ];
  }, [auditLogs]);

  const entityOptions = useMemo(() => {
    const entities = Array.from(new Set(auditLogs.map((l) => l.entityType).filter(Boolean))).sort();
    return [
      { value: 'all', label: 'All entity types' },
      ...entities.map((t) => ({ value: t, label: t.replace(/_/g, ' ') })),
    ];
  }, [auditLogs]);

  const filteredLogs = useMemo(
    () =>
      filterAuditLogs(auditLogs, {
        search,
        category,
        entityType,
        actor,
        dateFrom,
        dateTo,
      }),
    [actor, auditLogs, category, dateFrom, dateTo, entityType, search]
  );

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedLogs = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredLogs.slice(start, start + pageSize);
  }, [filteredLogs, pageSize, safePage]);

  const summary = useMemo(() => {
    const financialCount = auditLogs.filter((l) =>
      ['payment', 'financial', 'collection', 'payout', 'dividend', 'auction'].includes(
        l.category
      )
    ).length;
    const directoryCount = auditLogs.filter((l) =>
      ['member', 'group'].includes(l.category)
    ).length;
    const systemCount = auditLogs.filter((l) =>
      ['settings', 'notification', 'system'].includes(l.category)
    ).length;

    return {
      total: auditLogs.length,
      financialCount,
      directoryCount,
      systemCount,
    };
  }, [auditLogs]);

  const comparisonKeys = useMemo(() => {
    if (!selectedAudit) return [];
    const before = selectedAudit.beforeState || {};
    const after = selectedAudit.afterState || {};
    return Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));
  }, [selectedAudit]);

  function resetFilters() {
    setSearch('');
    setCategory('all');
    setEntityType('all');
    setActor('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
          Audit logs
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Append-only administrative history across members, groups, schedules, payments, auctions,
          payouts, and settings.
        </p>
      </div>

      {/* Append-Only Notice */}
      <div className="flex items-start gap-2.5 rounded-card border border-border bg-surface px-4 py-3 text-xs text-ink-secondary">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
        <p className="leading-4">
          <span className="font-semibold text-ink-primary">Append-only audit trail (Mock phase):</span>{' '}
          Audit events cannot be edited or deleted in the UI. Corrections record a new audit event
          with before/after snapshots. Phase 8 will persist this stream to MongoDB with server-side
          request metadata and tamper-evident timestamps.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total audit entries"
          value={String(summary.total)}
          comparison="Append-only history"
        />
        <MetricCard
          label="Financial & cycle events"
          value={String(summary.financialCount)}
          comparison="Payments, reversals, auctions, payouts"
          tone="success"
        />
        <MetricCard
          label="Member & group changes"
          value={String(summary.directoryCount)}
          comparison="Enrollments, rules & directory edits"
        />
        <MetricCard
          label="Settings & notifications"
          value={String(summary.systemCount)}
          comparison="Configuration & queue events"
        />
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Input
              label="Search audit events"
              placeholder="Audit ID, action, entity ID, reason..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              leftAdornment={<Search className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />}
            />
            <Select
              label="Category"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              options={categoryOptions}
            />
            <Select
              label="Entity type"
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value);
                setPage(1);
              }}
              options={entityOptions}
            />
            <Select
              label="Administrator"
              value={actor}
              onChange={(e) => {
                setActor(e.target.value);
                setPage(1);
              }}
              options={actorOptions}
            />
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
            <div className="grid grid-cols-2 gap-3 sm:w-96">
              <Input
                label="From date"
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
              />
              <Input
                label="To date"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <Button size="sm" variant="secondary" onClick={resetFilters}>
              Reset filters
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Chronological Table */}
      <Card>
        <CardHeader
          action={
            <span className="font-mono text-xs text-ink-secondary tabular-nums">
              {filteredLogs.length} record{filteredLogs.length === 1 ? '' : 's'}
            </span>
          }
        >
          <CardTitle>Chronological event stream</CardTitle>
          <CardDescription>
            Click any audit row to inspect before-and-after state comparison and related record IDs
          </CardDescription>
        </CardHeader>

        <DataTable
          columns={[
            {
              key: 'id',
              header: 'Audit ID',
              cellClassName: 'whitespace-nowrap',
              render: (row) => (
                <div>
                  <p className="font-mono text-xs font-semibold text-ink-primary">{row.id}</p>
                  <p className="font-mono text-[11px] text-ink-secondary">{row.eventType}</p>
                </div>
              ),
            },
            {
              key: 'action',
              header: 'Action & entity',
              render: (row) => (
                <div>
                  <p className="text-[13px] font-medium text-ink-primary">{row.action}</p>
                  <p className="text-xs text-ink-secondary">
                    <span className="capitalize">{row.entityType.replace(/_/g, ' ')}</span> ·{' '}
                    <span className="font-mono">{row.entityId}</span>
                  </p>
                </div>
              ),
            },
            {
              key: 'category',
              header: 'Category',
              cellClassName: 'whitespace-nowrap',
              render: (row) => (
                <StatusBadge
                  status={
                    ['payment', 'financial', 'payout', 'dividend'].includes(row.category)
                      ? 'completed'
                      : row.category === 'settings'
                        ? 'pending'
                        : 'active'
                  }
                  label={row.category.charAt(0).toUpperCase() + row.category.slice(1)}
                />
              ),
            },
            {
              key: 'actor',
              header: 'Administrator',
              cellClassName: 'whitespace-nowrap',
              render: (row) => <span className="text-xs text-ink-primary">{row.actor}</span>,
            },
            {
              key: 'timestamp',
              header: 'Timestamp',
              cellClassName: 'whitespace-nowrap',
              render: (row) => (
                <div className="text-xs">
                  <p className="text-ink-primary">{formatDate(row.timestamp)}</p>
                  <p className="font-mono text-[11px] text-ink-secondary">
                    {String(row.timestamp || '').slice(11, 19)} UTC
                  </p>
                </div>
              ),
            },
            {
              key: 'inspect',
              header: 'Compare',
              align: 'right',
              render: (row) => (
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={Eye}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedAudit(row);
                  }}
                >
                  Inspect
                </Button>
              ),
            },
          ]}
          data={paginatedLogs}
          selectedId={selectedAudit?.id}
          onRowClick={(row) => setSelectedAudit(row)}
          emptyTitle="No audit events match your filters"
          emptyDescription="Clear filters or perform an administrative action to append new events."
        />

        {totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-ink-secondary">
            <span>
              Page {safePage} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                leftIcon={ChevronLeft}
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="secondary"
                rightIcon={ChevronRight}
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      {/* Audit Detail & Before/After Comparison Drawer */}
      <Drawer
        open={Boolean(selectedAudit)}
        onClose={() => setSelectedAudit(null)}
        title={selectedAudit ? `Audit entry · ${selectedAudit.id}` : ''}
        subtitle={selectedAudit?.action || ''}
        width="lg"
        footer={
          <Button variant="secondary" onClick={() => setSelectedAudit(null)}>
            Close
          </Button>
        }
      >
        {selectedAudit ? (
          <div className="space-y-5">
            <dl className="divide-y divide-border rounded-card border border-border bg-surface text-xs">
              <div className="flex items-center justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Event type</dt>
                <dd className="font-mono font-medium text-ink-primary">{selectedAudit.eventType}</dd>
              </div>
              <div className="flex items-center justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Target entity</dt>
                <dd className="font-mono text-ink-primary">
                  {selectedAudit.entityType} · {selectedAudit.entityId}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Administrator</dt>
                <dd className="font-medium text-ink-primary">{selectedAudit.actor}</dd>
              </div>
              <div className="flex items-center justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Timestamp</dt>
                <dd className="inline-flex items-center gap-1.5 font-mono text-ink-primary">
                  <Clock className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.5} />
                  {selectedAudit.timestamp}
                </dd>
              </div>
            </dl>

            {selectedAudit.reason ? (
              <div className="rounded-control border border-[#F3DFB5] bg-status-warning-bg px-4 py-3 text-xs text-[#8F6210]">
                <p className="font-semibold">Recorded reason</p>
                <p className="mt-1">{selectedAudit.reason}</p>
              </div>
            ) : null}

            {/* Before-and-After Comparison */}
            <div>
              <h3 className="text-xs font-semibold text-ink-secondary">
                Before & after state comparison
              </h3>

              {comparisonKeys.length > 0 ? (
                <div className="mt-2 overflow-x-auto rounded-card border border-border">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-[#FAFBFD] text-ink-secondary">
                        <th className="px-3 py-2 font-medium">Field</th>
                        <th className="px-3 py-2 font-medium">Before</th>
                        <th className="px-3 py-2 font-medium">After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-surface">
                      {comparisonKeys.map((key) => {
                        const beforeVal = selectedAudit.beforeState?.[key];
                        const afterVal = selectedAudit.afterState?.[key];
                        const changed = JSON.stringify(beforeVal) !== JSON.stringify(afterVal);
                        return (
                          <tr key={key} className={cn(changed && 'bg-[#FAFBFD]')}>
                            <td className="px-3 py-2 font-mono text-[11px] text-ink-secondary">
                              {key}
                            </td>
                            <td className="px-3 py-2 text-ink-secondary break-all">
                              {beforeVal === undefined ? '—' : String(beforeVal)}
                            </td>
                            <td
                              className={cn(
                                'px-3 py-2 break-all',
                                changed ? 'font-semibold text-ink-primary' : 'text-ink-primary'
                              )}
                            >
                              {afterVal === undefined ? '—' : String(afterVal)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-card border border-border bg-canvas p-3.5">
                    <p className="mb-2 text-[11px] font-semibold text-ink-secondary">Before state</p>
                    {renderStateEntries(selectedAudit.beforeState)}
                  </div>
                  <div className="rounded-card border border-border bg-canvas p-3.5">
                    <p className="mb-2 text-[11px] font-semibold text-ink-secondary">After state</p>
                    {renderStateEntries(selectedAudit.afterState)}
                  </div>
                </div>
              )}
            </div>

            {selectedAudit.relatedIds?.length > 0 ? (
              <div>
                <h3 className="text-xs font-semibold text-ink-secondary">Related record IDs</h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedAudit.relatedIds.map((id) => (
                    <span
                      key={id}
                      className="rounded-control border border-border bg-canvas px-2.5 py-1 font-mono text-[11px] text-ink-primary"
                    >
                      {id}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
