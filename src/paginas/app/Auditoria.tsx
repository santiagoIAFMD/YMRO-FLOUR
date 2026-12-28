import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownToLine,
  Cake,
  Calculator,
  CircleDollarSign,
  Filter,
  History,
  Megaphone,
  Receipt,
  RotateCcw,
  Search,
  Settings,
  ShoppingBag,
  Store,
  Target,
  UserCog,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { api, qs } from '../../lib/api';
import { fechaHoraBogota, hoyBogota } from '../../lib/fechas';
import { useTitulo } from '../../lib/hooks';
import type { RegistroAuditoria } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  Boton,
  Cargando,
  ErrorCaja,
  Truco,
  cx,
} from '../../componentes/ui';
import { fechaCortaConHoy } from './comunes';

const POR_PAGINA = 50;
const MAXIMO = 300;

const CATEGORIAS: Record<string, { etiqueta: string; icono: LucideIcon; color: 'verde' | 'rojo' | 'azul' | 'dorado' | 'neutro' }> = {
  ventas: { etiqueta: 'Ventas', icono: Wallet, color: 'verde' },
  gastos: { etiqueta: 'Gastos', icono: Receipt, color: 'rojo' },
  fiados: { etiqueta: 'Fiados', icono: CircleDollarSign, color: 'dorado' },
  clientes: { etiqueta: 'Clientes', icono: Users, color: 'azul' },
  campanas: { etiqueta: 'Campañas', icono: Megaphone, color: 'dorado' },
  pedidos: { etiqueta: 'Pedidos', icono: ShoppingBag, color: 'azul' },
  b2b: { etiqueta: 'Clientes fijos', icono: Store, color: 'azul' },
  encargos: { etiqueta: 'Encargos', icono: Cake, color: 'dorado' },
  meta: { etiqueta: 'Meta semanal', icono: Target, color: 'neutro' },
  precios: { etiqueta: 'Costos y precios', icono: Calculator, color: 'neutro' },
  config: { etiqueta: 'Ajustes', icono: Settings, color: 'neutro' },
  equipo: { etiqueta: 'Equipo', icono: UserCog, color: 'neutro' },
  cuenta: { etiqueta: 'Cuenta', icono: Store, color: 'neutro' },
  cobro: { etiqueta: 'Cobro', icono: Receipt, color: 'neutro' },
};

function infoCategoria(categoria: string) {
  return CATEGORIAS[categoria] ?? { etiqueta: categoria, icono: History, color: 'neutro' as const };
}

function etiquetaRol(rol: string): string {
  if (rol === 'dueno') return 'Dueño/a';
  if (rol === 'ayudante') return 'Ayudante';
  if (rol === 'superadmin') return 'Superadmin';
  return rol;
}

interface Filtros {
  categoria: string;
  desde: string;
  hasta: string;
}

export function PaginaAuditoria() {
  useTitulo('Turnos y auditoría');
  const [borrador, setBorrador] = useState<Filtros>({ categoria: '', desde: '', hasta: '' });
  const [filtros, setFiltros] = useState<Filtros>({ categoria: '', desde: '', hasta: '' });
  const [limite, setLimite] = useState(POR_PAGINA);
  const [errorFiltro, setErrorFiltro] = useState<string | null>(null);

  const consulta = useQuery({
    queryKey: ['auditoria', filtros, limite],
    queryFn: () =>
      api.get<{
        registros: RegistroAuditoria[];
        total: number;
        limite: number;
        offset: number;
        categorias: string[];
      }>(
        `/app/auditoria${qs({
          categoria: filtros.categoria,
          desde: filtros.desde,
          hasta: filtros.hasta,
          limite,
          offset: 0,
        })}`,
      ),
  });

  const d = consulta.data;
  const registros = d?.registros ?? [];

  const aplicar = () => {
    setErrorFiltro(null);
    if (borrador.desde && borrador.hasta && borrador.desde > borrador.hasta) {
      setErrorFiltro('La fecha inicial no puede ser posterior a la fecha final.');
      return;
    }
    if (borrador.desde && borrador.desde > hoyBogota()) {
      setErrorFiltro('La fecha inicial no puede estar en el futuro.');
      return;
    }
    setFiltros(borrador);
    setLimite(POR_PAGINA);
  };

  const limpiar = () => {
    setErrorFiltro(null);
    setBorrador({ categoria: '', desde: '', hasta: '' });
    setFiltros({ categoria: '', desde: '', hasta: '' });
    setLimite(POR_PAGINA);
  };

  const hayFiltros = Boolean(filtros.categoria || filtros.desde || filtros.hasta);

  // Agrupa por día para que sea fácil revisar turnos.
  const grupos = useMemo(() => {
    const mapa = new Map<string, RegistroAuditoria[]>();
    for (const r of registros) {
      const dia = r.creado_en ? r.creado_en.slice(0, 10) : 'sin-fecha';
      if (!mapa.has(dia)) mapa.set(dia, []);
      mapa.get(dia)!.push(r);
    }
    return Array.from(mapa.entries());
  }, [registros]);

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Panadería</span>
          <h1>Turnos y auditoría</h1>
          <p className="cabecera-pagina-sub">
            Aquí queda registrado quién hizo qué y cuándo en tu panadería: ventas, gastos, pedidos, cambios de precio,
            ajustes, equipo y más. Sirve para revisar turnos y resolver dudas entre socios o colaboradores.
          </p>
        </div>
      </header>

      <section className="tarjeta">
        <div className="tarjeta-cabecera">
          <h3>
            <Filter size={19} aria-hidden /> Filtrar la bitácora
          </h3>
          {hayFiltros && (
            <Boton variante="fantasma" tamano="sm" icono={X} onClick={limpiar}>
              Quitar filtros
            </Boton>
          )}
        </div>
        <form
          className="flex gap-12 envolver"
          style={{ alignItems: 'flex-end' }}
          onSubmit={(e) => {
            e.preventDefault();
            aplicar();
          }}
        >
          <div className="campo" style={{ flex: '1 1 200px', minWidth: 170 }}>
            <label className="campo-etiqueta" htmlFor="aud-categoria">
              Tipo de movimiento
            </label>
            <select
              id="aud-categoria"
              className="control"
              value={borrador.categoria}
              onChange={(e) => setBorrador((b) => ({ ...b, categoria: e.target.value }))}
            >
              <option value="">Todo</option>
              {(d?.categorias ?? Object.keys(CATEGORIAS)).map((c) => (
                <option key={c} value={c}>
                  {infoCategoria(c).etiqueta}
                </option>
              ))}
            </select>
          </div>
          <div className="campo" style={{ flex: '1 1 150px', minWidth: 140 }}>
            <label className="campo-etiqueta" htmlFor="aud-desde">
              Desde
            </label>
            <input
              id="aud-desde"
              className="control"
              type="date"
              max={hoyBogota()}
              value={borrador.desde}
              onChange={(e) => setBorrador((b) => ({ ...b, desde: e.target.value }))}
            />
          </div>
          <div className="campo" style={{ flex: '1 1 150px', minWidth: 140 }}>
            <label className="campo-etiqueta" htmlFor="aud-hasta">
              Hasta
            </label>
            <input
              id="aud-hasta"
              className="control"
              type="date"
              max={hoyBogota()}
              value={borrador.hasta}
              onChange={(e) => setBorrador((b) => ({ ...b, hasta: e.target.value }))}
            />
          </div>
          <div className="flex gap-8" style={{ paddingBottom: 2 }}>
            <Boton variante="primario" type="submit" icono={Search}>
              Buscar
            </Boton>
            <Boton variante="secundario" icono={RotateCcw} onClick={limpiar}>
              Limpiar
            </Boton>
          </div>
        </form>
        {errorFiltro && (
          <Alerta tipo="error" className="mt-12">
            {errorFiltro}
          </Alerta>
        )}
        <div className="tarjeta-pie">
          Se muestran los movimientos más recientes primero. Si buscas algo más antiguo, filtra por fecha o por tipo de
          movimiento.
        </div>
      </section>

      {consulta.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Cargando la bitácora…" />
        </div>
      ) : consulta.error || !d ? (
        <ErrorCaja error={consulta.error} onReintentar={() => consulta.refetch()} />
      ) : d.total === 0 ? (
        <div className="tarjeta">
          <div className="vacio">
            <div className="vacio-icono">
              <History size={26} aria-hidden />
            </div>
            <h3>{hayFiltros ? 'No hay movimientos con esos filtros' : 'Todavía no hay movimientos registrados'}</h3>
            <p>
              {hayFiltros
                ? 'Prueba con otro tipo de movimiento o amplía el rango de fechas.'
                : 'A medida que tú y tu equipo registren ventas, gastos, pedidos, cambios de precio o ajustes, cada cosa quedará anotada aquí con la persona y la hora.'}
            </p>
            {hayFiltros && (
              <Boton variante="secundario" icono={X} onClick={limpiar}>
                Quitar filtros
              </Boton>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flex entre envolver">
            <span className="mas-pequeno texto-2">
              Mostrando <strong>{registros.length}</strong> de <strong>{d.total}</strong> movimiento(s)
              {hayFiltros ? ' con los filtros aplicados' : ''}.
            </span>
            {limite >= MAXIMO && d.total > registros.length && (
              <span className="mas-pequeno texto-marca">
                <ArrowDownToLine size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> Llegaste
                al máximo de {MAXIMO} por búsqueda; filtra por fecha para ver el resto.
              </span>
            )}
          </div>

          {grupos.map(([dia, lista]) => (
            <section key={dia} className="tarjeta">
              <div className="tarjeta-cabecera">
                <h3>
                  <History size={19} aria-hidden />{' '}
                  {dia === 'sin-fecha' ? 'Sin fecha' : fechaCortaConHoy(dia)}
                </h3>
                <Badge tipo="neutro">{lista.length} movimiento(s)</Badge>
              </div>
              <div className="lista">
                {lista.map((r) => {
                  const info = infoCategoria(r.categoria);
                  const Icono = info.icono;
                  const datosVacios =
                    r.datos === null ||
                    r.datos === undefined ||
                    (typeof r.datos === 'object' && Object.keys(r.datos as object).length === 0);
                  return (
                    <div key={r.id} className="lista-item" style={{ alignItems: 'flex-start', gap: 12 }}>
                      <span className={cx('icono-circulo', info.color)} style={{ flex: 'none' }}>
                        <Icono size={17} aria-hidden />
                      </span>
                      <div className="crecer" style={{ minWidth: 0 }}>
                        <div className="flex gap-8 envolver" style={{ alignItems: 'center' }}>
                          <Badge tipo="neutro">{info.etiqueta}</Badge>
                          <span className="mas-pequeno texto-3">
                            {r.creado_en ? fechaHoraBogota(r.creado_en) : '—'}
                          </span>
                        </div>
                        <p className="romper" style={{ margin: '5px 0 4px', fontSize: '0.92rem', lineHeight: 1.45 }}>
                          {r.descripcion}
                        </p>
                        <div className="mas-pequeno texto-3">
                          {r.usuario_nombre} · {etiquetaRol(r.usuario_rol)}
                        </div>
                        {!datosVacios && (
                          <details style={{ marginTop: 6 }}>
                            <summary className="mas-pequeno texto-marca" style={{ cursor: 'pointer', fontWeight: 600 }}>
                              Ver datos registrados
                            </summary>
                            <pre
                              className="mono"
                              style={{
                                marginTop: 6,
                                background: 'var(--superficie-2)',
                                border: '1px solid var(--borde)',
                                borderRadius: 10,
                                padding: '9px 11px',
                                fontSize: '0.76rem',
                                overflowX: 'auto',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                              }}
                            >
                              {JSON.stringify(r.datos, null, 2)}
                            </pre>
                          </details>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          {registros.length < d.total && limite < MAXIMO && (
            <div className="flex" style={{ justifyContent: 'center' }}>
              <Boton
                variante="secundario"
                icono={History}
                cargando={consulta.isFetching}
                onClick={() => setLimite((l) => Math.min(MAXIMO, l + POR_PAGINA))}
              >
                Ver {Math.min(POR_PAGINA, d.total - registros.length, MAXIMO - registros.length)} movimiento(s) más
              </Boton>
            </div>
          )}

          <Truco>
            <strong>¿Quién puede ver esta bitácora?</strong> Solo el dueño de la panadería. Cada registro guarda el
            usuario, su rol, la hora y los datos del movimiento. No se puede editar ni borrar desde la aplicación.
          </Truco>
        </>
      )}
    </div>
  );
}
