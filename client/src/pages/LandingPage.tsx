import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { PublicNav } from '@/components/PublicNav';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function LandingPage() {
  const storyRef = useRef<HTMLDivElement | null>(null);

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
          gsap.from('[data-gsap="bubble"]', {
            opacity: 0,
            y: 12,
            stagger: 0.18,
            duration: 0.4,
            scrollTrigger: { trigger: storyRef.current, start: 'top 70%' },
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

  return (
    <div className="min-h-screen bg-void text-mist flex flex-col">
      <PublicNav />

      {/* Hero Section */}
      <section className="max-w-6xl w-full mx-auto px-6 pt-20 pb-24 flex flex-col gap-12">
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

        {/* Hero Visual Composition + GSAP Storytelling Sequence */}
        <div
          ref={storyRef}
          className="border border-graphite bg-carbon rounded-lg p-6 grid grid-cols-1 lg:grid-cols-12 gap-6"
        >
          {/* Step 1 & 5: Parcel Card + Timeline */}
          <div className="lg:col-span-5 flex flex-col gap-4" data-gsap="parcel">
            <div className="flex items-center justify-between">
              <span className="text-xs text-fog uppercase tracking-wide">
                Illustrative Example — Hinglish Recovery
              </span>
              <Badge variant="outline" className="text-coral-red border-coral-red rounded-sm">
                Delivery failed
              </Badge>
            </div>

            <Card className="bg-void border border-graphite rounded-lg p-4 shadow-none ring-0">
              <CardContent className="p-0 flex flex-col gap-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-fog">AWB</span>
                  <span className="font-mono text-paper">DLVSAMPLE100758</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-fog">Reason</span>
                  <span className="text-mist">CUSTOMER_NOT_REACHABLE</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-fog">Payment</span>
                  <span className="text-mist">COD · ₹649</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-graphite">
                  <span className="text-fog">Updated Status</span>
                  <span className="text-pulse-green font-medium">Re-attempt scheduled</span>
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
                <span className="text-mist">Date &amp; slot validated (IST, non-Sunday)</span>
              </div>
              <div data-gsap="timeline-step" className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-pulse-green" />
                <span className="text-paper">TMS re-attempt confirmed</span>
              </div>
            </div>
          </div>

          {/* Step 2, 3, 4: Smartphone Chat Sequence */}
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
                Example · Hinglish
              </Badge>
            </div>

            <div className="flex flex-col gap-3 text-sm">
              <div data-gsap="bubble" className="self-start bg-carbon rounded-lg py-2.5 px-4 max-w-[80%] text-mist">
                Hi! Aaj aapka order deliver nahi ho paya kyunki phone reachable nahi tha. Kab deliver karein?
              </div>
              <div data-gsap="bubble" className="self-end bg-obsidian rounded-lg py-2.5 px-4 max-w-[80%] text-bone">
                Kal morning bhej do please.
              </div>
              <div data-gsap="bubble" className="self-start bg-carbon rounded-lg py-2.5 px-4 max-w-[80%] text-mist">
                Kal morning slot ke liye reattempt schedule kar raha hoon. Kya yeh sahi hai?
              </div>
              <div data-gsap="bubble" className="self-end bg-obsidian rounded-lg py-2.5 px-4 max-w-[80%] text-bone">
                Haan, confirm hai.
              </div>
              <div data-gsap="bubble" className="self-start bg-carbon rounded-lg py-2.5 px-4 max-w-[80%] text-pulse-green">
                Done! Aapka re-attempt TMS mein confirm ho gaya hai.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="border-t border-graphite py-20">
        <div className="max-w-6xl mx-auto px-6 flex flex-col gap-8">
          <div className="flex flex-col gap-2">
            <span className="text-xs text-fog uppercase tracking-wide">How it works</span>
            <h2 className="text-2xl md:text-4xl font-medium text-paper tracking-tight">
              NDR → Agent → Customer → TMS
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {[
              {
                step: '01 · NDR',
                title: 'Detect failed delivery',
                body: 'Ingests open NDRs from the TMS with rate-limited polling or webhooks.',
              },
              {
                step: '02 · Agent',
                title: 'Structured AI triage',
                body: 'Gemini classifies intent and language with Zod validation and PII masking.',
              },
              {
                step: '03 · Customer',
                title: 'WhatsApp resolution',
                body: 'Collects reattempt slots, address + landmark, prepaid switch, or STOP opt-out.',
              },
              {
                step: '04 · TMS',
                title: 'Idempotent write-back',
                body: 'Validates policy in backend code and reconciles TMS state after every write.',
              },
            ].map((item) => (
              <Card
                key={item.step}
                className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0"
              >
                <CardContent className="p-0 flex flex-col gap-2">
                  <span className="font-mono text-xs text-acid-lime">{item.step}</span>
                  <h3 className="text-sm font-medium text-paper">{item.title}</h3>
                  <p className="text-xs text-fog leading-relaxed">{item.body}</p>
                </CardContent>
              </Card>
            ))}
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
                Detects and replies naturally across English, Hindi, Hinglish, and Tamil while
                enforcing strict backend slot and date validation.
              </p>
              <div className="flex flex-wrap gap-2">
                {['English', 'Hindi', 'Hinglish', 'Tamil'].map((lang) => (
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
              <span className="text-xs text-fog uppercase tracking-wide">
                Safety &amp; Human Oversight
              </span>
              <h3 className="text-xl font-medium text-paper">
                Code-enforced guardrails, never prompt-only
              </h3>
              <ul className="text-sm text-fog flex flex-col gap-2">
                <li>• PII masked ([PHONE], [NAME]) before every LLM call and log</li>
                <li>• Zero refund or discount promises — enforced in code</li>
                <li>• Asia/Kolkata date checks (today to +3 days, no Sundays)</li>
                <li>• Instant STOP opt-out and 1-click human operator takeover</li>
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
              Ready to rescue failed deliveries?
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
    </div>
  );
}

export default LandingPage;
