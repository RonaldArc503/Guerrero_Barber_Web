import { lazy, Suspense } from 'react';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import Skeleton from './Skeleton';
import { accountHref, retryAccountProfile, useAccount } from '../lib/account';
import '../styles/loyalty-activation.css';

const LoyaltyClub = lazy(() => import('./LoyaltyClub'));
const LoyaltyStaff = lazy(() => import('./LoyaltyStaff'));

export default function Loyalty() {
  const { loading, user, profile, error } = useAccount();
  if (error) return <div className="notice" role="alert">
    <span>{error}</span>
    {user && <button className="text-link" type="button" onClick={retryAccountProfile}>Reintentar</button>}
  </div>;
  if (loading) return <Skeleton variant="loyalty" />;
  if (!user) return <section className="club-frame club-unlock loyalty-guest">
    <span className="club-lock" aria-hidden="true"><LockKeyhole size={27} /></span>
    <h2>Tu tarjeta de Lealtad</h2>
    <p>Inicia sesión para ver tu tarjeta, tus sellos y tu código QR.</p>
    <a className="btn btn-primary" href={accountHref('/lealtad/')} data-astro-reload>Iniciar sesión <ArrowRight size={18} /></a>
  </section>;
  if (!profile?.active) return <p className="panel state">Necesitas un perfil activo para entrar al Club. <a className="text-link" href="/cuenta/">Ver mi cuenta</a></p>;
  if (profile.role === 'barber') return <Suspense fallback={<Skeleton variant="loyalty" />}>
    <LoyaltyStaff key={user.uid} user={user} name={profile.name} />
  </Suspense>;
  if (profile.role !== 'client') return <p className="panel state">La tarjeta de lealtad y Mi QR están disponibles para clientes. Para registrar visitas, usa la app Android.</p>;
  return <Suspense fallback={<Skeleton variant="loyalty" />}>
    <LoyaltyClub key={user.uid} uid={user.uid} name={profile.name} />
  </Suspense>;
}
