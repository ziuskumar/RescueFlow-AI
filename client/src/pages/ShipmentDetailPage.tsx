import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface ShipmentDetailResponse {
  awb: string;
  shipment: {
    awb: string;
    brand?: string;
    reasonCode: string;
    status: string;
    paymentMode: string;
    codAmount?: number;
    city?: string;
    pincode?: string;
    addressLine1?: string;
  } | null;
  tmsShipment: { status?: string; payment_mode?: string } | null;
  timeline: Array<{ type: string; detail: string; timestamp: string }>;
  conversationId: string | null;
}

export function ShipmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [data, setData] = useState<ShipmentDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!id) return;
      try {
        const res = await fetch(`/api/shipments/${encodeURIComponent(id)}`);
        if (res.ok) {
          const json = (await res.json()) as ShipmentDetailResponse;
          if (!cancelled) setData(json);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function handleStartRecovery() {
    if (!id) return;
    setStarting(true);
    try {
      const res = await fetch(`/api/shipments/${encodeURIComponent(id)}/start-recovery`, {
        method: 'POST',
      });
      if (res.ok) {
        const json = (await res.json()) as { conversation_id: string };
        navigate(`/app/conversations/${json.conversation_id}`);
      }
    } finally {
      setStarting(false);
    }
  }

  if (loading) return <div className="text-fog text-sm">Loading shipment...</div>;
  if (!data) return <div className="text-fog text-sm">Shipment not found</div>;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate('/app/shipments')}
            className="text-mist hover:text-paper"
          >
            <ArrowLeft className="size-4" />
          </Button>
          <span className="font-mono text-base text-paper">{data.awb}</span>
          <Badge variant="outline" className="text-pulse-green border-pulse-green rounded-sm">
            {data.tmsShipment?.status ?? data.shipment?.status ?? 'open'}
          </Badge>
        </div>

        <div className="flex items-center gap-3">
          {data.conversationId ? (
            <Link to={`/app/conversations/${data.conversationId}`}>
              <Button variant="outline" className="border-graphite text-mist">
                Open Conversation
              </Button>
            </Link>
          ) : (
            <Button
              onClick={handleStartRecovery}
              disabled={starting}
              className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md"
            >
              {starting ? 'Starting...' : 'Start Recovery'}
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-5 bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-3 text-sm">
            <h3 className="text-xs text-fog uppercase tracking-wide">Shipment Details</h3>
            <div className="flex justify-between">
              <span className="text-fog">Brand</span>
              <span className="text-mist">{data.shipment?.brand ?? '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-fog">NDR Reason</span>
              <span className="text-mist">{data.shipment?.reasonCode ?? '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-fog">Payment</span>
              <span className="text-mist">
                {data.shipment?.paymentMode ?? data.tmsShipment?.payment_mode ?? 'COD'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-fog">Address</span>
              <span className="text-mist text-right">
                {data.shipment?.addressLine1 ?? ''} {data.shipment?.city ?? ''}{' '}
                {data.shipment?.pincode ?? ''}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7 bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-3">
            <h3 className="text-xs text-fog uppercase tracking-wide">Event Timeline</h3>
            {data.timeline.length === 0 ? (
              <p className="text-xs text-fog">No timeline events recorded yet.</p>
            ) : (
              <div className="flex flex-col gap-3 border-l border-graphite pl-4">
                {data.timeline.map((ev, idx) => (
                  <div key={idx} className="flex items-start justify-between gap-4 text-xs">
                    <div>
                      <span className="font-mono text-paper mr-2">{ev.type}</span>
                      <span className="text-mist">{ev.detail}</span>
                    </div>
                    <span className="text-fog shrink-0">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default ShipmentDetailPage;
