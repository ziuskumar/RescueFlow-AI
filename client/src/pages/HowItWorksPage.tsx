import { Link } from 'react-router-dom';
import { PublicNav } from '@/components/PublicNav';
import { PublicFooter } from '@/components/PublicFooter';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function HowItWorksPage() {
  const steps = [
    {
      title: '1. NDR Detection',
      detail: 'Poll open NDRs via /v1/ndr or receive ndr.created webhooks when a delivery attempt fails.',
    },
    {
      title: '2. Multilingual Outreach',
      detail: 'Initiate a WhatsApp-style conversation tailored to the NDR reason (unreachable, wrong address, refused).',
    },
    {
      title: '3. Policy & Consent Validation',
      detail: 'Backend code validates IST delivery dates (today to +3 days, no Sunday), pincode serviceability, and explicit customer confirmation.',
    },
    {
      title: '4. Verified TMS Write-back',
      detail: 'Execute idempotent reattempt, address update, prepaid switch, or RTO confirmation with read-after-write verification.',
    },
  ];

  return (
    <div className="min-h-screen bg-void text-mist flex flex-col">
      <PublicNav />
      <main className="max-w-6xl w-full mx-auto px-6 py-16 flex flex-col gap-10">
        <div className="max-w-2xl flex flex-col gap-3">
          <span className="text-xs text-fog uppercase tracking-wide">How it works</span>
          <h1 className="text-3xl md:text-5xl font-medium text-paper tracking-tight">
            From failed attempt to verified TMS update.
          </h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {steps.map((s) => (
            <Card key={s.title} className="bg-carbon border border-graphite rounded-lg p-6 shadow-none ring-0">
              <CardContent className="p-0 flex flex-col gap-2">
                <h2 className="text-base font-medium text-paper">{s.title}</h2>
                <p className="text-sm text-fog leading-relaxed">{s.detail}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="flex gap-4">
          <Link to="/chat">
            <Button className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md">
              Try the chat
            </Button>
          </Link>
          <Link to="/app">
            <Button variant="outline" className="border-graphite text-mist rounded-md">
              Open console
            </Button>
          </Link>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

export default HowItWorksPage;
