import { useCallback, useEffect, useState } from 'react';
import { Search, FileDown, FileText } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { isPlatformAdmin, ROLE_LABELS } from '@/lib/permissions';
import { extractErrorMessage, formatDateTime } from '@/lib/formatters';
import { exportToCsv } from '@/lib/exportUtils';
import { exportReportPdf } from '@/lib/pdfGenerator';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import type { ActivityLog, AppRole } from '@/types/database';

export function ActivityLogsPage() {
  const { role } = useAuth();
  const { settings, garageId } = useGarage();
  const toast = useToast();
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';
  const isPlatform = isPlatformAdmin(role);

  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('');

  const loadLogs = useCallback(async () => {
    if (!isPlatform && !garageId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      let query = supabase.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(250);
      if (!isPlatform && garageId) {
        query = query.eq('garage_id', garageId);
      }
      if (entityFilter) {
        query = query.eq('entity_type', entityFilter);
      }
      if (search.trim()) {
        const s = search.trim();
        query = query.or(`user_name.ilike.%${s}%,action.ilike.%${s}%,entity_label.ilike.%${s}%`);
      }
      const { data, error } = await query;
      if (error) throw error;
      setLogs((data ?? []) as ActivityLog[]);
    } catch (err) {
      toast.error('Failed to load activity logs', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [isPlatform, garageId, entityFilter, search, toast]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const columns: TableColumn<ActivityLog>[] = [
    {
      key: 'time',
      header: 'Timestamp',
      render: (l) => <span className="text-xs whitespace-nowrap">{formatDateTime(l.created_at, dateFmt)}</span>,
    },
    {
      key: 'user',
      header: 'User',
      render: (l) => (
        <div>
          <p className="font-semibold text-slate-900">{l.user_name}</p>
          {l.user_role && (
            <p className="text-[11px] text-slate-500">
              {ROLE_LABELS[l.user_role as AppRole] || l.user_role}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Activity',
      render: (l) => <span className="font-medium text-blue-700">{l.action}</span>,
    },
    {
      key: 'entity',
      header: 'Related Record',
      render: (l) => (
        <div className="text-xs">
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono uppercase text-slate-600">
            {l.entity_type}
          </span>{' '}
          <span className="font-medium text-slate-800">{l.entity_label || l.entity_id || '—'}</span>
        </div>
      ),
    },
    {
      key: 'details',
      header: 'Details',
      render: (l) => {
        const entries = Object.entries(l.details ?? {});
        if (entries.length === 0) return '—';
        return (
          <span className="text-xs text-slate-500 font-mono">
            {entries.map(([k, v]) => `${k}: ${String(v)}`).join(', ')}
          </span>
        );
      },
    },
  ];

  const handleExportCsv = () => {
    exportToCsv(
      ['Timestamp', 'User', 'Role', 'Activity', 'Entity Type', 'Record', 'Details'],
      logs.map((l) => [
        formatDateTime(l.created_at, dateFmt),
        l.user_name,
        l.user_role || '',
        l.action,
        l.entity_type,
        l.entity_label || l.entity_id || '',
        JSON.stringify(l.details ?? {}),
      ]),
      'activity-logs',
    );
  };

  const handleExportPdf = () => {
    exportReportPdf(
      'System Activity & Audit Logs',
      `${settings?.garage_name || 'Two-Wheeler Garage Pro'} • Latest ${logs.length} records`,
      ['Timestamp', 'User', 'Activity', 'Entity', 'Record'],
      logs.map((l) => [
        formatDateTime(l.created_at, dateFmt),
        l.user_name,
        l.action,
        l.entity_type,
        l.entity_label || l.entity_id || '',
      ]),
      'activity-logs',
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Activity &amp; Audit Logs</h1>
          <p className="text-sm text-slate-500">
            Immutable administrative audit trail across auth, inventory, repair jobs, invoices, payments, and user actions.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileDown className="h-4 w-4 text-red-600" aria-hidden="true" />
            Export PDF
          </button>
        </div>
      </div>

      <search className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search audit logs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search user, activity, or record..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by entity type"
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All Entities</option>
          <option value="auth">Auth</option>
          <option value="customer">Customer</option>
          <option value="vehicle">Vehicle</option>
          <option value="product">Product / Stock</option>
          <option value="repair_job">Repair Job</option>
          <option value="invoice">Invoice</option>
          <option value="payment">Payment</option>
          <option value="user">User Management</option>
          <option value="settings">Settings</option>
        </select>
      </search>

      <DataTable caption="System Audit Trail" columns={columns} data={logs} rowKey={(l) => l.id} loading={loading} />
    </div>
  );
}
