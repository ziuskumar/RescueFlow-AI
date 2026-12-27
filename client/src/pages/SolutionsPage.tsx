import { Link } from 'react-router-dom';
import { PublicNav } from '@/components/PublicNav';
import { PublicFooter } from '@/components/PublicFooter';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function SolutionsPage() {
  const cases = [
    {
      title: 'Unreachable COD Customers',
      desc: 'Automated outreach with a single 30-minute reminder to capture confirmed morning, afternoon, or evening reattempt slots.',
    },
    {
      title: 'Incorrect or Incomplete Addresses',
      desc: 'Collects updated street line, landmark, and 6-digit pincode, verifying serviceability before writing back to the TMS.',
    },
    {
      title: 'Refusal & RTO Prevention',
      desc: 'Clarifies customer refusal, offers COD-to-prepaid conversion where eligible, and requires explicit confirmation before RTO.',
    },
    {
      title: 'Human-in-the-Loop Escalation',
      desc: 'Automatically escalates abusive or edge-case threads to the operator intervention queue for instant human takeover.',
    },
  ];

  return (
    <div className="min-h-screen bg-void text-mist flex flex-col">
      <PublicNav />
      <main className="max-w-6xl w-full mx-auto px-6 py-16 flex flex-col gap-10">
        <div className="max-w-2xl flex flex-col gap-3">
          <span className="text-xs text-fog uppercase tracking-wide">Solutions</span>
          <h1 className="text-3xl md:text-5xl font-medium text-paper tracking-tight">
            Built for every Indian D2C &amp; 3PL NDR workflow.
          </h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {cases.map((c) => (
            <Card key={c.title} className="bg-carbon border border-graphite rounded-lg p-6 shadow-none ring-0">
              <CardContent className="p-0 flex flex-col gap-2">
                <h2 className="text-base font-medium text-paper">{c.title}</h2>
                <p className="text-sm text-fog leading-relaxed">{c.desc}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div>
          <Link to="/app">
            <Button className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md">
              Open console
            </Button>
          </Link>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

export default SolutionsPage;
