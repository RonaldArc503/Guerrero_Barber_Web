import { navigate } from 'astro:transitions/client';
import Skeleton from './Skeleton';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { SubmitEvent } from 'react';
import { ArrowRight, LogOut, Settings, UserRound } from 'lucide-react';
import { authError, createProfile, returnPath, useAccount } from '../lib/account';
import { loyaltyStaffRole } from '../lib/loyalty-access';

const Favorites = lazy(() => import('./AccountFavorites'));

type Mode = 'login' | 'register' | 'reset';

function GoogleButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return <button type="button" className="google-auth-button" disabled={disabled} onClick={onClick}>
    <img src="/media/google-mark.png" alt="" width={20} height={20} decoding="async" />
    <span>{label}</span>
  </button>;
}

function ProfileAvatar({ name, photoUrl }: { name: string; photoUrl: string | null | undefined }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const photoSource = photoUrl && photoUrl.startsWith('https://') && photoUrl !== failedUrl ? photoUrl : null;
  return <span className="profile-icon">
    {photoSource
      ? <img src={photoSource} alt="Foto de perfil de Google" width={53} height={53} referrerPolicy="no-referrer" onError={() => setFailedUrl(photoSource)} />
      : <><UserRound size={26} aria-hidden="true" /><span className="profile-initial" aria-hidden="true">{Array.from(name.trim())[0]?.toLocaleUpperCase('es') || 'U'}</span></>}
  </span>;
}

export default function Account() {
  const { user, profile, loading, error } = useAccount();
  const staff = loyaltyStaffRole(profile?.role);
  const [mode, setMode] = useState<Mode>('login');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  const [email, setEmail] = useState('');
  const [interactive, setInteractive] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [googleClient, setGoogleClient] = useState<typeof import('../lib/firebase')>();
  const [linkedGoogle, setLinkedGoogle] = useState<{ uid: string; photoUrl: string | null } | null>(null);
  const googleProvider = user?.providerData.find(provider => provider.providerId === 'google.com');
  const recentlyLinked = linkedGoogle?.uid === user?.uid ? linkedGoogle : null;
  const hasGoogle = Boolean(recentlyLinked || googleProvider);
  const photoUrl = googleProvider?.photoURL ?? recentlyLinked?.photoUrl;
  const googleReady = Boolean(googleClient?.auth) && !loading;

  useEffect(() => {
    let mounted = true;
    setInteractive(true);
    void import('../lib/firebase').then(client => {
      if (mounted) setGoogleClient(client);
    }, () => {
      if (mounted) setProblem('No pudimos preparar el acceso con Google. Recarga la página e inténtalo de nuevo.');
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (busy || !user || !profile?.active) return;
    const path = returnPath(new URLSearchParams(window.location.search).get('volver'));
    if (path !== '/cuenta/') void navigate(path, { history: 'replace' });
  }, [busy, user, profile?.active]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!interactive || busy) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') || '');
    const address = String(form.get('email') || '').trim();
    const name = String(form.get('name') || '').trim();
    setProblem('');
    setMessage('');
    if (mode === 'register' && (!name || password !== form.get('confirmation'))) {
      setProblem(!name ? 'Escribe tu nombre.' : 'Las contraseñas no coinciden.');
      return;
    }
    setBusy(true);
    try {
      const { auth, createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword } = await import('../lib/firebase');
      if (!auth) throw new Error('Firebase no disponible');
      await auth.authStateReady();
      if (auth.currentUser) return;
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, address);
        setMessage('Si el correo tiene una cuenta, recibirás un enlace para restablecer la contraseña.');
        setMode('login');
      } else if (mode === 'register') {
        const { user } = await createUserWithEmailAndPassword(auth, address, password);
        await createProfile(user, name);
      } else {
        await signInWithEmailAndPassword(auth, address, password);
      }
    } catch (error) {
      setProblem(authError(error, mode === 'register' ? 'No pudimos completar el registro.' : 'No pudimos completar la solicitud.'));
    } finally {
      setBusy(false);
    }
  }

  async function restore(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    if (!name) return;
    setBusy(true);
    setProblem('');
    try {
      await createProfile(user, name);
    } catch {
      setProblem('No pudimos completar el perfil. Intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  async function continueWithGoogle(linking: boolean) {
    if (!interactive || busy || !googleReady || !googleClient?.auth) return;
    const { auth, GoogleAuthProvider, linkWithPopup, signInWithPopup } = googleClient;
    const current = auth.currentUser;
    setBusy(true);
    setProblem('');
    setMessage('');
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      if (linking) {
        if (!current || current.uid !== user?.uid || !profile?.active) return;
        const result = await linkWithPopup(current, provider);
        const identity = result.user.providerData.find(item => item.providerId === 'google.com');
        setLinkedGoogle({ uid: result.user.uid, photoUrl: identity?.photoURL ?? null });
        setMessage('Tu cuenta de Google quedó vinculada.');
      } else if (!current) {
        const result = await signInWithPopup(auth, provider);
        await createProfile(result.user, result.user.displayName?.trim().slice(0, 100) || 'Cliente');
      }
    } catch (error) {
      setProblem(authError(error, linking ? 'No pudimos vincular Google. Intenta de nuevo.' : 'No pudimos iniciar sesión con Google. Intenta de nuevo.'));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    try {
      const { auth, signOut } = await import('../lib/firebase');
      if (auth) await signOut(auth);
      setLinkedGoogle(null);
      setSettingsOpen(false);
    } catch {
      setProblem('No pudimos cerrar la sesión. Intenta de nuevo.');
    }
  }

  function change(next: Mode) { setMode(next); setProblem(''); setMessage(''); }

  return <>
    <div className="page-heading"><h1>Mi cuenta</h1>{!loading && !user && <p>Accede con tu cuenta de Guerrero.</p>}</div>
    {problem && <p className="notice" role="alert">{problem}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {loading ? <Skeleton variant="account" /> : user ? (
      profile?.active ? <div className="account-layout">
        <aside className="panel profile-card">
          <div className="profile-mobile-heading">
            <h1>Mi perfil</h1>
            <button className="profile-settings-toggle" type="button" aria-label="Configuración" aria-expanded={settingsOpen} aria-controls="profile-settings" onClick={() => setSettingsOpen(!settingsOpen)}>
              <Settings size={24} aria-hidden="true" />
            </button>
          </div>
          <div className="profile-identity">
            <ProfileAvatar key={user.uid} name={profile.name} photoUrl={photoUrl} />
            <div className="profile-details"><h2>{profile.name}</h2>{profile.email && <p>{profile.email}</p>}</div>
          </div>
          {profile.role === 'client' && <a className="text-link profile-loyalty-link" href="/lealtad/">Mi lealtad <ArrowRight size={16} aria-hidden="true" /></a>}
          {profile.role === 'client' && <a className="text-link profile-loyalty-link" href="/mis-cortes/">Mis cortes <ArrowRight size={16} aria-hidden="true" /></a>}
          {staff && <a className="text-link profile-loyalty-link" href="/expedientes/">Expedientes <ArrowRight size={16} aria-hidden="true" /></a>}
          {staff && <a className="btn btn-primary" href="/lealtad/">Registrar visita por QR <ArrowRight size={16} aria-hidden="true" /></a>}
          <div id="profile-settings" className="profile-settings" data-open={settingsOpen}>
            {hasGoogle ? <p>Google vinculado</p> : <GoogleButton label="Vincular Google" disabled={busy || !googleReady} onClick={() => void continueWithGoogle(true)} />}
            <button type="button" className="btn btn-outline" disabled={busy} onClick={logout}><LogOut size={16} aria-hidden="true" /> Cerrar sesión</button>
          </div>
        </aside>
        <Suspense fallback={<Skeleton variant="favorites" />}><Favorites key={user.uid} uid={user.uid} profile={profile} /></Suspense>
        {(profile.role === 'client' || staff) && <section className="profile-activity" aria-labelledby="profile-activity-title">
          <h2 className="profile-section-label" id="profile-activity-title">Actividad</h2>
          {profile.role === 'client' ? <>
            <a href="/mis-cortes/">
              <span>Mis cortes<small>Historial de fotos de tus cortes</small></span>
              <ArrowRight size={16} aria-hidden="true" />
            </a>
            <a href="/lealtad/">
              <span>Mi lealtad<small>Tus visitas y recompensas</small></span>
              <ArrowRight size={16} aria-hidden="true" />
            </a>
          </> : <a href="/expedientes/">
            <span>Expedientes<small>Historial de cortes de clientes</small></span>
            <ArrowRight size={16} aria-hidden="true" />
          </a>}
        </section>}
      </div> : <div className="panel auth-panel">
        {profile ? <><h2>Cuenta desactivada</h2><p>Consulta al equipo de Guerrero para recuperar el acceso.</p></> : !error &&
          <form method="post" onSubmit={restore}><h2>Completa tu perfil</h2><label>Nombre completo<input name="name" autoComplete="name" required maxLength={100} defaultValue={user.displayName || ''} /></label>
            <button type="submit" className="btn btn-primary" disabled={busy}>Guardar perfil</button></form>}
        <button type="button" className="btn btn-outline" onClick={logout}><LogOut size={16} /> Cerrar sesión</button>
      </div>
    ) : <div className="panel auth-panel account-guest">
      {mode !== 'reset' && <>
        <GoogleButton label="Continuar con Google" disabled={busy || !interactive || !googleReady} onClick={() => void continueWithGoogle(false)} />
        <p className="auth-divider">o usa tu correo</p>
      </>}
      <div className="auth-tabs" aria-label="Acceso a la cuenta">
        <button className="chip" type="button" aria-pressed={mode === 'login'} disabled={busy || !interactive} onClick={() => change('login')}>Iniciar sesión</button>
        <button className="chip" type="button" aria-pressed={mode === 'register'} disabled={busy || !interactive} onClick={() => change('register')}>Registrarme</button>
      </div>
      <form method="post" key={mode} onSubmit={submit}>
        {mode === 'reset' && <h2>Restablecer contraseña</h2>}
        {mode === 'register' && <label>Nombre completo<input name="name" autoComplete="name" required maxLength={100} /></label>}
        <label>Correo electrónico<input name="email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>
        {mode !== 'reset' && <label>Contraseña<input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required minLength={mode === 'register' ? 6 : undefined} /></label>}
        {mode === 'register' && <label>Confirmar contraseña<input name="confirmation" type="password" autoComplete="new-password" required minLength={6} /></label>}
        <button type="submit" className="btn btn-primary" disabled={busy || !interactive}>{busy ? 'Un momento…' : mode === 'reset' ? 'Enviar enlace' : mode === 'register' ? 'Crear cuenta' : 'Entrar'} <ArrowRight size={17} /></button>
      </form>
      {mode === 'login' && <button type="button" className="text-link" disabled={!interactive || busy} onClick={() => change('reset')}>Olvidé mi contraseña</button>}
      {mode === 'reset' && <button type="button" className="text-link" disabled={!interactive} onClick={() => change('login')}>Volver al acceso</button>}
    </div>}
  </>;
}
