import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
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

export type ConversationStatus = 'active' | 'resolved' | 'escalated' | 'opted_out';
export type ConversationLanguage = 'en' | 'hi' | 'ta' | 'hinglish';

export interface ConversationItem {
  id: string;
  awb: string;
  customer?: string;
  reason?: string;
  status: string;
  language?: string;
  lastActivity?: string;
  updatedAt?: string;
  createdAt?: string;
  humanTakeover?: boolean;
}

function normalizeStatus(rawStatus: string, humanTakeover?: boolean): ConversationStatus {
  if (humanTakeover || rawStatus === 'human_takeover' || rawStatus === 'escalated') {
    return 'escalated';
  }
  if (rawStatus === 'done' || rawStatus === 'resolved') {
    return 'resolved';
  }
  if (rawStatus === 'opted_out') {
    return 'opted_out';
  }
  return 'active';
}

function formatRelativeTime(isoOrRelative?: string): string {
  if (!isoOrRelative) return 'just now';
  if (isoOrRelative.endsWith('ago') || isoOrRelative === 'just now') {
    return isoOrRelative;
  }
  const timestamp = Date.parse(isoOrRelative);
  if (Number.isNaN(timestamp)) return isoOrRelative;

  const diffMs = Math.max(0, Date.now() - timestamp);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  return `${diffDays}d ago`;
}

const STATUS_BADGE_CLASSES: Record<ConversationStatus, string> = {
  active: 'text-pulse-green bg-transparent border border-pulse-green rounded-sm',
  resolved: 'text-ash bg-transparent border border-graphite rounded-sm',
  escalated: 'text-coral-red bg-transparent border border-coral-red rounded-sm',
  opted_out: 'text-iris-violet bg-transparent border border-iris-violet rounded-sm',
};

export function ConversationList() {
  const navigate = useNavigate();
  const location = useLocation();
  const detailBase = location.pathname.startsWith('/app')
    ? '/app/conversations'
    : '/conversations';
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [awbQuery, setAwbQuery] = useState('');
  const [source, setSource] = useState<'real' | 'demo'>('real');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    async function load() {
      try {
        const res = await fetch(`/api/conversations?source=${source}`);
        if (!res.ok) {
          if (!cancelled) setConversations([]);
          return;
        }
        const data = (await res.json()) as { conversations?: ConversationItem[] };
        if (!cancelled) {
          setConversations(Array.isArray(data.conversations) ? data.conversations : []);
        }
      } catch {
        if (!cancelled) setConversations([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [source]);

  const filtered = useMemo(() => {
    const query = awbQuery.trim().toLowerCase();
    return conversations.filter((item) => {
      const normalized = normalizeStatus(item.status, item.humanTakeover);
      if (statusFilter !== 'all' && normalized !== statusFilter) {
        return false;
      }
      if (languageFilter !== 'all' && (item.language ?? 'en') !== languageFilter) {
        return false;
      }
      if (query && !item.awb.toLowerCase().includes(query)) {
        return false;
      }
      return true;
    });
  }, [conversations, statusFilter, languageFilter, awbQuery]);

  async function handleTakeover(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(id)}/takeover`, {
        method: 'POST',
      });
      if (res.ok) {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === id ? { ...c, status: 'escalated', humanTakeover: true } : c,
          ),
        );
      }
    } catch {
      // Keep UI responsive if request fails
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center border border-graphite rounded-md overflow-hidden bg-carbon">
            <button
              type="button"
              onClick={() => setSource('real')}
              className={`px-3 py-1.5 text-xs ${
                source === 'real' ? 'bg-obsidian text-paper' : 'text-fog hover:text-mist'
              }`}
            >
              Real Data
            </button>
            <button
              type="button"
              onClick={() => setSource('demo')}
              className={`px-3 py-1.5 text-xs ${
                source === 'demo' ? 'bg-obsidian text-paper' : 'text-fog hover:text-mist'
              }`}
            >
              Demo Data
            </button>
          </div>
          {source === 'demo' ? (
            <Badge className="bg-iris-violet text-paper border border-iris-violet rounded-sm">
              DEMO DATA
            </Badge>
          ) : null}
        <Select
          value={statusFilter}
          onValueChange={(val) => setStatusFilter(val ?? 'all')}
        >
          <SelectTrigger
            aria-label="Status"
            className="w-40 bg-carbon border-graphite text-mist rounded-md"
          >
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent className="bg-carbon border-graphite text-mist">
            <SelectItem value="all">all</SelectItem>
            <SelectItem value="active">active</SelectItem>
            <SelectItem value="resolved">resolved</SelectItem>
            <SelectItem value="escalated">escalated</SelectItem>
            <SelectItem value="opted_out">opted_out</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={languageFilter}
          onValueChange={(val) => setLanguageFilter(val ?? 'all')}
        >
          <SelectTrigger
            aria-label="Language"
            className="w-40 bg-carbon border-graphite text-mist rounded-md"
          >
            <SelectValue placeholder="Language" />
          </SelectTrigger>
          <SelectContent className="bg-carbon border-graphite text-mist">
            <SelectItem value="all">all</SelectItem>
            <SelectItem value="en">en</SelectItem>
            <SelectItem value="hi">hi</SelectItem>
            <SelectItem value="ta">ta</SelectItem>
            <SelectItem value="hinglish">hinglish</SelectItem>
          </SelectContent>
        </Select>

        <Input
          aria-label="Search by AWB"
          placeholder="Search AWB..."
          value={awbQuery}
          onChange={(e) => setAwbQuery(e.target.value)}
          className="w-64 bg-carbon border-graphite text-mist placeholder:text-fog rounded-md"
        />
        </div>
      </div>

      <Table>
        <TableHeader>
          <TableRow className="border-b border-graphite hover:bg-transparent">
            <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">
              AWB
            </TableHead>
            <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">
              Customer
            </TableHead>
            <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">
              Reason
            </TableHead>
            <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">
              Status
            </TableHead>
            <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">
              Last activity
            </TableHead>
            <TableHead className="py-3 px-4 text-fog text-xs uppercase tracking-wide">
              Action
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            [0, 1, 2].map((idx) => (
              <TableRow key={idx} className="border-b border-graphite" data-testid="skeleton-row">
                <TableCell className="py-3 px-4">
                  <div className="h-4 w-24 bg-obsidian rounded-sm" />
                </TableCell>
                <TableCell className="py-3 px-4">
                  <div className="h-4 w-16 bg-obsidian rounded-sm" />
                </TableCell>
                <TableCell className="py-3 px-4">
                  <div className="h-4 w-24 bg-obsidian rounded-sm" />
                </TableCell>
                <TableCell className="py-3 px-4">
                  <div className="h-5 w-16 bg-obsidian rounded-sm" />
                </TableCell>
                <TableCell className="py-3 px-4">
                  <div className="h-4 w-14 bg-obsidian rounded-sm" />
                </TableCell>
                <TableCell className="py-3 px-4">
                  <div className="h-7 w-20 bg-obsidian rounded-sm" />
                </TableCell>
              </TableRow>
            ))
          ) : filtered.length === 0 ? (
            <TableRow className="border-b border-graphite hover:bg-transparent">
              <TableCell colSpan={6} className="py-8 px-4 text-center text-fog text-sm">
                No conversations yet
              </TableCell>
            </TableRow>
          ) : (
            filtered.map((item) => {
              const status = normalizeStatus(item.status, item.humanTakeover);
              const disabled = status === 'resolved' || status === 'opted_out';

              return (
                <TableRow
                  key={item.id}
                  onClick={() => navigate(`${detailBase}/${item.id}`)}
                  className="border-b border-graphite hover:bg-carbon cursor-pointer"
                >
                  <TableCell className="py-3 px-4 font-mono text-xs text-paper">
                    {item.awb}
                  </TableCell>
                  <TableCell className="py-3 px-4 text-mist text-sm">
                    [NAME]
                  </TableCell>
                  <TableCell className="py-3 px-4 text-ash text-xs">
                    {item.reason ?? 'unreachable'}
                  </TableCell>
                  <TableCell className="py-3 px-4">
                    <Badge variant="outline" className={STATUS_BADGE_CLASSES[status]}>
                      {status}
                    </Badge>
                  </TableCell>
                  <TableCell className="py-3 px-4 text-fog text-xs">
                    {formatRelativeTime(item.lastActivity ?? item.updatedAt ?? item.createdAt)}
                  </TableCell>
                  <TableCell className="py-3 px-4">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      onClick={(e) => handleTakeover(e, item.id)}
                      className="text-mist hover:text-paper"
                    >
                      Takeover
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}

export default ConversationList;
