import { Suspense } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LogOut, Receipt, Store } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { PantallaCargando, cx } from './ui';
import { LogoSimbolo } from './Logo';
import { ControlesAccesibilidad } from './Accesibilidad';

export function LayoutAdmin() {
  const { usuario, cerrarSesion } = useAuth();
  const navigate = useNavigate();

  const salir = async () => {
    await cerrarSesion();
    navigate('/login', { replace: true });
  };

  return (
    <div>
      <header className="admin-barra">
        <div className="admin-barra-interior">
          <Link to="/admin" className="flex gap-8 admin-marca">
            <LogoSimbolo size={50} className="marca-logo" />
            <span className="marca-texto">
              <span className="marca-nombre">YMRO-FLOUR</span>
              <span className="marca-sub">Administración</span>
            </span>
          </Link>
          <nav className="admin-nav" aria-label="Navegación de administración">
            <NavLink to="/admin" end className={({ isActive }) => cx('admin-enlace', isActive && 'activo')}>
              <Store size={17} aria-hidden /> Panaderías
            </NavLink>
            <NavLink to="/admin/cobro" className={({ isActive }) => cx('admin-enlace', isActive && 'activo')}>
              <Receipt size={17} aria-hidden /> Cobro
            </NavLink>
          </nav>
          <div className="flex gap-8" style={{ marginLeft: 'auto', alignItems: 'center' }}>
            <ControlesAccesibilidad compacto className="admin-accesibilidad" />
            <span className="mas-pequeno admin-usuario truncar">{usuario?.nombre}</span>
            <button type="button" className="admin-salir" onClick={salir} title="Cerrar sesión" aria-label="Cerrar sesión">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </header>
      <main className="pagina">
        <Suspense fallback={<PantallaCargando />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
