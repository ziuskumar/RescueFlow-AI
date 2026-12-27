import { Link } from 'react-router-dom';
import { PublicNav } from '@/components/PublicNav';
import { PublicFooter } from '@/components/PublicFooter';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function PlatformPage() {
  return (
    <div className="min-h-screen bg-void text-mist flex flex-col">
      <PublicNav />
      <main className="max-w-6xl w-full mx-auto px-6 py-16 flex flex-col gap-10">
        <div className="max-w-2xl flex flex-col gap-3">
          <span className="text-xs text-fog uppercase tracking-wide">Platform</span>
          <h1 className="text-3xl md:text-5xl font-medium text-paper tracking-tight">
            Built for flaky networks and strict delivery SLAs.
          </h1>
          <p className="text-sm md:text-base text-fog leading-relaxed">
            RescueFlow AI pairs a rate-limited, idempotent TMS client with a policy-enforced
            conversational engine and an operator command center.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              title: 'Resilient TMS Integration',
              desc: 'Shared 28 req/min token bucket per API key, Retry-After handling, deterministic hash(awb+action+payload) idempotency, and read-after-write reconciliation.',
            },
            {
              title: 'Structured AI Agent',
              desc: 'Gemini JSON extraction validated with Zod, deterministic rule-based fallback, and code-enforced IST date, Sunday, pincode, and PII rules.',
            },
            {
              title: 'Operations Command Center',
              desc: 'Real-time shipment sync, conversation inbox, AI decision trace, human takeover queue, and Recharts analytics.',
            },
          ].map((item) => (
            <Card key={item.title} className="bg-carbon border border-graphite rounded-lg p-6 shadow-none ring-0">
              <CardContent className="p-0 flex flex-col gap-2">
                <h2 className="text-base font-medium text-paper">{item.title}</h2>
                <p className="text-sm text-fog leading-relaxed">{item.desc}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div>
          <Link to="/chat">
            <Button className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md">
              Try the chat
            </Button>
          </Link>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

export default PlatformPage;
