import { useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  Clock,
  Megaphone,
  Send,
  ShoppingBag,
  Store,
  Wheat,
} from 'lucide-react';
import { api, ApiError, mensajeError } from '../lib/api';
import { fechaLarga, hoyBogota, sumarDias, fechaCorta } from '../lib/fechas';
import { pesos, MEDIOS } from '../lib/formato';
import { useTitulo } from '../lib/hooks';
import { Alerta, Boton, Campo, CajaQR, Cargando, Hoja, SelectorMedio, cx } from '../componentes/ui';
import { ListaCantidades, type ProductoVenta } from '../componentes/datos';
import { urlPublicaPanaderia } from '../lib/api';

interface DatosPublicos {
  cuenta: { id: string; nombre: string; activa: boolean };
  productos: ProductoVenta[];
}

interface RespuestaPedido {
  codigo: string;
  total: number;
  fecha_recogida: string;
  hora_recogida: string;
  mensaje: string;
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

const HORAS = (() => {
  const lista: string[] = [];
  for (let h = 6; h <= 20; h++) {
    lista.push(`${String(h).padStart(2, '0')}:00`);
    lista.push(`${String(h).padStart(2, '0')}:30`);
  }
  return lista;
})();

export function PaginaPublica() {
  const { cuentaId = '' } = useParams();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['publica', cuentaId],
    queryFn: () => api.get<DatosPublicos>(`/public/cuentas/${encodeURIComponent(cuentaId)}`),
    enabled: Boolean(cuentaId),
    retry: false,
  });

  useTitulo(data ? `${data.cuenta.nombre} · Pedidos y promociones` : 'Pedidos y promociones');
  const [pestana, setPestana] = useState<'pedido' | 'promos'>('pedido');

  if (isLoading) {
    return (
      <div className="publico-envoltura">
        <div className="pantalla-carga">
          <Cargando texto="Cargando la panadería…" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    const noExiste = error instanceof ApiError && error.status === 404;
    return (
      <div className="publico-envoltura">
        <header className="publico-heroe">
          <div className="publico-heroe-interior">
            <div className="publico-marca">
              <Wheat size={16} aria-hidden /> YMRO-FLOUR
            </div>
          </div>
        </header>
        <div className="publico-contenido">
          <div className="tarjeta">
            <div className="vacio">
              <div className="vacio-icono">
                <Store size={26} aria-hidden />
              </div>
              <h2>{noExiste ? 'Esta panadería no está recibiendo pedidos por ahora' : 'No pudimos cargar la página'}</h2>
              <p>
                {noExiste
                  ? 'Puede que el enlace haya cambiado o que estén descansando. Pregunta directamente en el mostrador.'
                  : 'Revisa tu conexión e inténtalo de nuevo.'}
              </p>
              {!noExiste && (
                <Boton variante="secundario" onClick={() => refetch()}>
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

  return (
    <div className="publico-envoltura">
      <header className="publico-heroe">
        <div className="publico-heroe-interior">
          <div className="publico-marca">
            <Wheat size={16} aria-hidden /> YMRO-FLOUR · Panadería de barrio
          </div>
          <h1>{data.cuenta.nombre}</h1>
          <p>Haz tu pedido para recoger en el mostrador o recibe nuestras promociones de sobrantes.</p>
        </div>
      </header>

      <main className="publico-contenido">
        <div className="publico-tabs" role="tablist" aria-label="Opciones">
          <button
            type="button"
            role="tab"
            aria-selected={pestana === 'pedido'}
            className={cx('publico-tab', pestana === 'pedido' && 'activo')}
            onClick={() => setPestana('pedido')}
          >
            <ShoppingBag size={18} aria-hidden /> Hacer pedido
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={pestana === 'promos'}
            className={cx('publico-tab', pestana === 'promos' && 'activo')}
            onClick={() => setPestana('promos')}
          >
            <BellRing size={18} aria-hidden /> Recibir promociones
          </button>
        </div>

        {pestana === 'pedido' ? (
          <TabPedido cuentaId={cuentaId} productos={data.productos} nombrePanaderia={data.cuenta.nombre} />
        ) : (
          <TabPromociones cuentaId={cuentaId} nombrePanaderia={data.cuenta.nombre} />
        )}

        <p className="publico-pie">
          Hecho con cariño para panaderías de barrio · YMRO-FLOUR
        </p>
      </main>
    </div>
  );
}

/* ===================== Hacer pedido ===================== */
function TabPedido({ cuentaId, productos, nombrePanaderia }: { cuentaId: string; productos: ProductoVenta[]; nombrePanaderia: string }) {
  const hoy = hoyBogota();
  const [cantidades, setCantidades] = useState<Record<string, number>>({});
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [nombre, setNombre] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [fecha, setFecha] = useState(hoy);
  const [hora, setHora] = useState('08:00');
  const [pagoEstado, setPagoEstado] = useState<'al_recoger' | 'pagado'>('al_recoger');
  const [medio, setMedio] = useState('efectivo');
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [pedidoListo, setPedidoListo] = useState<RespuestaPedido | null>(null);

  const porId = useMemo(() => new Map(productos.map((p) => [p.id, p])), [productos]);
  const lineas = Object.entries(cantidades).filter(([, n]) => n > 0);
  const unidades = lineas.reduce((s, [, n]) => s + n, 0);
  const total = lineas.reduce((s, [id, n]) => s + (porId.get(id)?.precio_venta ?? 0) * n, 0);
  const fechas = Array.from({ length: 8 }, (_, i) => sumarDias(hoy, i));

  const cambiar = (id: string, n: number) => {
    setCantidades((prev) => {
      const copia = { ...prev };
      if (n <= 0) delete copia[id];
      else copia[id] = n;
      return copia;
    });
  };

  const abrirHoja = () => {
    setError(null);
    setHojaAbierta(true);
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!nombre.trim() || nombre.trim().length < 2) {
      setError('Escribe tu nombre para que sepamos a quién entregarle el pedido.');
      return;
    }
    if (lineas.length === 0) {
      setError('Agrega al menos un producto a tu pedido.');
      return;
    }
    setEnviando(true);
    try {
      const r = await api.post<RespuestaPedido>(`/public/cuentas/${encodeURIComponent(cuentaId)}/pedidos`, {
        cliente_nombre: nombre.trim(),
        cliente_whatsapp: whatsapp.trim() || undefined,
        fecha_recogida: fecha,
        hora_recogida: hora,
        pago_estado: pagoEstado,
        medio_pago: medio,
        nota: nota.trim() || undefined,
        items: lineas.map(([producto_id, cantidad]) => ({ producto_id, cantidad })),
      });
      setPedidoListo(r);
      setHojaAbierta(false);
      setCantidades({});
      setNota('');
      setNombre('');
      setWhatsapp('');
      setFecha(hoy);
      setHora('08:00');
      setPagoEstado('al_recoger');
      setMedio('efectivo');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  if (pedidoListo) {
    return (
      <div className="tarjeta">
        <div className="publico-exito">
          <div className="vacio-icono" style={{ background: 'var(--verde-suave)', color: 'var(--verde)', borderRadius: '50%', width: 64, height: 64 }}>
            <CheckCircle2 size={32} aria-hidden />
          </div>
          <h2>¡Pedido recibido!</h2>
          <p className="texto-2" style={{ maxWidth: '44ch' }}>
            {pedidoListo.mensaje}
          </p>
          <div className="publico-codigo" aria-label={`Código de tu pedido: ${pedidoListo.codigo}`}>
            {pedidoListo.codigo}
          </div>
          <div className="columna gap-6" style={{ alignItems: 'center' }}>
            <span className="badge badge-marca">
              <Clock size={13} aria-hidden /> Recoges el {fechaLarga(pedidoListo.fecha_recogida)} a las {pedidoListo.hora_recogida}
            </span>
            <span className="negrita" style={{ fontSize: '1.1rem' }}>
              Total: {pesos(pedidoListo.total)}
            </span>
          </div>
          <p className="mas-pequeno texto-3" style={{ maxWidth: '40ch' }}>
            Anota o toma una foto de tu código. Se lo muestras al panadero cuando vayas a recoger tu pedido en{' '}
            {nombrePanaderia}.
          </p>
          <Boton variante="primario" icono={ShoppingBag} onClick={() => setPedidoListo(null)}>
            Hacer otro pedido
          </Boton>
        </div>
      </div>
    );
  }

  return (
    <>
      {productos.length === 0 ? (
        <div className="tarjeta">
          <div className="vacio">
            <div className="vacio-icono">
              <ShoppingBag size={26} aria-hidden />
            </div>
            <h3>Hoy no hay productos disponibles para pedir</h3>
            <p>Vuelve a intentarlo más tarde o escríbenos directamente. ¡Gracias por tu comprensión!</p>
          </div>
        </div>
      ) : (
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <div>
              <h2>¿Qué se te antoja hoy?</h2>
              <p className="mas-pequeno texto-2">Toca “Agregar” en lo que quieras y luego revisa tu pedido.</p>
            </div>
          </div>
          <ListaCantidades productos={productos} cantidades={cantidades} onCambiar={cambiar} agrupar />
          <p className="mas-pequeno texto-3 mt-16">
            Los pedidos se recogen en el mostrador de la panadería. El pago lo haces al recoger o como acuerdes con ellos.
          </p>
        </div>
      )}

      {unidades > 0 && (
        <div className="publico-barra-carrito">
          <div>
            <div className="total">{pesos(total)}</div>
            <div className="detalle">
              {unidades} {unidades === 1 ? 'unidad' : 'unidades'} en tu pedido
            </div>
          </div>
          <Boton variante="primario" tamano="lg" onClick={abrirHoja}>
            Continuar
          </Boton>
        </div>
      )}

      <Hoja
        abierto={hojaAbierta}
        onCerrar={() => setHojaAbierta(false)}
        titulo="Confirma tu pedido"
        subtitulo="Dinos a nombre de quién y a qué hora lo recoges."
        pie={
          <>
            <Boton variante="fantasma" onClick={() => setHojaAbierta(false)}>
              Volver
            </Boton>
            <Boton variante="primario" type="submit" form="form-pedido-publico" cargando={enviando} icono={Send}>
              Enviar pedido
            </Boton>
          </>
        }
      >
        <form id="form-pedido-publico" className="columna gap-16" onSubmit={enviar} noValidate>
          <div className="pedido-items">
            {lineas.map(([id, n]) => {
              const p = porId.get(id);
              if (!p) return null;
              return (
                <div key={id}>
                  <span>
                    {n} × {p.nombre}
                  </span>
                  <span className="negrita">{pesos(p.precio_venta * n)}</span>
                </div>
              );
            })}
            <div style={{ borderTop: '1px dashed var(--borde-fuerte)', paddingTop: 6, marginTop: 2 }}>
              <span className="negrita">Total</span>
              <span className="negrita">{pesos(total)}</span>
            </div>
          </div>

          {error && <Alerta tipo="error">{error}</Alerta>}

          <Campo etiqueta="Tu nombre" requerido htmlFor="pub-nombre">
            <input
              id="pub-nombre"
              className="control"
              autoComplete="name"
              placeholder="Ej.: Ana María"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </Campo>

          <Campo etiqueta="Tu WhatsApp" htmlFor="pub-whatsapp" ayuda="Opcional. Solo para avisarte si hay algún cambio con tu pedido.">
            <input
              id="pub-whatsapp"
              className="control"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="Ej.: 300 123 4567"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
            />
          </Campo>

          <div className="campo-fila">
            <Campo etiqueta="¿Cuándo lo recoges?" requerido htmlFor="pub-fecha">
              <select id="pub-fecha" className="control" value={fecha} onChange={(e) => setFecha(e.target.value)}>
                {fechas.map((f, i) => (
                  <option key={f} value={f}>
                    {i === 0 ? 'Hoy, ' : i === 1 ? 'Mañana, ' : ''}
                    {capitalizar(fechaLarga(f))}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="¿A qué hora?" requerido htmlFor="pub-hora">
              <select id="pub-hora" className="control" value={hora} onChange={(e) => setHora(e.target.value)}>
                {HORAS.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </Campo>
          </div>

          <div className="campo">
            <span className="campo-etiqueta">¿Cómo pagas?</span>
            <label className={cx('opcion-tarjeta', pagoEstado === 'al_recoger' && 'activa')}>
              <input type="radio" name="pub-pago" checked={pagoEstado === 'al_recoger'} onChange={() => setPagoEstado('al_recoger')} />
              <span>
                <strong>Pago al recoger</strong>
                <span>Pagas cuando vengas por tu pedido.</span>
              </span>
            </label>
            <label className={cx('opcion-tarjeta', pagoEstado === 'pagado' && 'activa')}>
              <input type="radio" name="pub-pago" checked={pagoEstado === 'pagado'} onChange={() => setPagoEstado('pagado')} />
              <span>
                <strong>Ya pagué</strong>
                <span>Transferiste o pagaste por adelantado.</span>
              </span>
            </label>
          </div>

          <div className="campo">
            <span className="campo-etiqueta">{pagoEstado === 'pagado' ? '¿Con qué medio pagaste?' : '¿Con qué medio vas a pagar?'}</span>
            <SelectorMedio
              valor={medio}
              onCambiar={setMedio}
              opciones={MEDIOS.map((m) => ({ valor: m.valor, etiqueta: m.etiqueta }))}
            />
          </div>

          <Campo etiqueta="¿Alguna indicación?" htmlFor="pub-nota">
            <textarea
              id="pub-nota"
              className="control"
              rows={2}
              maxLength={240}
              placeholder="Ej.: sin azúcar, bien doraditos, bolsa aparte…"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
            />
          </Campo>
        </form>
      </Hoja>
    </>
  );
}

/* ===================== Recibir promociones ===================== */
function TabPromociones({ cuentaId, nombrePanaderia }: { cuentaId: string; nombrePanaderia: string }) {
  const [nombre, setNombre] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState<string | null>(null);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!nombre.trim() || nombre.trim().length < 2) {
      setError('Escribe tu nombre.');
      return;
    }
    if (!whatsapp.trim()) {
      setError('Escribe tu número de WhatsApp.');
      return;
    }
    if (!acepta) {
      setError('Para registrarte debes marcar la casilla de aceptación de promociones. Es obligatoria.');
      return;
    }
    setEnviando(true);
    try {
      const r = await api.post<{ mensaje: string }>(`/public/cuentas/${encodeURIComponent(cuentaId)}/clientes`, {
        nombre: nombre.trim(),
        whatsapp: whatsapp.trim(),
        acepta_promociones: true,
      });
      setListo(r.mensaje);
      setNombre('');
      setWhatsapp('');
      setAcepta(false);
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  if (listo) {
    return (
      <div className="tarjeta">
        <div className="publico-exito">
          <div className="vacio-icono" style={{ background: 'var(--verde-suave)', color: 'var(--verde)', borderRadius: '50%', width: 64, height: 64 }}>
            <CheckCircle2 size={32} aria-hidden />
          </div>
          <h2>¡Ya estás en la lista!</h2>
          <p className="texto-2" style={{ maxWidth: '42ch' }}>
            {listo}
          </p>
          <p className="mas-pequeno texto-3" style={{ maxWidth: '42ch' }}>
            Te escribiremos solo cuando tengamos sobrantes con precio especial. Cada mensaje trae un enlace para darte de
            baja cuando quieras.
          </p>
          <Boton variante="secundario" onClick={() => setListo(null)}>
            Registrar otro número
          </Boton>
        </div>
      </div>
    );
  }

  return (
    <div className="columna gap-16">
      <div className="tarjeta tarjeta-marca">
        <div className="flex flex-arriba gap-12">
          <span className="icono-circulo" style={{ background: '#fff', boxShadow: '0 2px 8px rgba(180,83,31,.15)' }}>
            <Megaphone size={20} aria-hidden />
          </span>
          <div>
            <h2>¿Te avisamos cuando sobre?</h2>
            <p className="texto-2 mt-4" style={{ fontSize: '0.93rem' }}>
              Al final del día a veces nos sobran panes, pasteles o bebidas. Si te avisamos, los vendemos con un precio
              especial para que nada se pierda. Recibirás mensajes por WhatsApp de <strong>{nombrePanaderia}</strong>.
            </p>
          </div>
        </div>
      </div>

      <form className="tarjeta columna gap-16" onSubmit={enviar} noValidate>
        {error && <Alerta tipo="error">{error}</Alerta>}
        <Campo etiqueta="Tu nombre" requerido htmlFor="promo-nombre">
          <input
            id="promo-nombre"
            className="control"
            autoComplete="name"
            placeholder="Ej.: Ana María"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </Campo>
        <Campo etiqueta="Tu número de WhatsApp" requerido htmlFor="promo-whatsapp" ayuda="Con este número te enviaremos las promociones de sobrantes.">
          <input
            id="promo-whatsapp"
            className="control"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="Ej.: 300 123 4567"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
          />
        </Campo>

        <label className={cx('casilla', acepta && 'casilla-activa')}>
          <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} />
          <span>
            <strong>Acepto recibir promociones de {nombrePanaderia} por WhatsApp.</strong>
            <span className="campo-ayuda">
              Es obligatorio para registrarte. Puedes darte de baja cuando quieras con el enlace que va en cada mensaje.
            </span>
          </span>
        </label>

        <Boton type="submit" variante="primario" tamano="lg" bloque cargando={enviando} icono={BellRing}>
          Quiero recibir promociones
        </Boton>

        <p className="mas-pequeno texto-3">
          Tus datos solo los usa esta panadería para enviarte promociones. No los compartimos con terceros ni los usamos
          para otra cosa.
        </p>
      </form>
    </div>
  );
}

/** Tarjeta reutilizable del QR público (la usa también el panel). */
export function TarjetaQR({ cuentaId, nombre }: { cuentaId: string; nombre: string }) {
  const url = urlPublicaPanaderia(cuentaId);
  return (
    <div className="columna gap-12" style={{ alignItems: 'center' }}>
      <CajaQR url={url} nombreArchivo={`qr-${nombre.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`} idCanvas={`qr-${cuentaId}`} />
      <div className="url-caja">
        <code>{url}</code>
      </div>
    </div>
  );
}
