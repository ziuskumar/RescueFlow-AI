import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpDown, RefreshCw, Truck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';

interface ShipmentItem {
  awb: string;
  brand?: string;
  reasonCode: string;
  status: string;
  paymentMode: string;
  codAmount?: number;
  city?: string;
  pincode?: string;
  attemptNo?: number;
  updatedAt: string;
  customerMaskedName: string;
}

export function ShipmentsPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [shipments, setShipments] = useState<ShipmentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const perPage = 15;
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [awbQuery, setAwbQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [reasonFilter, setReasonFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [sortAsc, setSortAsc] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadShipments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        per_page: String(perPage),
      });
      if (awbQuery.trim()) params.set('awb', awbQuery.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (reasonFilter !== 'all') params.set('reason', reasonFilter);
      if (paymentFilter !== 'all') params.set('payment', paymentFilter);

      const res = await fetch(`/api/shipments?${params.toString()}`);
      if (!res.ok) {
        setError('Failed to load shipments');
        return;
      }
      const json = (await res.json()) as { shipments?: ShipmentItem[]; total?: number };
      const list = json.shipments ?? [];
      list.sort((a, b) =>
        sortAsc ? a.awb.localeCompare(b.awb) : b.updatedAt.localeCompare(a.updatedAt),
      );
      setShipments(list);
      setTotal(json.total ?? list.length);
    } catch {
      setError('Network error loading shipments');
    } finally {
      setLoading(false);
    }
  }, [page, awbQuery, statusFilter, reasonFilter, paymentFilter, sortAsc]);

  useEffect(() => {
    void loadShipments();
  }, [loadShipments]);

  async function handleSyncNdrs() {
    setSyncing(true);
    try {
      const res = await fetch('/api/shipments/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page: 1, per_page: 20 }),
      });
      const json = (await res.json()) as { synced?: number; error?: string };
      if (!res.ok) {
        toast({
          title: 'Sync failed',
          description: json.error ?? 'Failed to sync NDRs',
          variant: 'error',
        });
        return;
      }
      toast({
        title: 'NDRs Synchronized',
        description: `Pulled ${json.synced ?? 0} open NDRs from Dellivery TMS.`,
        variant: 'success',
      });
      setPage(1);
      await loadShipments();
    } catch {
      toast({ title: 'Network error', description: 'Could not reach TMS sync endpoint', variant: 'error' });
    } finally {
      setSyncing(false);
    }
  }

  function clearFilters() {
    setAwbQuery('');
    setStatusFilter('all');
    setReasonFilter('all');
    setPaymentFilter('all');
    setPage(1);
  }

  const totalPages = Math.max(1, Math.ceil(total / perPage));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Input
            placeholder="Search AWB..."
            value={awbQuery}
            onChange={(e) => {
              setAwbQuery(e.target.value);
              setPage(1);
            }}
            className="w-48 bg-carbon border-graphite text-mist placeholder:text-fog rounded-md"
          />
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v ?? 'all');
              setPage(1);
            }}
          >
            <SelectTrigger className="w-32 bg-carbon border-graphite text-mist rounded-md">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent className="bg-carbon border-graphite text-mist">
              <SelectItem value="all">all status</SelectItem>
              <SelectItem value="open">open</SelectItem>
              <SelectItem value="resolved">resolved</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={reasonFilter}
            onValueChange={(v) => {
              setReasonFilter(v ?? 'all');
              setPage(1);
            }}
          >
            <SelectTrigger className="w-40 bg-carbon border-graphite text-mist rounded-md">
              <SelectValue placeholder="Reason" />
            </SelectTrigger>
            <SelectContent className="bg-carbon border-graphite text-mist">
              <SelectItem value="all">all reasons</SelectItem>
              <SelectItem value="unreachable">unreachable</SelectItem>
              <SelectItem value="address">wrong address</SelectItem>
              <SelectItem value="refused">refused</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={paymentFilter}
            onValueChange={(v) => {
              setPaymentFilter(v ?? 'all');
              setPage(1);
            }}
          >
            <SelectTrigger className="w-32 bg-carbon border-graphite text-mist rounded-md">
              <SelectValue placeholder="Payment" />
            </SelectTrigger>
            <SelectContent className="bg-carbon border-graphite text-mist">
              <SelectItem value="all">all pay</SelectItem>
              <SelectItem value="cod">COD</SelectItem>
              <SelectItem value="prepaid">PREPAID</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="ghost" size="sm" onClick={clearFilters} className="text-fog hover:text-paper">
            Clear
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadShipments()}
            className="border-graphite text-mist"
          >
            <RefreshCw className="size-3.5" />
          </Button>
          <Button
            onClick={handleSyncNdrs}
            disabled={syncing}
            className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md"
          >
            <Truck className="size-3.5 mr-1.5" />
            {syncing ? 'Syncing TMS...' : 'Sync NDRs from TMS'}
          </Button>
        </div>
      </div>

      {error ? (
        <div className="p-3 border border-coral-red bg-carbon rounded-md text-xs text-coral-red">
          {error}
        </div>
      ) : null}

      <div className="border border-graphite rounded-lg overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-b border-graphite hover:bg-transparent">
              <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">
                <button
                  type="button"
                  onClick={() => setSortAsc((s) => !s)}
                  className="inline-flex items-center gap-1 hover:text-paper"
                >
                  AWB <ArrowUpDown className="size-3" />
                </button>
              </TableHead>
              <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">Customer</TableHead>
              <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">Brand</TableHead>
              <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">Reason</TableHead>
              <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">Payment</TableHead>
              <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">Pincode</TableHead>
              <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">Attempt</TableHead>
              <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              [0, 1, 2].map((idx) => (
                <TableRow key={idx} className="border-b border-graphite">
                  <TableCell colSpan={8} className="py-3 px-4">
                    <div className="h-4 bg-obsidian rounded-sm w-full" />
                  </TableCell>
                </TableRow>
              ))
            ) : shipments.length === 0 ? (
              <TableRow className="border-b border-graphite">
                <TableCell colSpan={8} className="py-10 px-4 text-center text-fog text-sm">
                  No shipments match these filters. Click &quot;Sync NDRs from TMS&quot; to pull open NDRs.
                </TableCell>
              </TableRow>
            ) : (
              shipments.map((s) => (
                <TableRow
                  key={s.awb}
                  onClick={() => navigate(`/app/shipments/${encodeURIComponent(s.awb)}`)}
                  className="border-b border-graphite hover:bg-carbon cursor-pointer"
                >
                  <TableCell className="py-3 px-4 font-mono text-xs text-paper">{s.awb}</TableCell>
                  <TableCell className="py-3 px-4 text-mist text-xs">{s.customerMaskedName}</TableCell>
                  <TableCell className="py-3 px-4 text-mist text-sm">{s.brand ?? '—'}</TableCell>
                  <TableCell className="py-3 px-4 text-ash text-xs">{s.reasonCode}</TableCell>
                  <TableCell className="py-3 px-4 text-mist text-xs">
                    {s.paymentMode}
                    {s.codAmount ? ` · ₹${s.codAmount}` : ''}
                  </TableCell>
                  <TableCell className="py-3 px-4 font-mono text-xs text-fog">
                    {s.city ?? ''} {s.pincode ?? ''}
                  </TableCell>
                  <TableCell className="py-3 px-4 text-xs text-fog">#{s.attemptNo ?? 1}</TableCell>
                  <TableCell className="py-3 px-4">
                    <Badge
                      variant="outline"
                      className={
                        s.status === 'resolved'
                          ? 'text-ash border-graphite rounded-sm'
                          : 'text-pulse-green border-pulse-green rounded-sm'
                      }
                    >
                      {s.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-fog">
        <span>
          Showing {shipments.length} of {total} shipments · Page {page} of {totalPages}
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="border-graphite text-mist"
          >
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="border-graphite text-mist"
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}

export default ShipmentsPage;
