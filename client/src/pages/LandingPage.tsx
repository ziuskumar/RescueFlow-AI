import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, CheckCircle2, MessageSquare, Package, ShieldCheck, Truck } from 'lucide-react';
import { PublicNav } from '@/components/PublicNav';
import { PublicFooter } from '@/components/PublicFooter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

type DemoScenarioKey = 'unavailable' | 'unreachable' | 'address' | 'refusal';

interface DemoScenario {
  label: string;
  reasonCode: string;
  languageTag: string;
  outcome: string;
  messages: Array<{ role: 'agent' | 'customer'; text: string }>;
}

const DEMO_SCENARIOS: Record<DemoScenarioKey, DemoScenario> = {
  unreachable: {
    label: 'Customer unreachable',
    reasonCode: 'CUSTOMER_NOT_REACHABLE',
    languageTag: 'Example · Hinglish',
    outcome: 'Re-attempt scheduled',
    messages: [
      {
        role: 'agent',
        text: 'Hi! Aaj aapka order deliver nahi ho paya kyunki phone reachable nahi tha. Kab deliver karein?',
      },
      { role: 'customer', text: 'Kal morning bhej do please.' },
      {
        role: 'agent',
        text: 'Kal morning slot ke liye reattempt schedule kar raha hoon. Kya yeh sahi hai?',
      },
      { role: 'customer', text: 'Haan, confirm hai.' },
      { role: 'agent', text: 'Done! Aapka re-attempt TMS mein confirm ho gaya hai.' },
    ],
  },
  unavailable: {
    label: 'Customer unavailable',
    reasonCode: 'CUSTOMER_UNAVAILABLE',
    languageTag: 'Example · English',
    outcome: 'Re-attempt scheduled',
    messages: [
      {
        role: 'agent',
        text: 'Hi! Our courier missed you at delivery today. Which date and slot (morning, afternoon, or evening) works best?',
      },
      { role: 'customer', text: 'Tomorrow evening please.' },
      {
        role: 'agent',
        text: 'I have your reattempt scheduled for tomorrow during evening. Is this correct?',
      },
      { role: 'customer', text: 'Yes, confirmed.' },
    ],
  },
  address: {
    label: 'Incorrect address',
    reasonCode: 'ADDRESS_INCORRECT',
    languageTag: 'Example · Hindi',
    outcome: 'Address & pincode updated',
    messages: [
      {
        role: 'agent',
        text: 'नमस्ते! डिलीवरी के लिए आपका पता अधूरा था। कृपया पूरा पता, लैंडमार्क और पिनकोड साझा करें।',
      },
      { role: 'customer', text: '42 MG Road, near Metro Station, 560001' },
      {
        role: 'agent',
        text: 'Pincode 560001 serviceable hai. Kya main updated address TMS mein save kar doon?',
      },
      { role: 'customer', text: 'हाँ, सही है।' },
    ],
  },
  refusal: {
    label: 'Delivery refusal',
    reasonCode: 'CUSTOMER_REFUSED',
    languageTag: 'Example · Tamil',
    outcome: 'Explicit RTO confirmed',
    messages: [
      {
        role: 'agent',
        text: 'வணக்கம்! உங்கள் ஆர்டர் மறுக்கப்பட்டதாக குறிக்கப்பட்டுள்ளது. மீண்டும் டெலிவரி செய்யவா அல்லது RTO உறுதிப்படுத்தவா?',
      },
      { role: 'customer', text: 'Cancel order, return it.' },
      {
        role: 'agent',
        text: 'Please confirm: would you like us to return this shipment to the seller (RTO)? Is this correct?',
      },
      { role: 'customer', text: 'Yes' },
    ],
  },
};

export function LandingPage() {
  const storyRef = useRef<HTMLDivElement | null>(null);
  const [scenario, setScenario] = useState<DemoScenarioKey>('unreachable');

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !storyRef.current) return;

    let ctx: { revert: () => void } | undefined;
    let cancelled = false;

    async function initGsap() {
      try {
        const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
          import('gsap'),
          import('gsap/ScrollTrigger'),
        ]);
        if (cancelled || !storyRef.current) return;
        gsap.registerPlugin(ScrollTrigger);

        ctx = gsap.context(() => {
          gsap.from('[data-gsap="parcel"]', {
            opacity: 0,
            y: 20,
            duration: 0.5,
            scrollTrigger: { trigger: storyRef.current, start: 'top 80%' },
          });
          gsap.from('[data-gsap="phone"]', {
            opacity: 0,
            x: 24,
            duration: 0.5,
            delay: 0.15,
            scrollTrigger: { trigger: storyRef.current, start: 'top 75%' },
          });
          gsap.from('[data-gsap="timeline-step"]', {
            opacity: 0,
            x: -12,
            stagger: 0.15,
            duration: 0.35,
            scrollTrigger: { trigger: storyRef.current, start: 'top 65%' },
          });
        }, storyRef);
      } catch {
        // Safe fallback if dynamic import is cancelled during unmount
      }
    }

    void initGsap();

    return () => {
      cancelled = true;
      ctx?.revert();
    };
  }, []);

  const activeDemo = DEMO_SCENARIOS[scenario];

  return (
    <div className="min-h-screen bg-void text-mist flex flex-col overflow-x-hidden">
      <PublicNav />

      {/* Hero Section */}
      <section className="max-w-6xl w-full mx-auto px-6 pt-16 pb-20 flex flex-col gap-10">
        <div className="max-w-3xl flex flex-col gap-6">
          <Badge
            variant="outline"
            className="w-fit text-mist border-graphite bg-carbon rounded-full px-3 py-1"
          >
            RescueFlow AI · Every failed delivery deserves another chance.
          </Badge>

          <h1 className="text-4xl md:text-6xl font-medium text-paper tracking-tight leading-none">
            Failed delivery? Rescue it on WhatsApp.
          </h1>

          <p className="text-base md:text-lg text-fog leading-relaxed max-w-2xl">
            Meet the AI-powered delivery recovery platform that turns failed delivery attempts
            into opportunities for successful delivery.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Link to="/chat">
              <Button className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md px-5 py-2.5 text-sm font-medium">
                Try the chat
              </Button>
            </Link>
            <Link to="/app">
              <Button
                variant="outline"
                className="border-graphite text-mist hover:text-paper bg-transparent rounded-md px-5 py-2.5 text-sm"
              >
                Open console
              </Button>
            </Link>
          </div>
        </div>

        {/* Interactive Scenario Demo */}
        <div
          ref={storyRef}
          className="border border-graphite bg-carbon rounded-lg p-6 flex flex-col gap-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-graphite pb-4">
            <span className="text-xs text-fog uppercase tracking-wide">
              Illustrative Example — Interactive Recovery Scenarios
            </span>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(DEMO_SCENARIOS) as DemoScenarioKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setScenario(key)}
                  className={`px-3 py-1 rounded-full text-xs border ${
                    scenario === key
                      ? 'bg-obsidian border-acid-lime text-paper'
                      : 'bg-void border-graphite text-fog hover:text-mist'
                  }`}
                >
                  {DEMO_SCENARIOS[key].label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Parcel & Timeline */}
            <div className="lg:col-span-5 flex flex-col gap-4" data-gsap="parcel">
              <Card className="bg-void border border-graphite rounded-lg p-4 shadow-none ring-0">
                <CardContent className="p-0 flex flex-col gap-2 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-graphite">
                    <span className="font-mono text-paper">DLVSAMPLE100758</span>
                    <Badge variant="outline" className="text-coral-red border-coral-red rounded-sm">
                      Delivery failed
                    </Badge>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-fog">Reason</span>
                    <span className="font-mono text-mist">{activeDemo.reasonCode}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-fog">Payment</span>
                    <span className="text-mist">COD · ₹649</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-graphite">
                    <span className="text-fog">Illustrative Outcome</span>
                    <span className="text-pulse-green font-medium">{activeDemo.outcome}</span>
                  </div>
                </CardContent>
              </Card>

              <div className="flex flex-col gap-2 border-l border-graphite pl-4 text-xs">
                <div data-gsap="timeline-step" className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-coral-red" />
                  <span className="text-mist">NDR received from TMS</span>
                </div>
                <div data-gsap="timeline-step" className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-fog" />
                  <span className="text-mist">WhatsApp recovery initiated</span>
                </div>
                <div data-gsap="timeline-step" className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-acid-lime" />
                  <span className="text-mist">Policy &amp; consent validated</span>
                </div>
                <div data-gsap="timeline-step" className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-pulse-green" />
                  <span className="text-paper">{activeDemo.outcome}</span>
                </div>
              </div>
            </div>

            {/* Chat Preview */}
            <div
              data-gsap="phone"
              className="lg:col-span-7 bg-void border border-graphite rounded-lg p-5 flex flex-col gap-3"
            >
              <div className="flex items-center justify-between border-b border-graphite pb-3">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-pulse-green" />
                  <span className="text-xs text-paper font-medium">WhatsApp Recovery Thread</span>
                </div>
                <Badge variant="secondary" className="bg-obsidian text-mist border border-graphite rounded-sm">
                  {activeDemo.languageTag}
                </Badge>
              </div>

              <div className="flex flex-col gap-3 text-sm">
                {activeDemo.messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={
                      m.role === 'agent'
                        ? 'self-start bg-carbon rounded-lg py-2.5 px-4 max-w-[85%] text-mist'
                        : 'self-end bg-obsidian rounded-lg py-2.5 px-4 max-w-[85%] text-bone'
                    }
                  >
                    {m.text}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Workflow */}
      <section className="border-t border-graphite py-20">
        <div className="max-w-6xl mx-auto px-6 flex flex-col gap-8">
          <div className="flex flex-col gap-2">
            <span className="text-xs text-fog uppercase tracking-wide">How it works</span>
            <h2 className="text-2xl md:text-4xl font-medium text-paper tracking-tight">
              NDR → AI Agent → Customer → TMS
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {[
              {
                step: '01 · NDR',
                icon: Package,
                title: 'Detect failed delivery',
                body: 'Ingests open NDRs from Dellivery TMS via polling or webhook events.',
              },
              {
                step: '02 · Agent',
                icon: Bot,
                title: 'Structured AI triage',
                body: 'Gemini classifies intent and language with Zod validation and PII masking.',
              },
              {
                step: '03 · Customer',
                icon: MessageSquare,
                title: 'WhatsApp resolution',
                body: 'Collects reattempt slots, address + landmark, prepaid switch, or STOP opt-out.',
              },
              {
                step: '04 · TMS',
                icon: Truck,
                title: 'Idempotent write-back',
                body: 'Validates policy in backend code and reconciles TMS state after every write.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Card
                  key={item.step}
                  className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0"
                >
                  <CardContent className="p-0 flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-acid-lime">{item.step}</span>
                      <Icon className="size-4 text-ash" />
                    </div>
                    <h3 className="text-sm font-medium text-paper">{item.title}</h3>
                    <p className="text-xs text-fog leading-relaxed">{item.body}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Multilingual & Safety */}
      <section className="border-t border-graphite py-20">
        <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="bg-carbon border border-graphite rounded-lg p-6 shadow-none ring-0">
            <CardContent className="p-0 flex flex-col gap-4">
              <span className="text-xs text-fog uppercase tracking-wide">Multilingual AI</span>
              <h3 className="text-xl font-medium text-paper">
                Meets customers in their language
              </h3>
              <p className="text-sm text-fog leading-relaxed">
                Supports English, Hindi (हिन्दी), Hinglish, and Tamil (தமிழ்) with native script
                recognition and strict backend slot validation.
              </p>
              <div className="flex flex-wrap gap-2">
                {['English', 'हिन्दी (Hindi)', 'Hinglish', 'தமிழ் (Tamil)'].map((lang) => (
                  <Badge
                    key={lang}
                    variant="outline"
                    className="border-graphite text-mist rounded-sm"
                  >
                    {lang}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="bg-carbon border border-graphite rounded-lg p-6 shadow-none ring-0">
            <CardContent className="p-0 flex flex-col gap-4">
              <span className="text-xs text-fog uppercase tracking-wide flex items-center gap-1.5">
                <ShieldCheck className="size-4 text-pulse-green" />
                Safety &amp; Human Oversight
              </span>
              <h3 className="text-xl font-medium text-paper">
                Code-enforced guardrails, never prompt-only
              </h3>
              <ul className="text-sm text-fog flex flex-col gap-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="size-3.5 text-pulse-green shrink-0" />
                  PII masked ([PHONE], [NAME]) before every LLM call and log
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="size-3.5 text-pulse-green shrink-0" />
                  Zero refund or discount promises — enforced in code
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="size-3.5 text-pulse-green shrink-0" />
                  Asia/Kolkata date checks (today to +3 days, no Sundays)
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="size-3.5 text-pulse-green shrink-0" />
                  Instant STOP opt-out and 1-click human operator takeover
                </li>
              </ul>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t border-graphite py-20">
        <div className="max-w-6xl mx-auto px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-medium text-paper">
              Turn delivery failures into successful recoveries.
            </h2>
            <p className="text-sm text-fog">
              Test a live sandbox NDR in the customer chat or inspect operations in the console.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/chat">
              <Button className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md px-5">
                Try the chat
              </Button>
            </Link>
            <Link to="/app">
              <Button variant="outline" className="border-graphite text-mist rounded-md px-5">
                Open console
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}

export default LandingPage;
