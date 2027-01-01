import { useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { api, ApiError, mensajeError } from '../lib/api';
import { fechaCorta, fechaLarga } from '../lib/fechas';
import { copiarTexto, useTitulo } from '../lib/hooks';
import {
  CATEGORIAS_PRODUCTO,
  enlaceWhatsapp,
  pesos,
  mostrarWhatsapp,
} from '../lib/formato';
import type {
  CatalogoPublicoRespuesta,
  PedidoPublicoCreado,
  ProductoPublico,
} from '../lib/tipos';
import { Alerta, Badge, Boton, Campo, Cargando, cx } from '../componentes/ui';
import { LogoSimbolo } from '../componentes/Logo';

const FOTO_RESPALDO = '/fotos/vitrina.jpg';

function normalizarCategoria(categoria: string): string {
  return CATEGORIAS_PRODUCTO.find((c) => c.valor === categoria)?.etiqueta ?? 'Otros';
}

export function PaginaPedidosPublica() {
  const { cuentaId = '' } = useParams();
  const consulta = useQuery({
    queryKey: ['publica-pedidos', cuentaId],
    queryFn: () =>
      api.get<CatalogoPublicoRespuesta>(`/public/cuentas/${encodeURIComponent(cuentaId)}/pedidos`),
    enabled: Boolean(cuentaId),
    retry: false,
  });

  useTitulo(consulta.data ? `${consulta.data.cuenta.nombre} · Pedidos` : 'Pedidos');

  if (consulta.isLoading) {
    return (
      <div className="publico-envoltura">
        <div className="pantalla-carga">
          <Cargando texto="Cargando el catálogo…" />
        </div>
      </div>
    );
  }

  if (consulta.error || !consulta.data) {
    const noExiste = consulta.error instanceof ApiError && consulta.error.status === 404;
    return (
      <div className="publico-envoltura">
        <header className="publico-heroe">
          <div className="publico-heroe-interior">
            <div className="publico-marca">
              <LogoSimbolo size={28} /> YMRO-FLOUR
            </div>
          </div>
        </header>
        <div className="publico-contenido">
          <div className="tarjeta">
            <div className="vacio">
              <div className="vacio-icono">
                <Store size={26} aria-hidden />
              </div>
              <h2>{noExiste ? 'Esta panadería no está disponible por ahora' : 'No pudimos cargar el catálogo'}</h2>
              <p>
                {noExiste
                  ? 'Puede que el enlace haya cambiado o que estén descansando. Pregunta directamente en el mostrador.'
                  : 'Revisa tu conexión e inténtalo de nuevo.'}
              </p>
              {!noExiste && (
                <Boton variante="secundario" onClick={() => consulta.refetch()}>
                  Reintentar
                </Boton>
              )}
            </div>
          </div>
          <p className="publico-pie">
            ¿Tienes una panadería? <Link to="/login">Ingresa aquí</Link>
          </p>
        </div>
      </div>
    );
  }

  const { data } = consulta;

  return (
    <div className="publico-envoltura">
      <header className="publico-heroe publico-heroe-pedidos">
        <div className="publico-heroe-interior">
          <div className="publico-marca">
            <LogoSimbolo size={28} /> YMRO-FLOUR · Panadería de barrio
          </div>
          <h1>{data.cuenta.nombre}</h1>
          <p>
            {data.pedidos_remotos_activo
              ? 'Elige tus productos, dinos cuándo los recoges y envía tu pedido. Pagas al recoger.'
              : 'Pedidos para recoger.'}
          </p>
        </div>
      </header>

      <main className="publico-contenido publico-contenido-pedidos">
        {!data.pedidos_remotos_activo || !data.whatsapp_pedidos ? (
          <div className="tarjeta">
            <div className="vacio">
              <div className="vacio-icono">
                <Store size={26} aria-hidden />
              </div>
              <h2>Por ahora no estamos recibiendo pedidos por este enlace</h2>
              <p>
                Escríbele a la panadería por WhatsApp o pásate por el mostrador. Mientras tanto, puedes registrarte
                para recibir promociones.
              </p>
              <Link to={`/r/${cuentaId}`} className="btn btn-primario">
                Quiero recibir promociones
              </Link>
            </div>
          </div>
        ) : (
          <ContenidoPedidos catalogo={data} cuentaId={cuentaId} onRefrescar={() => consulta.refetch()} />
        )}

        <p className="publico-pie">Hecho con cariño para panaderías de barrio · YMRO-FLOUR</p>
      </main>
    </div>
  );
}

interface LineaCarrito {
  producto: ProductoPublico;
  cantidad: number;
}

function mensajePedido(pedido: PedidoPublicoCreado, nombrePanaderia: string): string {
  const lineas = pedido.items.map((i) => `• ${i.cantidad} × ${i.nombre_producto}`).join('\n');
  const cuando = `${fechaLarga(pedido.fecha_recogida)}${
    pedido.hora_recogida ? ` a las ${pedido.hora_recogida}` : ''
  }`;
  const partes = [
    `¡Hola, ${nombrePanaderia}! Acabo de hacer un pedido por su enlace.`,
    '',
    `Pedido ${pedido.codigo}`,
    lineas,
    '',
    `Total: ${pesos(pedido.total)} (pago al recoger)`,
    `Recogida: ${cuando}`,
    `A nombre de: ${pedido.cliente_nombre}`,
  ];
  if (pedido.nota) partes.push(`Nota: ${pedido.nota}`);
  partes.push('', '¿Me confirman el pedido, por favor?');
  return partes.join('\n');
}

function ContenidoPedidos({
  catalogo,
  cuentaId,
  onRefrescar,
}: {
  catalogo: CatalogoPublicoRespuesta;
  cuentaId: string;
  onRefrescar: () => void;
}) {
  const [paso, setPaso] = useState<'catalogo' | 'datos' | 'listo'>('catalogo');
  const [categoriaActiva, setCategoriaActiva] = useState('todas');
  const [cantidades, setCantidades] = useState<Record<string, number>>({});
  const [nombre, setNombre] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [fecha, setFecha] = useState(catalogo.fecha_min);
  const [hora, setHora] = useState('');
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [creado, setCreado] = useState<PedidoPublicoCreado | null>(null);
  const [whatsappPedidos, setWhatsappPedidos] = useState(catalogo.whatsapp_pedidos ?? '');
  const [copiado, setCopiado] = useState(false);

  const productos = catalogo.productos;

  const categorias = useMemo(() => {
    const vistas: string[] = [];
    for (const p of productos) {
      if (!vistas.includes(p.categoria)) vistas.push(p.categoria);
    }
    if (vistas.length <= 1) return [];
    return vistas.map((c) => ({ valor: c, etiqueta: normalizarCategoria(c) }));
  }, [productos]);

  const visibles = useMemo(
    () => (categoriaActiva === 'todas' ? productos : productos.filter((p) => p.categoria === categoriaActiva)),
    [productos, categoriaActiva],
  );

  const lineas: LineaCarrito[] = useMemo(
    () =>
      Object.entries(cantidades)
        .map(([id, cantidad]) => {
          const producto = productos.find((p) => p.id === id);
          return producto && cantidad > 0 ? { producto, cantidad } : null;
        })
        .filter((l): l is LineaCarrito => l !== null),
    [cantidades, productos],
  );

  const unidades = lineas.reduce((s, l) => s + l.cantidad, 0);
  const total = lineas.reduce((s, l) => s + l.producto.precio_venta * l.cantidad, 0);

  const cambiar = (id: string, cantidad: number) => {
    setCantidades((prev) => {
      const copia = { ...prev };
      if (cantidad <= 0) delete copia[id];
      else copia[id] = Math.min(99, cantidad);
      return copia;
    });
  };

  const irADatos = () => {
    setError(null);
    setPaso('datos');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (lineas.length === 0) {
      setError('Agrega al menos un producto a tu pedido.');
      setPaso('catalogo');
      return;
    }
    if (nombre.trim().length < 2) {
      setError('Escribe tu nombre.');
      return;
    }
    if (!whatsapp.trim()) {
      setError('Escribe tu número de WhatsApp.');
      return;
    }
    if (!fecha) {
      setError('Elige la fecha en que vas a recoger tu pedido.');
      return;
    }
    if (fecha < catalogo.fecha_min || fecha > catalogo.fecha_max) {
      setError(
        `La fecha de recogida debe estar entre hoy y el ${fechaCorta(catalogo.fecha_max, true)}.`,
      );
      return;
    }
    setEnviando(true);
    try {
      const r = await api.post<{ pedido: PedidoPublicoCreado; whatsapp_pedidos: string }>(
        `/public/cuentas/${encodeURIComponent(cuentaId)}/pedidos`,
        {
          cliente_nombre: nombre.trim(),
          cliente_whatsapp: whatsapp.trim(),
          fecha_recogida: fecha,
          hora_recogida: hora || undefined,
          nota: nota.trim() || undefined,
          items: lineas.map((l) => ({ producto_id: l.producto.id, cantidad: l.cantidad })),
        },
      );
      setCreado(r.pedido);
      setWhatsappPedidos(r.whatsapp_pedidos);
      setPaso('listo');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(mensajeError(err));
      onRefrescar();
    } finally {
      setEnviando(false);
    }
  };

  const otroPedido = () => {
    setCreado(null);
    setCantidades({});
    setCategoriaActiva('todas');
    setNombre('');
    setWhatsapp('');
    setFecha(catalogo.fecha_min);
    setHora('');
    setNota('');
    setError(null);
    setCopiado(false);
    setPaso('catalogo');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /* ===================== Pedido enviado ===================== */
  if (paso === 'listo' && creado) {
    const mensaje = mensajePedido(creado, catalogo.cuenta.nombre);
    const enlace = whatsappPedidos ? enlaceWhatsapp(whatsappPedidos, mensaje) : null;
    return (
      <div className="tarjeta">
        <div className="publico-exito publico-exito-pedido">
          <div className="publico-exito-icono">
            <CheckCircle2 size={32} aria-hidden />
          </div>
          <h2>¡Pedido recibido!</h2>
          <p className="texto-2">Guarda este código para reclamarlo cuando vayas a la panadería.</p>
          <div className="publico-codigo">{creado.codigo}</div>
          <Badge tipo="marca">
            <Clock size={12} aria-hidden /> Por confirmar
          </Badge>

          <div className="publico-resumen">
            {creado.items.map((i) => (
              <div key={i.nombre_producto}>
                <span>
                  {i.cantidad} × {i.nombre_producto}
                </span>
                <span className="negrita">{pesos(i.subtotal)}</span>
              </div>
            ))}
            <div className="publico-resumen-total">
              <span>Total a pagar al recoger</span>
              <span>{pesos(creado.total)}</span>
            </div>
            <div className="publico-resumen-dato">
              <CalendarClock size={15} aria-hidden />
              <span>
                Recoges el {fechaLarga(creado.fecha_recogida)}
                {creado.hora_recogida ? ` a las ${creado.hora_recogida}` : ' (sin hora fija)'}
              </span>
            </div>
            <div className="publico-resumen-dato">
              <MessageCircle size={15} aria-hidden />
              <span>
                {creado.cliente_nombre} · {mostrarWhatsapp(whatsapp)}
              </span>
            </div>
            {creado.nota && <p className="publico-resumen-nota">Nota: {creado.nota}</p>}
          </div>

          <Alerta tipo="aviso">
            Tu pedido queda <strong>por confirmar</strong>. La panadería te escribirá por WhatsApp para confirmarlo. Si
            algún producto no está disponible, te propondrá un cambio o lo quitamos.
          </Alerta>

          {enlace && (
            <a className="btn btn-primario btn-lg btn-bloque publico-btn-wa" href={enlace} target="_blank" rel="noreferrer">
              <MessageCircle size={19} aria-hidden /> Enviar pedido por WhatsApp
            </a>
          )}
          <Boton
            variante="secundario"
            icono={Copy}
            onClick={async () => {
              const ok = await copiarTexto(mensaje);
              setCopiado(ok);
              if (!ok) setError('No pudimos copiar el resumen. Puedes enviarlo directo por WhatsApp.');
            }}
          >
            {copiado ? 'Resumen copiado' : 'Copiar resumen'}
          </Boton>
          {error && <Alerta tipo="error">{error}</Alerta>}
          <p className="mas-pequeno texto-2" style={{ maxWidth: '46ch' }}>
            Tu pedido ya quedó guardado aunque no envíes el WhatsApp. Enviar el resumen ayuda a que la panadería lo vea
            y te confirme más rápido. El pago es en efectivo al recoger.
          </p>
          <Boton variante="fantasma" onClick={otroPedido}>
            Hacer otro pedido
          </Boton>
        </div>
      </div>
    );
  }

  /* ===================== Paso 2: datos y confirmación ===================== */
  if (paso === 'datos') {
    return (
      <div className="columna gap-16">
        <button
          type="button"
          className="publico-volver"
          onClick={() => {
            setError(null);
            setPaso('catalogo');
          }}
        >
          <ArrowLeft size={16} aria-hidden /> Seguir agregando productos
        </button>

        <form className="columna gap-16" onSubmit={enviar} noValidate>
          <div className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>
                <ShoppingBag size={19} aria-hidden /> Tu pedido
              </h3>
              <Badge tipo="marca">
                {unidades} {unidades === 1 ? 'unidad' : 'unidades'}
              </Badge>
            </div>
            <div className="publico-lineas">
              {lineas.map((l) => (
                <div key={l.producto.id} className="publico-linea">
                  <div className="publico-linea-info">
                    <span className="publico-producto-nombre">{l.producto.nombre}</span>
                    <span className="mas-pequeno texto-2">
                      {pesos(l.producto.precio_venta)} c/u · {pesos(l.producto.precio_venta * l.cantidad)}
                    </span>
                  </div>
                  <div className="pasos-cantidad">
                    <button
                      type="button"
                      aria-label={`Quitar uno de ${l.producto.nombre}`}
                      onClick={() => cambiar(l.producto.id, l.cantidad - 1)}
                    >
                      <Minus size={15} aria-hidden />
                    </button>
                    <span className="cantidad">{l.cantidad}</span>
                    <button
                      type="button"
                      aria-label={`Agregar uno de ${l.producto.nombre}`}
                      onClick={() => cambiar(l.producto.id, l.cantidad + 1)}
                    >
                      <Plus size={15} aria-hidden />
                    </button>
                  </div>
                </div>
              ))}
              <div className="publico-resumen-total">
                <span>Total</span>
                <span>{pesos(total)}</span>
              </div>
            </div>
          </div>

          <div className="tarjeta columna gap-16">
            <div className="tarjeta-cabecera">
              <h3>Tus datos y la recogida</h3>
            </div>
            {error && <Alerta tipo="error">{error}</Alerta>}

            <div className="campo-fila">
              <Campo etiqueta="Tu nombre" requerido htmlFor="pp-nombre">
                <input
                  id="pp-nombre"
                  className="control"
                  autoComplete="name"
                  maxLength={80}
                  placeholder="Ej.: Ana María"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                />
              </Campo>
              <Campo etiqueta="Tu WhatsApp" requerido htmlFor="pp-whatsapp" ayuda="Para confirmarte el pedido.">
                <input
                  id="pp-whatsapp"
                  className="control"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="Ej.: 300 123 4567"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                />
              </Campo>
            </div>

            <div className="campo-fila">
              <Campo etiqueta="Fecha de recogida" requerido htmlFor="pp-fecha" ayuda="Puedes pedir para hoy o los próximos días.">
                <input
                  id="pp-fecha"
                  className="control"
                  type="date"
                  min={catalogo.fecha_min}
                  max={catalogo.fecha_max}
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                />
              </Campo>
              <Campo etiqueta="Hora estimada" htmlFor="pp-hora" ayuda="Opcional. Si no la pones, recoges cuando puedas ese día.">
                <input
                  id="pp-hora"
                  className="control"
                  type="time"
                  value={hora}
                  onChange={(e) => setHora(e.target.value)}
                />
              </Campo>
            </div>

            <Campo etiqueta="Nota para la panadería" htmlFor="pp-nota" ayuda="Opcional. Por ejemplo: bolsa aparte o si falta algo, ofrecer cambio.">
              <textarea
                id="pp-nota"
                className="control"
                rows={2}
                maxLength={240}
                placeholder="Ej.: si no hay gaseosa, avísame por WhatsApp"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                style={{ resize: 'vertical', minHeight: 64 }}
              />
            </Campo>

            <Alerta tipo="info">
              El pago es <strong>al recoger</strong> en la panadería, en efectivo. No se hace ningún cobro en línea. Tu
              pedido queda <strong>por confirmar</strong> hasta que la panadería lo revise.
            </Alerta>

            <Boton type="submit" variante="primario" tamano="lg" bloque cargando={enviando} icono={ShoppingBag}>
              Enviar pedido{total > 0 ? ` · ${pesos(total)}` : ''}
            </Boton>
          </div>
        </form>
      </div>
    );
  }

  /* ===================== Paso 1: catálogo ===================== */
  return (
    <div className="columna gap-16">
      <div className="flex entre envolver" style={{ alignItems: 'baseline', gap: 8 }}>
        <div>
          <h2 className="publico-titulo-seccion">Elige tus productos</h2>
          <p className="mas-pequeno texto-2">Toca “Agregar” para sumar productos a tu pedido.</p>
        </div>
        <span className="mas-pequeno texto-3">Pagas al recoger</span>
      </div>

      {categorias.length > 1 && (
        <div className="flex gap-8 envolver" role="group" aria-label="Filtrar por categoría">
          <button
            type="button"
            className={cx('chip-dia', categoriaActiva === 'todas' && 'activo')}
            style={{ padding: '0 14px' }}
            onClick={() => setCategoriaActiva('todas')}
          >
            Todo
          </button>
          {categorias.map((c) => (
            <button
              key={c.valor}
              type="button"
              className={cx('chip-dia', categoriaActiva === c.valor && 'activo')}
              style={{ padding: '0 14px' }}
              onClick={() => setCategoriaActiva(c.valor)}
            >
              {c.etiqueta}
            </button>
          ))}
        </div>
      )}

      {productos.length === 0 ? (
        <Alerta tipo="aviso">
          Esta panadería aún no tiene productos disponibles para pedir por el enlace. Escríbele por WhatsApp.
        </Alerta>
      ) : (
        <div className="publico-catalogo">
          {visibles.map((p) => {
            const cantidad = cantidades[p.id] ?? 0;
            return (
              <article key={p.id} className={cx('publico-tarjeta-producto', cantidad > 0 && 'elegido')}>
                <div className="publico-foto">
                  <img
                    src={p.foto}
                    alt={p.nombre}
                    loading="lazy"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (!img.dataset.respaldo) {
                        img.dataset.respaldo = '1';
                        img.src = FOTO_RESPALDO;
                      }
                    }}
                  />
                  {cantidad > 0 && (
                    <span className="publico-cantidad-marca" aria-label={`${cantidad} en tu pedido`}>
                      {cantidad}
                    </span>
                  )}
                </div>
                <div className="publico-tarjeta-cuerpo">
                  <div className="publico-tarjeta-nombre">{p.nombre}</div>
                  <div className="publico-producto-precio">{pesos(p.precio_venta)}</div>
                  {cantidad === 0 ? (
                    <button type="button" className="publico-agregar" onClick={() => cambiar(p.id, 1)}>
                      <Plus size={16} aria-hidden /> Agregar
                    </button>
                  ) : (
                    <div className="pasos-cantidad publico-pasos">
                      <button
                        type="button"
                        aria-label={`Quitar uno de ${p.nombre}`}
                        onClick={() => cambiar(p.id, cantidad - 1)}
                      >
                        <Minus size={15} aria-hidden />
                      </button>
                      <span className="cantidad">{cantidad}</span>
                      <button
                        type="button"
                        aria-label={`Agregar uno de ${p.nombre}`}
                        onClick={() => cambiar(p.id, cantidad + 1)}
                      >
                        <Plus size={15} aria-hidden />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {unidades > 0 && (
        <div className="publico-barra-carrito">
          <div>
            <div className="total">{pesos(total)}</div>
            <div className="detalle">
              {unidades} {unidades === 1 ? 'unidad' : 'unidades'} · {lineas.length}{' '}
              {lineas.length === 1 ? 'producto' : 'productos'}
            </div>
          </div>
          <Boton variante="primario" icono={ShoppingBag} onClick={irADatos}>
            Continuar
          </Boton>
        </div>
      )}
    </div>
  );
}
