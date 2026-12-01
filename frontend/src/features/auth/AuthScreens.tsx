import { Eye, EyeOff, LoaderCircle, MailCheck, RefreshCw, ShieldCheck, Zap } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button, Field, Input } from '../../components/ui';
import { cn as clsx } from '../../lib/cn';
import { ThemeToggle } from '../../lib/theme';
import { supabase } from '../../lib/supabase';

/** Where password-reset emails send people back to. */
export const RESET_PATH = '/reset-password';
const MIN_PASSWORD = 8;

/* ------------------------------------------------------------------ layout */

function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path d="M16 3 29 28H22.5L16 15.2 9.5 28H3z" fill="var(--color-brand)" />
      <path d="M12.2 22.5h7.6l1.6 3H10.6z" fill="var(--color-brand-strong)" />
    </svg>
  );
}

function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-ink lg:grid-cols-[1fr_minmax(0,560px)]">
      {/* Brand panel (large screens) */}
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-brand-soft via-raised to-brand/20 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="flex items-center gap-3">
          <Mark className="size-9" />
          <div className="leading-tight">
            <div className="ident text-xl tracking-wide text-fg">APEX</div>
            <div className="text-xs text-muted">Command Centre</div>
          </div>
        </div>
        <div className="max-w-md">
          <h2 className="text-3xl leading-tight font-semibold text-fg">Shop, Rail, OTR and AI. One clear view of the yard.</h2>
          <ul className="mt-8 flex flex-col gap-4 text-sm text-muted">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-panel text-brand-strong shadow-card"><Zap className="size-4" aria-hidden /></span>
              Breakdowns flow from roadside call to work order to invoice.
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-panel text-brand-strong shadow-card"><RefreshCw className="size-4" aria-hidden /></span>
              Live collaboration. See who is editing a work order right now.
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-panel text-brand-strong shadow-card"><ShieldCheck className="size-4" aria-hidden /></span>
              Every request is verified. What you can do depends on your role.
            </li>
          </ul>
        </div>
        <p className="text-xs text-muted">© Apex Trailer Group · Prototype with fictional sample data</p>
        {/* soft decorative rings */}
        <div className="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full border-[40px] border-panel/40" aria-hidden />
        <div className="pointer-events-none absolute -top-16 right-24 size-48 rounded-full border-[24px] border-panel/30" aria-hidden />
      </aside>

      {/* Form column */}
      <main className="relative flex items-center justify-center px-4 py-10 sm:px-8">
        <ThemeToggle className="absolute top-4 right-4" />
        <div className="modal-in w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <Mark className="size-8" />
            <div className="leading-tight">
              <div className="ident text-lg tracking-wide">APEX</div>
              <div className="text-[11px] text-faint">Command Centre</div>
            </div>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

function Alert({ tone, children }: { tone: 'error' | 'info'; children: ReactNode }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={clsx(
        'rounded-lg border px-3 py-2.5 text-sm',
        tone === 'error' ? 'border-apex/30 bg-apex-soft text-apex' : 'border-brand/25 bg-brand-soft text-brand-strong',
      )}
    >
      {children}
    </p>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-[18px]" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function PasswordInput({ id, value, onChange, autoComplete }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={shown ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        required
        minLength={autoComplete === 'new-password' ? MIN_PASSWORD : undefined}
        className="h-10 pr-10"
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-faint hover:text-fg"
        aria-label={shown ? 'Hide password' : 'Show password'}
      >
        {shown ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </div>
  );
}

/** Supabase errors are fine for people, but a few deserve plainer words. */
function friendly(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'That email and password do not match. Try again or reset your password.';
  if (/email not confirmed/i.test(message)) return 'Please confirm your email first. Check your inbox for the link.';
  if (/user already registered/i.test(message)) return 'An account with this email already exists. Sign in instead.';
  if (/rate limit|too many/i.test(message)) return 'Too many attempts. Please wait a minute and try again.';
  return message;
}

/** Error passed back in the URL by an OAuth or email link (e.g. expired link). */
function urlError(): string | null {
  const params = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const msg = params.get('error_description') ?? hash.get('error_description');
  return msg ? msg.replace(/\+/g, ' ') : null;
}

/* ------------------------------------------------------------- sign in/up */

type View = 'sign_in' | 'sign_up' | 'forgot' | 'check_email';

export function AuthScreen() {
  const [view, setView] = useState<View>('sign_in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState<'form' | 'google' | null>(null);
  const [error, setError] = useState<string | null>(urlError);
  const [notice, setNotice] = useState<string | null>(null);

  const go = (v: View) => {
    setView(v);
    setError(null);
    setNotice(null);
  };

  const google = async () => {
    setBusy('google');
    setError(null);
    const { error: err } = await supabase!.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (err) {
      setError(friendly(err.message));
      setBusy(null);
    }
    // On success the browser leaves for Google; keep the spinner until then.
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy('form');
    setError(null);
    setNotice(null);
    const auth = supabase!.auth;
    try {
      if (view === 'sign_in') {
        const { error: err } = await auth.signInWithPassword({ email: email.trim(), password });
        if (err) throw err;
      } else if (view === 'sign_up') {
        if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters for your password.`);
        const { data, error: err } = await auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: window.location.origin, data: { full_name: fullName.trim() } },
        });
        if (err) throw err;
        if (!data.session) {
          setNotice(`We sent a confirmation link to ${email.trim()}. Open it to activate your account.`);
          setView('check_email');
        }
      } else if (view === 'forgot') {
        const { error: err } = await auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}${RESET_PATH}`,
        });
        if (err) throw err;
        setNotice(`If an account exists for ${email.trim()}, a reset link is on its way.`);
        setView('check_email');
      }
    } catch (err) {
      setError(friendly(err instanceof Error ? err.message : 'Something went wrong. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  if (view === 'check_email') {
    return (
      <AuthLayout>
        <div className="flex flex-col gap-5 rounded-2xl border border-line bg-panel p-8 shadow-xl">
          <span className="flex size-12 items-center justify-center rounded-xl bg-brand-soft text-brand-strong">
            <MailCheck className="size-6" aria-hidden />
          </span>
          <div>
            <h1 className="text-xl font-semibold">Check your email</h1>
            <p className="mt-2 text-sm text-muted">{notice}</p>
          </div>
          <Button variant="secondary" className="h-10" onClick={() => go('sign_in')}>
            Back to sign in
          </Button>
        </div>
      </AuthLayout>
    );
  }

  const titles: Record<Exclude<View, 'check_email'>, [string, string]> = {
    sign_in: ['Welcome back', 'Sign in to the Apex Command Centre.'],
    sign_up: ['Create your account', 'New accounts start as Technician. An owner can change your role.'],
    forgot: ['Reset your password', 'Enter your email and we will send you a reset link.'],
  };
  const [title, subtitle] = titles[view];

  return (
    <AuthLayout>
      <div className="flex flex-col gap-6 rounded-2xl border border-line bg-panel p-6 shadow-xl sm:p-8">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1.5 text-sm text-muted">{subtitle}</p>
        </header>

        {view !== 'forgot' && (
          <>
            <Button type="button" variant="secondary" className="h-10" onClick={google} loading={busy === 'google'} disabled={busy !== null} icon={<GoogleIcon />}>
              Continue with Google
            </Button>
            <div className="flex items-center gap-3 text-xs text-faint">
              <span className="h-px flex-1 bg-line" />
              or with email
              <span className="h-px flex-1 bg-line" />
            </div>
          </>
        )}

        <form onSubmit={submit} className="flex flex-col gap-4">
          {view === 'sign_up' && (
            <Field label="Full name">
              {(id) => <Input id={id} value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" required maxLength={80} className="h-10" />}
            </Field>
          )}
          <Field label="Email">
            {(id) => (
              <Input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required className="h-10" placeholder="you@company.com" />
            )}
          </Field>
          {view !== 'forgot' && (
            <Field label="Password" hint={view === 'sign_up' ? `At least ${MIN_PASSWORD} characters.` : undefined}>
              {(id) => (
                <PasswordInput id={id} value={password} onChange={setPassword} autoComplete={view === 'sign_up' ? 'new-password' : 'current-password'} />
              )}
            </Field>
          )}
          {view === 'sign_in' && (
            <button type="button" onClick={() => go('forgot')} className="-mt-2 self-end text-[13px] font-medium text-brand-strong hover:underline">
              Forgot password?
            </button>
          )}

          {error && <Alert tone="error">{error}</Alert>}

          <Button type="submit" variant="primary" className="h-10" loading={busy === 'form'} disabled={busy !== null}>
            {view === 'sign_in' ? 'Sign in' : view === 'sign_up' ? 'Create account' : 'Send reset link'}
          </Button>
        </form>

        <p className="text-center text-sm text-muted">
          {view === 'sign_in' ? (
            <>
              New to Apex?{' '}
              <button type="button" onClick={() => go('sign_up')} className="font-medium text-brand-strong hover:underline">
                Create an account
              </button>
            </>
          ) : (
            <>
              {view === 'sign_up' ? 'Already have an account? ' : 'Remembered it? '}
              <button type="button" onClick={() => go('sign_in')} className="font-medium text-brand-strong hover:underline">
                Sign in
              </button>
            </>
          )}
        </p>
      </div>
    </AuthLayout>
  );
}

/* ---------------------------------------------------------- reset password */

export function ResetPasswordScreen({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters for your password.`);
    if (password !== confirm) return setError('The two passwords do not match.');
    setBusy(true);
    const { error: err } = await supabase!.auth.updateUser({ password });
    setBusy(false);
    if (err) return setError(friendly(err.message));
    onDone();
  };

  return (
    <AuthLayout>
      <form onSubmit={submit} className="flex flex-col gap-5 rounded-2xl border border-line bg-panel p-6 shadow-xl sm:p-8">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
          <p className="mt-1.5 text-sm text-muted">You are signed in from your reset link. Set a new password to continue.</p>
        </header>
        <Field label="New password" hint={`At least ${MIN_PASSWORD} characters.`}>
          {(id) => <PasswordInput id={id} value={password} onChange={setPassword} autoComplete="new-password" />}
        </Field>
        <Field label="Confirm new password">
          {(id) => <PasswordInput id={id} value={confirm} onChange={setConfirm} autoComplete="new-password" />}
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" className="h-10" loading={busy}>
          Save password
        </Button>
      </form>
    </AuthLayout>
  );
}

/* ------------------------------------------------------------------ splash */

export function SessionSplash({ error, onRetry, onSignOut }: { error?: string; onRetry?: () => void; onSignOut?: () => void }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-ink px-6 text-center">
      <Mark className="size-10" />
      {error ? (
        <>
          <div className="max-w-sm">
            <p className="font-medium">We could not load your account</p>
            <p className="mt-1 text-sm text-muted">{error}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="primary" onClick={onRetry}>Try again</Button>
            <Button variant="secondary" onClick={onSignOut}>Sign out</Button>
          </div>
        </>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          Signing you in…
        </p>
      )}
    </div>
  );
}
