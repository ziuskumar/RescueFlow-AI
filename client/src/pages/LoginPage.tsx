import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PublicNav } from '@/components/PublicNav';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/lib/auth';

export function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [email, setEmail] = useState('ops@rescueflow.ai');
  const [password, setPassword] = useState('RescueFlow#Ops1');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json()) as {
        token?: string;
        user?: { id: string; email: string; name: string; role: 'admin' | 'operator' };
        error?: string;
      };
      if (!res.ok || !json.token || !json.user) {
        setError(json.error ?? 'Sign in failed');
        return;
      }
      login(json.token, json.user);
      navigate('/app');
    } catch {
      setError('Unable to reach authentication server');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-void text-mist flex flex-col">
      <PublicNav />
      <main className="flex-1 flex items-center justify-center p-6">
        <Card className="w-full max-w-md bg-carbon border border-graphite rounded-lg p-6 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <h1 className="text-paper text-xl font-medium">Operator Sign In</h1>
              <p className="text-fog text-sm">
                Sign in to access the RescueFlow AI operations console.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <label htmlFor="login-email" className="text-xs text-fog uppercase tracking-wide">
                  Email
                </label>
                <Input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="bg-void border-graphite text-mist rounded-md"
                  required
                />
              </div>

              <div className="flex flex-col gap-2">
                <label htmlFor="login-password" className="text-xs text-fog uppercase tracking-wide">
                  Password
                </label>
                <Input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="bg-void border-graphite text-mist rounded-md"
                  required
                />
              </div>

              {error ? (
                <p className="text-xs text-coral-red" role="alert">
                  {error}
                </p>
              ) : null}

              <Button
                type="submit"
                disabled={loading}
                className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md w-full"
              >
                {loading ? 'Signing in...' : 'Sign in to console'}
              </Button>
            </form>

            <div className="border-t border-graphite pt-4 text-xs text-fog flex flex-col gap-1">
              <span>Demo Operator: ops@rescueflow.ai / RescueFlow#Ops1</span>
              <span>Demo Admin: admin@rescueflow.ai / RescueFlow#Admin1</span>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}

export default LoginPage;
