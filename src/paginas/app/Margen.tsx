import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Pencil,
  PieChart,
  TrendingUp,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useTitulo } from '../../lib/hooks';
import {
  etiquetaCategoriaProducto,
  etiquetaEstadoMargen,
  pesos,
  porcentaje,
} from '../../lib/formato';
import type { EstadoMargen } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  Boton,
  Cargando,
  ErrorCaja,
  Kpi,
  Segmentado,
  cx,
} from '../../componentes/ui';
import { BarraDato } from '../../componentes/datos';

interface ProductoMargen {
  id: string;
  nombre: string;
  categoria: string;
  precio_venta: number;
  rendimiento: number;
  costo_gas_estimado: number;
  activo: boolean;
  costo_receta: number;
  num_insumos: number;
  costo_unitario: number;
  margen_pesos: number;
  margen_porcentaje: number;
  estado_margen: EstadoMargen;
}

interface ResumenMargen {
  total: number;
  activos: number;
  ok: number;
  bajo: number;
  perdida: number;
  sin_receta: number;
  margen_promedio_porcentaje: number;
}

interface RespuestaMargen {
  productos: ProductoMargen[];
  margen_minimo_porcentaje: number;
  resumen: ResumenMargen;
}

type Filtro = 'revisar' | 'todos' | 'ok' | 'inactivos';

function tonoMargen(estado: string): 'ok' | 'aviso' | 'alerta' | 'neutro' {
  switch (estado) {
    case 'ok':
      return 'ok';
    case 'bajo':
      return 'aviso';
    case 'perdida':
      return 'alerta';
    default:
      return 'neutro';
  }
}

export function PaginaMargen() {
  useTitulo('Reporte de margen');
  const [filtro, setFiltro] = useState<Filtro>('revisar');

  const consulta = useQuery({
    queryKey: ['margen'],
    queryFn: () => api.get<RespuestaMargen>('/app/margen'),
  });

  const productos = consulta.data?.productos ?? [];
  const minimo = consulta.data?.margen_minimo_porcentaje ?? 30;
  const resumen = consulta.data?.resumen;

  const porRevisar = useMemo(
    () => productos.filter((p) => p.activo && p.estado_margen !== 'ok'),
    [productos],
  );
  const saludables = useMemo(
    () => productos.filter((p) => p.activo && p.estado_margen === 'ok'),
    [productos],
  );
  const inactivos = useMemo(() => productos.filter((p) => !p.activo), [productos]);

  const visibles = useMemo(() => {
    switch (filtro) {
      case 'revisar':
        return porRevisar;
      case 'ok':
        return saludables;
      case 'inactivos':
        return inactivos;
      default:
        return productos;
    }
  }, [filtro, productos, porRevisar, saludables, inactivos]);

  // Productos que más dejan por unidad (solo activos con margen positivo).
  const mejores = useMemo(
    () =>
      productos
        .filter((p) => p.activo && p.margen_pesos > 0)
        .sort((a, b) => b.margen_pesos - a.margen_pesos)
        .slice(0, 5),
    [productos],
  );
  const maximoMargen = Math.max(1, ...mejores.map((p) => p.margen_pesos));

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Números</span>
          <h1>Reporte de margen</h1>
          <p className="cabecera-pagina-sub">
            Mira de un vistazo qué productos te dejan más plata y cuáles necesitan revisión. Primero aparecen los que
            están en pérdida, con margen bajo o sin receta.
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          <Link to="/app/costos" className="btn btn-secundario">
            <PieChart size={18} aria-hidden /> Costos y precios
          </Link>
        </div>
      </header>

      {consulta.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Calculando márgenes…" />
        </div>
      ) : consulta.error || !consulta.data || !resumen ? (
        <ErrorCaja error={consulta.error} onReintentar={() => consulta.refetch()} />
      ) : productos.length === 0 ? (
        <div className="tarjeta">
          <div className="vacio">
            <div className="vacio-icono">
              <TrendingUp size={26} aria-hidden />
            </div>
            <h3>Aún no tienes productos para analizar</h3>
            <p>
              Crea tus productos con su receta y precio de venta. Aquí verás el costo, lo que ganas por unidad y si tu
              margen está por encima del mínimo que definiste.
            </p>
            <Link to="/app/costos/producto/nuevo" className="btn btn-primario">
              Crear producto <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
        </div>
      ) : (
        <>
          <section className="grid grid-kpi">
            <Kpi
              etiqueta="Margen promedio"
              valor={porcentaje(resumen.margen_promedio_porcentaje)}
              tono={resumen.margen_promedio_porcentaje >= minimo ? 'verde' : 'marca'}
              pie={`Mínimo configurado: ${porcentaje(minimo)}`}
              icono={TrendingUp}
            />
            <Kpi
              etiqueta="Margen saludable"
              valor={resumen.ok}
              tono="verde"
              pie={`De ${resumen.activos} producto(s) activo(s)`}
              icono={CheckCircle2}
            />
            <Kpi
              etiqueta="Por revisar"
              valor={resumen.bajo + resumen.perdida + resumen.sin_receta}
              tono={resumen.bajo + resumen.perdida + resumen.sin_receta > 0 ? 'rojo' : 'verde'}
              pie={`${resumen.bajo} con margen bajo · ${resumen.perdida} en pérdida · ${resumen.sin_receta} sin receta`}
              icono={AlertTriangle}
            />
          </section>

          {resumen.perdida > 0 && (
            <Alerta tipo="error">
              <strong>
                {resumen.perdida} producto(s) se venden por debajo del costo.
              </strong>{' '}
              Cada venta de esos productos te hace perder plata. Sube el precio o ajusta la receta.
            </Alerta>
          )}

          {resumen.sin_receta > 0 && (
            <Alerta tipo="aviso">
              <strong>{resumen.sin_receta} producto(s) no tienen receta.</strong> Su costo solo incluye el gas, así que su
              margen no es confiable. Agrega los insumos para conocer el costo real.
            </Alerta>
          )}

          <section className="grid grid-13">
            <div className="tarjeta">
              <div className="tarjeta-cabecera" style={{ alignItems: 'flex-start' }}>
                <div>
                  <h3>
                    <TrendingUp size={19} aria-hidden /> Márgenes por producto
                  </h3>
                  <p className="mas-pequeno texto-2" style={{ marginTop: 4 }}>
                    Margen = (precio de venta − costo por unidad) ÷ precio de venta. Tu mínimo es{' '}
                    <strong>{porcentaje(minimo)}</strong>.
                  </p>
                </div>
              </div>

              <div className="mb-0" style={{ marginBottom: 12 }}>
                <Segmentado<Filtro>
                  ariaLabel="Filtrar productos por estado de margen"
                  valor={filtro}
                  onCambiar={setFiltro}
                  opciones={[
                    { valor: 'revisar', etiqueta: 'Por revisar', conteo: porRevisar.length },
                    { valor: 'ok', etiqueta: 'Saludables', conteo: saludables.length },
                    { valor: 'todos', etiqueta: 'Todos', conteo: productos.length },
                    ...(inactivos.length > 0
                      ? [{ valor: 'inactivos' as Filtro, etiqueta: 'Inactivos', conteo: inactivos.length }]
                      : []),
                  ]}
                />
              </div>

              {visibles.length === 0 ? (
                <Alerta tipo={filtro === 'revisar' ? 'exito' : 'info'}>
                  {filtro === 'revisar'
                    ? `¡Todo en orden! Ningún producto activo está por debajo de tu margen mínimo de ${porcentaje(minimo)}.`
                    : filtro === 'ok'
                      ? 'Todavía no tienes productos con margen saludable.'
                      : 'No hay productos en esta lista.'}
                </Alerta>
              ) : (
                <div className="tabla-envoltura">
                  <table className="tabla">
                    <thead>
                      <tr>
                        <th>Producto</th>
                        <th className="num">Precio</th>
                        <th className="num">Costo</th>
                        <th className="num">Ganas</th>
                        <th>Margen</th>
                        <th>Estado</th>
                        <th aria-label="Acciones" />
                      </tr>
                    </thead>
                    <tbody>
                      {visibles.map((p) => (
                        <tr key={p.id} style={!p.activo ? { opacity: 0.68 } : undefined}>
                          <td>
                            <strong>{p.nombre}</strong>
                            <div className="mas-pequeno texto-3">
                              {etiquetaCategoriaProducto(p.categoria)}
                              {p.rendimiento > 1 ? ` · rinde ${p.rendimiento}` : ''}
                              {!p.activo ? ' · inactivo' : ''}
                            </div>
                          </td>
                          <td className="num">{pesos(p.precio_venta)}</td>
                          <td className="num">{pesos(p.costo_unitario)}</td>
                          <td className={cx('num', 'negrita', p.margen_pesos < 0 && 'texto-rojo')}>
                            {pesos(p.margen_pesos)}
                          </td>
                          <td style={{ minWidth: 130 }}>
                            <div className="flex gap-8" style={{ alignItems: 'center' }}>
                              <div className="crecer" style={{ minWidth: 56 }}>
                                <div className="progreso" style={{ height: 7 }}>
                                  <span
                                    style={{
                                      width: `${Math.max(0, Math.min(100, p.margen_porcentaje))}%`,
                                      background:
                                        p.margen_porcentaje < 0
                                          ? 'var(--rojo)'
                                          : p.estado_margen === 'ok'
                                            ? 'var(--verde)'
                                            : 'var(--marca)',
                                    }}
                                  />
                                </div>
                              </div>
                              <strong
                                className={cx(
                                  'cifra',
                                  p.margen_porcentaje < 0
                                    ? 'texto-rojo'
                                    : p.estado_margen === 'ok'
                                      ? 'texto-verde'
                                      : 'texto-marca',
                                )}
                                style={{ fontSize: '0.84rem', minWidth: 52, textAlign: 'right' }}
                              >
                                {porcentaje(p.margen_porcentaje)}
                              </strong>
                            </div>
                          </td>
                          <td>
                            <Badge tipo={tonoMargen(p.estado_margen)}>{etiquetaEstadoMargen(p.estado_margen)}</Badge>
                          </td>
                          <td>
                            <Link
                              to={`/app/costos/producto/${p.id}`}
                              className="btn btn-fantasma btn-sm"
                              aria-label={`Editar ${p.nombre}`}
                            >
                              <Pencil size={14} aria-hidden /> Editar
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="columna gap-16">
              <div className="tarjeta">
                <div className="tarjeta-cabecera">
                  <h3>
                    <PieChart size={19} aria-hidden /> Los que más dejan por unidad
                  </h3>
                </div>
                {mejores.length === 0 ? (
                  <p className="texto-2" style={{ fontSize: '0.9rem' }}>
                    Cuando tengas productos con margen positivo verás aquí los que más plata te dejan por unidad vendida.
                  </p>
                ) : (
                  <div className="columna gap-12">
                    {mejores.map((p) => (
                      <BarraDato
                        key={p.id}
                        etiqueta={p.nombre}
                        valor={p.margen_pesos}
                        total={maximoMargen}
                        formato={(n) => pesos(n)}
                      />
                    ))}
                  </div>
                )}
                <div className="tarjeta-pie">
                  Ganas por unidad después de restar insumos y gas. No descuenta arriendo ni sueldos.
                </div>
              </div>

              <div className="tarjeta">
                <div className="tarjeta-cabecera">
                  <h3>
                    <AlertTriangle size={19} aria-hidden /> ¿Qué significa cada estado?
                  </h3>
                </div>
                <ul className="lista-chequeo">
                  <li>
                    <Badge tipo="ok">Margen saludable</Badge> Ganas y tu margen está en {porcentaje(minimo)} o más.
                  </li>
                  <li>
                    <Badge tipo="aviso">Margen bajo</Badge> Ganas, pero menos del mínimo que definiste. Revisa si te
                    conviene subir el precio.
                  </li>
                  <li>
                    <Badge tipo="alerta">Se vende con pérdida</Badge> El precio no alcanza a cubrir insumos y gas.
                  </li>
                  <li>
                    <Badge tipo="neutro">Sin receta</Badge> No tiene insumos registrados; el costo solo incluye el gas.
                  </li>
                </ul>
                <div className="tarjeta-pie">
                  Puedes cambiar el margen mínimo en{' '}
                  <Link to="/app/ajustes" className="enlace-boton">
                    Ajustes
                  </Link>
                  .
                </div>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
