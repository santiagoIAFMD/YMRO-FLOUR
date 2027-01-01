import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Cake,
  Calculator,
  History,
  LayoutDashboard,
  LogOut,
  Megaphone,
  MoreHorizontal,
  PieChart,
  Receipt,
  Settings,
  ShoppingBag,
  Store,
  Target,
  TrendingUp,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { iniciales } from '../lib/formato';
import { Hoja, PantallaCargando, cx } from './ui';
import { LogoSimbolo } from './Logo';
import { ControlesAccesibilidad } from './Accesibilidad';

interface ItemNav {
  a: string;
  etiqueta: string;
  icono: LucideIcon;
  soloDueno?: boolean;
  fin?: boolean;
  grupo: string;
  descripcion: string;
}

const NAVEGACION: ItemNav[] = [
  { a: '/app', etiqueta: 'Inicio', icono: LayoutDashboard, fin: true, grupo: 'Día a día', descripcion: 'Resumen de tu panadería' },
  { a: '/app/caja', etiqueta: 'Caja', icono: Wallet, grupo: 'Día a día', descripcion: 'Ventas, gastos y fiados' },
  { a: '/app/pedidos', etiqueta: 'Pedidos', icono: ShoppingBag, grupo: 'Día a día', descripcion: 'Pedidos para recoger' },
  { a: '/app/encargos', etiqueta: 'Encargos', icono: Cake, grupo: 'Día a día', descripcion: 'Tortas y pedidos especiales' },
  { a: '/app/b2b', etiqueta: 'Clientes fijos', icono: Store, grupo: 'Día a día', descripcion: 'Entregas recurrentes' },
  { a: '/app/clientes', etiqueta: 'Clientes y QR', icono: Users, grupo: 'Día a día', descripcion: 'Clientes del barrio y QR' },
  { a: '/app/promociones', etiqueta: 'Promociones', icono: Megaphone, soloDueno: true, grupo: 'Crecimiento', descripcion: 'Campañas de sobrantes por WhatsApp' },
  { a: '/app/costos', etiqueta: 'Costos y precios', icono: Calculator, soloDueno: true, grupo: 'Números', descripcion: 'Productos, recetas e insumos' },
  { a: '/app/margen', etiqueta: 'Reporte de margen', icono: TrendingUp, soloDueno: true, grupo: 'Números', descripcion: 'Margen de cada producto' },
  { a: '/app/estadisticas', etiqueta: 'Estadísticas', icono: BarChart3, soloDueno: true, grupo: 'Números', descripcion: 'Ingresos, gastos y utilidad por día, semana o mes' },
  { a: '/app/utilidad', etiqueta: 'Utilidad', icono: PieChart, soloDueno: true, grupo: 'Números', descripcion: 'Utilidad atribuible del mes' },
  { a: '/app/meta', etiqueta: 'Meta semanal', icono: Target, soloDueno: true, grupo: 'Números', descripcion: 'Meta de ventas o de utilidad' },
  { a: '/app/cobro', etiqueta: 'Mi cobro', icono: Receipt, soloDueno: true, grupo: 'Panadería', descripcion: 'Tu factura mensual' },
  { a: '/app/equipo', etiqueta: 'Equipo', icono: UserCog, soloDueno: true, grupo: 'Panadería', descripcion: 'Usuarios de tu panadería' },
  { a: '/app/auditoria', etiqueta: 'Auditoría', icono: History, soloDueno: true, grupo: 'Panadería', descripcion: 'Quién hizo qué y cuándo' },
  { a: '/app/ajustes', etiqueta: 'Ajustes', icono: Settings, soloDueno: true, grupo: 'Panadería', descripcion: 'Margen mínimo y campañas' },
];

const GRUPOS = ['Día a día', 'Crecimiento', 'Números', 'Panadería'];

const ITEMS_MOVIL = ['/app', '/app/caja', '/app/pedidos', '/app/clientes'];

function esActivo(item: ItemNav, pathname: string): boolean {
  if (item.fin) return pathname === item.a;
  return pathname === item.a || pathname.startsWith(`${item.a}/`);
}

function Marca({ chica }: { chica?: boolean }) {
  return (
    <Link to="/app" className={chica ? 'flex gap-8' : 'sidebar-marca'} style={chica ? { color: 'var(--tinta)', textDecoration: 'none' } : undefined}>
      <LogoSimbolo size={chica ? 44 : 54} className="marca-logo" />
      <span className="marca-texto">
        <span className="marca-nombre" style={chica ? { color: 'var(--tinta)', fontSize: '1.02rem' } : undefined}>
          YMRO-FLOUR
        </span>
        {!chica && <span className="marca-sub">Tu panadería al día</span>}
      </span>
    </Link>
  );
}

export function LayoutApp() {
  const { usuario, cerrarSesion } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [masAbierto, setMasAbierto] = useState(false);

  useEffect(() => {
    setMasAbierto(false);
  }, [pathname]);

  if (!usuario) return null;
  const esDueno = usuario.rol === 'dueno';
  const items = NAVEGACION.filter((i) => esDueno || !i.soloDueno);
  const nombreCuenta = usuario.cuenta?.nombre ?? 'Mi panadería';
  const rolTexto = esDueno ? 'Dueño/a' : 'Ayudante';

  const salir = async () => {
    await cerrarSesion();
    navigate('/login', { replace: true });
  };

  const enMovilPrincipal = ITEMS_MOVIL.some((base) => (base === '/app' ? pathname === '/app' : pathname === base || pathname.startsWith(`${base}/`)));
  const itemsMas = items.filter((i) => !ITEMS_MOVIL.includes(i.a));

  return (
    <div className="app-envoltura">
      <aside className="sidebar" aria-label="Menú principal">
        <Marca />
        <div className="sidebar-panaderia">
          <span className="avatar">{iniciales(nombreCuenta)}</span>
          <div style={{ minWidth: 0 }}>
            <div className="sidebar-panaderia-nombre truncar">{nombreCuenta}</div>
            <div className="sidebar-panaderia-rol">{rolTexto}</div>
          </div>
        </div>
        <nav className="sidebar-nav">
          {GRUPOS.map((grupo) => {
            const delGrupo = items.filter((i) => i.grupo === grupo);
            if (delGrupo.length === 0) return null;
            return (
              <div key={grupo}>
                <div className="sidebar-grupo">{grupo}</div>
                {delGrupo.map((item) => {
                  const Icono = item.icono;
                  return (
                    <NavLink
                      key={item.a}
                      to={item.a}
                      end={item.fin}
                      className={({ isActive }) => cx('sidebar-enlace', isActive && 'activo')}
                    >
                      <Icono size={18} aria-hidden />
                      <span>{item.etiqueta}</span>
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-accesibilidad">
          <ControlesAccesibilidad compacto />
        </div>
        <div className="sidebar-pie">
          <span className="avatar">{iniciales(usuario.nombre)}</span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="sidebar-pie-nombre truncar">{usuario.nombre}</div>
            <div className="sidebar-pie-email truncar">{usuario.email}</div>
          </div>
          <button type="button" className="btn-salir" onClick={salir} title="Cerrar sesión" aria-label="Cerrar sesión">
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      <div className="contenido-app">
        <header className="barra-movil">
          <Marca chica />
          <span className="barra-movil-panaderia">
            <span className="truncar">{nombreCuenta}</span>
          </span>
        </header>

        <Suspense fallback={<PantallaCargando />}>
          <Outlet />
        </Suspense>

        <div className="barra-inferior">
          <nav aria-label="Navegación principal">
            <NavLink to="/app" end className={({ isActive }) => cx('barra-item', isActive && 'activo')}>
              <LayoutDashboard size={21} aria-hidden />
              <span className="barra-etiqueta">Inicio</span>
            </NavLink>
            <NavLink to="/app/caja" className={({ isActive }) => cx('barra-item', isActive && 'activo')}>
              <Wallet size={21} aria-hidden />
              <span className="barra-etiqueta">Caja</span>
            </NavLink>
            <NavLink to="/app/pedidos" className={({ isActive }) => cx('barra-item', isActive && 'activo')}>
              <ShoppingBag size={21} aria-hidden />
              <span className="barra-etiqueta">Pedidos</span>
            </NavLink>
            <NavLink to="/app/clientes" className={({ isActive }) => cx('barra-item', isActive && 'activo')}>
              <Users size={21} aria-hidden />
              <span className="barra-etiqueta">Clientes</span>
            </NavLink>
            <button type="button" className={cx('barra-item', !enMovilPrincipal && 'activo')} onClick={() => setMasAbierto(true)}>
              <MoreHorizontal size={21} aria-hidden />
              <span className="barra-etiqueta">Más</span>
            </button>
          </nav>
        </div>
      </div>

      <Hoja
        abierto={masAbierto}
        onCerrar={() => setMasAbierto(false)}
        titulo="Más módulos"
        subtitulo={esDueno ? 'Todo lo de tu panadería, en un solo lugar.' : 'Estos son los módulos que puedes usar.'}
      >
        {GRUPOS.map((grupo) => {
          const delGrupo = itemsMas.filter((i) => i.grupo === grupo);
          if (delGrupo.length === 0) return null;
          return (
            <div key={grupo} className="columna gap-6">
              <div className="etiqueta-seccion">{grupo}</div>
              {delGrupo.map((item) => {
                const Icono = item.icono;
                const activo = esActivo(item, pathname);
                return (
                  <Link
                    key={item.a}
                    to={item.a}
                    className={cx('ficha-producto', activo && 'activa')}
                    aria-current={activo ? 'page' : undefined}
                    onClick={() => setMasAbierto(false)}
                  >
                    <span className="icono-circulo">
                      <Icono size={19} aria-hidden />
                    </span>
                    <span className="crecer">
                      <span className="ficha-producto-nombre" style={{ display: 'block' }}>
                        {item.etiqueta}
                      </span>
                      <span className="mas-pequeno texto-2">{item.descripcion}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          );
        })}
        <div className="hoja-accesibilidad">
          <span className="etiqueta-seccion">Accesibilidad</span>
          <ControlesAccesibilidad compacto />
        </div>
        <button type="button" className="btn btn-secundario btn-bloque" onClick={salir}>
          <LogOut size={17} aria-hidden /> Cerrar sesión
        </button>
      </Hoja>
    </div>
  );
}
