// LocalFlow account window. Clerk sign-in runs here (on the loopback sync host) and publishes this computer
// to the account, like Niwa Code's account page; the computer list it reads is handed to the main process.
import { StrictMode, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ClerkProvider, SignIn, useAuth, useClerk, useUser } from '@clerk/react';
import { accountEnvironments, removeAccountEnvironment, saveAccountEnvironment, type AccountEnvironment } from './account-flow';
import './account.css';

type Account = { name: string; email: string; imageUrl: string };
type Bridge = {
  environment: () => Promise<{ environment: AccountEnvironment | null }>;
  signedIn: (value: { userId: string; account: Account }) => Promise<AccountEnvironment>;
  environments: (value: { environments: AccountEnvironment[]; userId: string }) => Promise<void>;
  signedOut: () => Promise<unknown>;
  hide: () => Promise<void>;
  onPublish: (callback: (environment: AccountEnvironment) => void) => () => void;
  onSignOut: (callback: () => void) => () => void;
};
declare global { interface Window { localflowAccount?: Bridge } }

const REFRESH_MS = 20_000;
const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || '';
const pageUrl = `${location.origin}${location.pathname}`;
const dark = matchMedia('(prefers-color-scheme: dark)').matches;
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function Shell({ children }: { children: ReactNode }) {
  return <main className="account"><header><img src="./localflow-logo.png" alt="" /><strong>LocalFlow</strong></header>{children}</main>;
}

function AccountPage({ bridge }: { bridge: Bridge }) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const { user } = useUser();
  const clerk = useClerk();
  const [self, setSelf] = useState<AccountEnvironment | null>(null);
  const [computers, setComputers] = useState<AccountEnvironment[]>([]);
  const [error, setError] = useState('');
  const [slow, setSlow] = useState(false);
  const userRef = useRef(user);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const signedIn = useRef(false);
  userRef.current = user;

  // Refreshes run one at a time: publish this computer, then hand the account's computers to LocalFlow.
  const refresh = useCallback((mode: 'link' | 'read' | AccountEnvironment) => {
    queue.current = queue.current.then(async () => {
      const current = userRef.current;
      if (!current || !userId) return;
      try {
        const environment = mode === 'link'
          ? await bridge.signedIn({ userId, account: { name: current.fullName || current.username || '', email: current.primaryEmailAddress?.emailAddress || '', imageUrl: current.imageUrl || '' } })
          : mode === 'read' ? (await bridge.environment()).environment : mode;
        setSelf(environment);
        const fresh = environment?.endpoint ? await saveAccountEnvironment(current, environment) : await current.reload();
        const list = accountEnvironments(fresh);
        await bridge.environments({ environments: list, userId });
        setComputers(list);
        setError('');
      } catch (failure) { setError(message(failure)); }
    });
    return queue.current;
  }, [bridge, userId]);

  const signOut = useCallback(async () => {
    const current = userRef.current;
    try { if (current && self?.id) await removeAccountEnvironment(current, self.id); } catch { /* the entry is ignored once this computer is unlinked */ }
    signedIn.current = false;
    await bridge.signedOut();
    try { await clerk.signOut({ redirectUrl: pageUrl }); } catch (failure) { setError(message(failure)); }
  }, [bridge, clerk, self?.id]);

  useEffect(() => {
    if (isLoaded) return undefined;
    const timer = setTimeout(() => setSlow(true), 8_000);
    return () => clearTimeout(timer);
  }, [isLoaded]);

  useEffect(() => {
    if (!isLoaded) return undefined;
    if (!isSignedIn || !userId) {
      // Signed out inside the page (for example from the profile dialog): stop syncing on this computer too.
      if (signedIn.current) { signedIn.current = false; void bridge.signedOut(); }
      return undefined;
    }
    signedIn.current = true;
    void refresh('link');
    const timer = setInterval(() => void refresh('read'), REFRESH_MS);
    const offPublish = bridge.onPublish(environment => void refresh(environment));
    return () => { clearInterval(timer); offPublish(); };
  }, [bridge, isLoaded, isSignedIn, refresh, userId]);

  useEffect(() => bridge.onSignOut(() => void signOut()), [bridge, signOut]);

  if (!isLoaded) return <Shell><p>{slow ? 'Can’t reach the LocalFlow account service. Check your internet connection.' : 'Loading your account…'}</p></Shell>;
  if (!isSignedIn) return <Shell>
    <p>Sign in on each of your computers with the same account. Your notes sync directly between them and are never stored in the cloud.</p>
    <SignIn routing="hash" withSignUp oauthFlow="redirect" forceRedirectUrl={pageUrl} signUpForceRedirectUrl={pageUrl} />
  </Shell>;

  return <Shell>
    <section className="accountProfile">
      {user?.imageUrl ? <img src={user.imageUrl} alt="" /> : null}
      <div><strong>{user?.fullName || user?.username || 'Signed in'}</strong><small>{user?.primaryEmailAddress?.emailAddress}</small></div>
    </section>
    <section className="accountComputers">
      <strong>Your computers</strong>
      {computers.length ? computers.map(computer => <div key={computer.id}>
        <span>{computer.name}{computer.id === self?.id ? ' (this computer)' : ''}</span>
        <small>{computer.syncHere ? 'Syncs notes' : 'Sends its own notes only'}</small>
      </div>) : <small>{self?.endpoint ? 'Reading your computers…' : 'Connecting this computer…'}</small>}
    </section>
    {error && <p role="alert">{error}</p>}
    <footer>
      <button type="button" onClick={() => clerk.openUserProfile()}>Manage account</button>
      <button type="button" onClick={() => void signOut()}>Sign out</button>
      <button type="button" className="primary" onClick={() => void bridge.hide()}>Done</button>
    </footer>
  </Shell>;
}

function App() {
  const bridge = window.localflowAccount;
  if (!publishableKey) return <Shell><p>Account sign-in is not configured in this build.</p></Shell>;
  if (!bridge) return <Shell><p>Open your account from LocalFlow settings.</p></Shell>;
  return <ClerkProvider
    publishableKey={publishableKey}
    afterSignOutUrl={pageUrl}
    signInForceRedirectUrl={pageUrl}
    signUpForceRedirectUrl={pageUrl}
    // The Clerk application is shared with Niwa Code; name LocalFlow on its forms.
    localization={{ signIn: { start: { title: 'Sign in to LocalFlow', titleCombined: 'Continue to LocalFlow', subtitle: 'Use the same account on each of your computers.', subtitleCombined: 'Use the same account on each of your computers.' } } }}
    appearance={{ elements: { rootBox: { width: '100%' }, cardBox: { width: '100%' } }, variables: dark ? {
      colorBackground: '#191919', colorForeground: '#f1f1f1', colorMuted: '#252525', colorMutedForeground: '#a0a0a0', colorNeutral: '#f1f1f1',
      colorInput: '#252525', colorInputForeground: '#f1f1f1', colorPrimary: '#ffffff', colorPrimaryForeground: '#191919', colorBorder: '#303030',
      colorModalBackdrop: 'rgba(0, 0, 0, 0.75)', fontFamily: 'Arial, "Segoe UI", system-ui, sans-serif', borderRadius: '8px',
    } : { colorPrimary: '#191919', fontFamily: 'Arial, "Segoe UI", system-ui, sans-serif', borderRadius: '8px' } }}
  >
    <AccountPage bridge={bridge} />
  </ClerkProvider>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
