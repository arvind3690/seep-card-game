'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { ApiError } from '@/lib/api';
import { friendlyError } from '@/lib/moves';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session-store';

type Mode = 'guest' | 'login' | 'register';

const TABS: { mode: Mode; label: string }[] = [
  { mode: 'guest', label: 'Guest' },
  { mode: 'login', label: 'Sign in' },
  { mode: 'register', label: 'Register' },
];

function friendlyErrorFor(err: ApiError): string {
  if (err.code === 'INVALID_CREDENTIALS') return 'Wrong email or password.';
  if (err.code === 'EMAIL_TAKEN') return 'That email is already registered.';
  if (err.code === 'INVALID_PAYLOAD') return err.message;
  return friendlyError(err.code, err.message);
}

function AuthForm() {
  const params = useSearchParams();
  const router = useRouter();
  const initial = params.get('mode');
  const [mode, setMode] = useState<Mode>(
    initial === 'login' || initial === 'register' ? initial : 'guest',
  );
  const [nickname, setNickname] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const session = useSession();
  const next = params.get('next');
  const target = next?.startsWith('/') && !next.startsWith('//') ? next : '/lobby';
  const upgrading = session.me?.isGuest === true && mode === 'register';

  // Already signed in (or the refresh cookie is still valid): go straight back to where they came from.
  const { status, load } = session;
  useEffect(() => {
    // Not for "register": a signed-in guest comes here on purpose to upgrade their account.
    if (!next || initial === 'register') return;
    if (status === 'unknown') void load().catch(() => undefined);
    else if (status === 'signed-in') router.replace(target);
  }, [next, initial, status, load, router, target]);

  async function submit(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'guest') await session.guest(nickname);
      else if (mode === 'login') await session.login(email, password);
      else await session.register(username, email, password);
      router.replace(target);
    } catch (err) {
      setError(err instanceof ApiError ? friendlyErrorFor(err) : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  const submitLabel =
    mode === 'guest' ? 'Play as guest' : mode === 'login' ? 'Sign in' : 'Create account';

  return (
    <div className="panel w-full max-w-sm p-6">
      <div className="mb-6 grid grid-cols-3 gap-1 rounded-lg bg-black/40 p-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.mode}
            type="button"
            role="tab"
            aria-selected={mode === t.mode}
            onClick={() => {
              setMode(t.mode);
              setError(null);
            }}
            className={cn(
              'rounded-md py-2 text-sm font-semibold text-foreground/70',
              mode === t.mode && 'bg-gold text-black',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        {mode === 'guest' ? (
          <div className="space-y-1.5">
            <Label htmlFor="nickname">Pick a nickname</Label>
            <Input
              id="nickname"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="e.g. SweepKing"
              minLength={3}
              maxLength={20}
              required
              autoFocus
            />
            <p className="text-xs text-foreground/50">
              No email needed. Register later to keep your progress.
            </p>
          </div>
        ) : null}
        {mode === 'register' ? (
          <div className="space-y-1.5">
            <Label htmlFor="username">Display name</Label>
            <Input
              id="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              minLength={3}
              maxLength={20}
              required
            />
          </div>
        ) : null}
        {mode !== 'guest' ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={mode === 'register' ? 8 : 1}
                required
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              />
            </div>
          </>
        ) : null}
        {upgrading ? (
          <p className="text-xs text-gold-light/80">
            Your guest chips and stats move to the new account.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        ) : null}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Please wait…' : submitLabel}
        </Button>
      </form>
    </div>
  );
}

export default function AuthPage() {
  return (
    <section className="felt felt-noise flex flex-1 items-center justify-center px-4 py-10">
      <Suspense>
        <AuthForm />
      </Suspense>
    </section>
  );
}
