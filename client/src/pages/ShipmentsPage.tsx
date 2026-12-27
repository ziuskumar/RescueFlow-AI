import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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

interface ShipmentItem {
  awb: string;
  brand?: string;
  reasonCode: string;
  status: string;
  paymentMode: string;
  codAmount?: number;
  city?: string;
  pincode?: string;
  addressLine1?: string;
  customerMaskedName: string;
}

export function ShipmentsPage() {
  const navigate = useNavigate();
  const [shipments, setShipments] = useState<ShipmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [awbQuery, setAwbQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [reasonFilter, setReasonFilter] = useState('all');
  const [syncError, setSyncError] = useState<string | null>(null);

  async function loadShipments() {
    try {
      const res = await fetch('/api/shipments');
      if (res.ok) {
        const json = (await res.json()) as { shipments?: ShipmentItem[] };
        setShipments(json.shipments ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadShipments();
  }, []);

  async function handleSyncNdrs() {
    setSyncing(true);
    setSyncError(null);
    try {
      const res = await fetch('/api/shipments/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page: 1, per_page: 20 }),
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        setSyncError(json.error ?? 'Failed to sync NDRs from TMS');
        return;
      }
      await loadShipments();
    } catch {
      setSyncError('Network error syncing NDRs');
    } finally {
      setSyncing(false);
    }
  }

  const filtered = useMemo(() => {
    const q = awbQuery.trim().toLowerCase();
    return shipments.filter((s) => {
      if (statusFilter !== 'all' && s.status.toLowerCase() !== statusFilter) return false;
      if (reasonFilter !== 'all' && !s.reasonCode.toLowerCase().includes(reasonFilter)) return false;
      if (q && !s.awb.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [shipments, awbQuery, statusFilter, reasonFilter]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Input
            placeholder="Search AWB..."
            value={awbQuery}
            onChange={(e) => setAwbQuery(e.target.value)}
            className="w-56 bg-carbon border-graphite text-mist placeholder:text-fog rounded-md"
          />
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? 'all')}>
            <SelectTrigger className="w-36 bg-carbon border-graphite text-mist rounded-md">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent className="bg-carbon border-graphite text-mist">
              <SelectItem value="all">all</SelectItem>
              <SelectItem value="open">open</SelectItem>
              <SelectItem value="resolved">resolved</SelectItem>
            </SelectContent>
          </Select>
          <Select value={reasonFilter} onValueChange={(v) => setReasonFilter(v ?? 'all')}>
            <SelectTrigger className="w-44 bg-carbon border-graphite text-mist rounded-md">
              <SelectValue placeholder="Reason" />
            </SelectTrigger>
            <SelectContent className="bg-carbon border-graphite text-mist">
              <SelectItem value="all">all</SelectItem>
              <SelectItem value="unreachable">unreachable</SelectItem>
              <SelectItem value="address">wrong address</SelectItem>
              <SelectItem value="refused">refused</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button
          onClick={handleSyncNdrs}
          disabled={syncing}
          className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md"
        >
          {syncing ? 'Syncing TMS...' : 'Sync NDRs from TMS'}
        </Button>
      </div>

      {syncError ? (
        <p className="text-xs text-coral-red" role="alert">
          {syncError}
        </p>
      ) : null}

      <Table>
        <TableHeader>
          <TableRow className="border-b border-graphite hover:bg-transparent">
            <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">AWB</TableHead>
            <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">Brand</TableHead>
            <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">Reason</TableHead>
            <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">Payment</TableHead>
            <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">Address</TableHead>
            <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableRow className="border-b border-graphite">
              <TableCell colSpan={6} className="py-8 px-4 text-center text-fog text-sm">
                Loading shipments...
              </TableCell>
            </TableRow>
          ) : filtered.length === 0 ? (
            <TableRow className="border-b border-graphite">
              <TableCell colSpan={6} className="py-8 px-4 text-center text-fog text-sm">
                No shipments synced yet. Click &quot;Sync NDRs from TMS&quot; to pull open NDRs.
              </TableCell>
            </TableRow>
          ) : (
            filtered.map((s) => (
              <TableRow
                key={s.awb}
                onClick={() => navigate(`/app/shipments/${encodeURIComponent(s.awb)}`)}
                className="border-b border-graphite hover:bg-carbon cursor-pointer"
              >
                <TableCell className="py-3 px-4 font-mono text-xs text-paper">{s.awb}</TableCell>
                <TableCell className="py-3 px-4 text-mist text-sm">{s.brand ?? '—'}</TableCell>
                <TableCell className="py-3 px-4 text-ash text-xs">{s.reasonCode}</TableCell>
                <TableCell className="py-3 px-4 text-mist text-xs">{s.paymentMode}</TableCell>
                <TableCell className="py-3 px-4 text-fog text-xs">
                  {s.city ?? ''} {s.pincode ?? ''}
                </TableCell>
                <TableCell className="py-3 px-4">
                  <Badge variant="outline" className="text-pulse-green border-pulse-green rounded-sm">
                    {s.status}
                  </Badge>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}

export default ShipmentsPage;
