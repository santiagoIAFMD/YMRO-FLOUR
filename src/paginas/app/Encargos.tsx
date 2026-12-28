import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  Cake,
  CheckCheck,
  Clock,
  MessageCircle,
  PackageCheck,
  Pencil,
  Phone,
  Plus,
  XCircle,
} from 'lucide-react';
import { api, mensajeError, qs } from '../../lib/api';
import { fechaCorta, hoyBogota, sumarDias } from '../../lib/fechas';
import { useTitulo } from '../../lib/hooks';
import { MEDIOS, etiquetaMedio, pesos, mostrarWhatsapp } from '../../lib/formato';
import type { Encargo, EncargosRespuesta } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  Boton,
  Campo,
  Cargando,
  DineroInput,
  ErrorCaja,
  Hoja,
  Segmentado,
  SelectorMedio,
  aNumeroTexto,
  cx,
} from '../../componentes/ui';
import { useToast } from '../../componentes/Toast';
import { useConfirmar } from '../../componentes/Confirmar';
import { fechaCortaConHoy } from './comunes';

type Filtro = 'activos' | 'pendiente' | 'listo' | 'entregado' | 'cancelado' | 'todos';

function tonoEstado(estado: string): 'ok' | 'aviso' | 'info' | 'neutro' {
  switch (estado) {
    case 'pendiente':
      return 'aviso';
    case 'listo':
      return 'info';
    case 'entregado':
      return 'ok';
    default:
      return 'neutro';
  }
}

function etiquetaEstado(estado: string): string {
  switch (estado) {
    case 'pendiente':
      return 'Pendiente';
    case 'listo':
      return 'Listo para entregar';
    case 'entregado':
      return 'Entregado';
    case 'cancelado':
      return 'Cancelado';
    default:
      return estado;
  }
}

export function PaginaEncargos() {
  useTitulo('Encargos');
  const [filtro, setFiltro] = useState<Filtro>('activos');
  const [formulario, setFormulario] = useState<{ abierto: boolean; encargo: Encargo | null }>({
    abierto: false,
    encargo: null,
  });
  const [entregar, setEntregar] = useState<Encargo | null>(null);

  const encargos = useQuery({
    queryKey: ['encargos', filtro],
    queryFn: () => api.get<EncargosRespuesta>(`/app/encargos${qs({ estado: filtro })}`),
  });

  const lista = encargos.data?.encargos ?? [];
  const c = encargos.data?.contadores ?? {};
  const hoy = encargos.data?.hoy ?? hoyBogota();

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Día a día</span>
          <h1>Encargos</h1>
          <p className="cabecera-pagina-sub">
            Tortas, roscones, mesas dulces y pedidos especiales. Anota la fecha de entrega y el abono para que no se te
            pase ninguno.
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          <Boton
            variante="primario"
            icono={Plus}
            onClick={() => setFormulario({ abierto: true, encargo: null })}
          >
            Nuevo encargo
          </Boton>
        </div>
      </header>

      <div className="flex entre envolver">
        <Segmentado<Filtro>
          ariaLabel="Filtrar encargos por estado"
          valor={filtro}
          onCambiar={setFiltro}
          opciones={[
            { valor: 'activos', etiqueta: 'En curso', conteo: c.activos ?? 0 },
            { valor: 'pendiente', etiqueta: 'Pendientes', conteo: c.pendiente ?? 0 },
            { valor: 'listo', etiqueta: 'Listos', conteo: c.listo ?? 0 },
            { valor: 'entregado', etiqueta: 'Entregados', conteo: c.entregado ?? 0 },
            { valor: 'cancelado', etiqueta: 'Cancelados', conteo: c.cancelado ?? 0 },
            { valor: 'todos', etiqueta: 'Todos' },
          ]}
        />
      </div>

      {encargos.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Buscando encargos…" />
        </div>
      ) : encargos.error ? (
        <ErrorCaja error={encargos.error} onReintentar={() => encargos.refetch()} />
      ) : lista.length === 0 ? (
        <div className="tarjeta">
          <div className="vacio">
            <div className="vacio-icono">
              <Cake size={26} aria-hidden />
            </div>
            <h3>
              {filtro === 'activos'
                ? 'No tienes encargos en curso'
                : filtro === 'todos'
                  ? 'Todavía no has anotado encargos'
                  : 'No hay encargos con ese estado'}
            </h3>
            <p>
              Cuando un cliente te pida una torta o un pedido especial, anótalo aquí con la fecha de entrega, el valor y el
              abono que te dejó.
            </p>
            <Boton
              variante="secundario"
              icono={Plus}
              onClick={() => setFormulario({ abierto: true, encargo: null })}
            >
              Anotar un encargo
            </Boton>
          </div>
        </div>
      ) : (
        <div className="grid grid-2">
          {lista.map((e) => (
            <TarjetaEncargo
              key={e.id}
              encargo={e}
              hoy={hoy}
              onEditar={() => setFormulario({ abierto: true, encargo: e })}
              onEntregar={() => setEntregar(e)}
            />
          ))}
        </div>
      )}

      {formulario.abierto && (
        <HojaEncargo
          encargo={formulario.encargo}
          onCerrar={() => setFormulario({ abierto: false, encargo: null })}
        />
      )}
      {entregar && <HojaEntregar encargo={entregar} onCerrar={() => setEntregar(null)} />}
    </div>
  );
}

function TarjetaEncargo({
  encargo: e,
  hoy,
  onEditar,
  onEntregar,
}: {
  encargo: Encargo;
  hoy: string;
  onEditar: () => void;
  onEntregar: () => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const confirmar = useConfirmar();
  const [ocupado, setOcupado] = useState<'listo' | 'cancelado' | null>(null);

  const activo = e.estado === 'pendiente' || e.estado === 'listo';
  const esHoy = e.fecha_entrega === hoy;
  const atrasado = activo && e.fecha_entrega < hoy;

  const cambiarEstado = async (estado: 'listo' | 'cancelado') => {
    if (estado === 'cancelado') {
      const ok = await confirmar({
        titulo: `¿Cancelar el encargo de ${e.cliente_nombre}?`,
        texto: `Se cancelará “${e.descripcion}”. El abono ya registrado no se borra de la caja; si devolviste el abono, anótalo como gasto.`,
        textoConfirmar: 'Sí, cancelar encargo',
        textoCancelar: 'Volver',
        peligro: true,
      });
      if (!ok) return;
    }
    setOcupado(estado);
    try {
      await api.patch(`/app/encargos/${e.id}/estado`, {
        estado,
        ...(estado === 'cancelado' ? { motivo: 'Cancelado por la panadería' } : {}),
      });
      toast.exito(estado === 'listo' ? 'Encargo marcado como listo para entregar.' : 'Encargo cancelado.');
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setOcupado(null);
    }
  };

  return (
    <article className="pedido-card">
      <div className="pedido-card-cabeza">
        <div className="crecer">
          <div className="flex gap-8 envolver">
            <Badge tipo={tonoEstado(e.estado)}>{etiquetaEstado(e.estado)}</Badge>
            {atrasado && (
              <Badge tipo="alerta">
                <Clock size={12} aria-hidden /> Atrasado
              </Badge>
            )}
            {esHoy && activo && <Badge tipo="marca">Se entrega hoy</Badge>}
          </div>
          <h3 className="lista-titulo" style={{ fontSize: '1.12rem', marginTop: 8 }}>
            {e.descripcion}
          </h3>
          <div className="lista-sub">{e.cliente_nombre}</div>
        </div>
        <div className="derecha">
          <div className="cifra lista-titulo" style={{ fontSize: '1.2rem' }}>
            {pesos(e.valor)}
          </div>
          <div className="mas-pequeno texto-3">valor total</div>
        </div>
      </div>

      <div className="pedido-card-cuerpo">
        <div className="flex gap-8 envolver">
          <Badge tipo={atrasado ? 'alerta' : esHoy && activo ? 'marca' : 'neutro'}>
            <CalendarClock size={12} aria-hidden /> Entrega: {fechaCortaConHoy(e.fecha_entrega)}
            {e.hora_entrega ? ` · ${e.hora_entrega}` : ''}
          </Badge>
          {e.cliente_whatsapp && (
            <Badge tipo="neutro">
              <Phone size={12} aria-hidden /> {mostrarWhatsapp(e.cliente_whatsapp)}
            </Badge>
          )}
        </div>

        <div className="grid grid-3" style={{ gap: 8 }}>
          <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 11, padding: '9px 11px' }}>
            <div className="mas-pequeno texto-3">Abonado</div>
            <div className="negrita cifra">{pesos(e.abono)}</div>
          </div>
          <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 11, padding: '9px 11px' }}>
            <div className="mas-pequeno texto-3">Saldo por cobrar</div>
            <div className={cx('negrita cifra', e.saldo > 0 ? 'texto-marca' : 'texto-verde')}>{pesos(e.saldo)}</div>
          </div>
          <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 11, padding: '9px 11px' }}>
            <div className="mas-pequeno texto-3">Utilidad estimada</div>
            <div className={cx('negrita cifra', e.utilidad_estimada < 0 ? 'texto-rojo' : 'texto-verde')}>
              {pesos(e.utilidad_estimada)}
            </div>
          </div>
        </div>

        {e.nota && (
          <div className="meta-linea">
            <MessageCircle size={14} aria-hidden /> <span className="texto-2">“{e.nota}”</span>
          </div>
        )}
        <div className="mas-pequeno texto-3">
          Costo estimado {pesos(e.costo_estimado)}
          {e.entregado_en ? ` · Entregado el ${fechaCorta(e.entregado_en.slice(0, 10), true)}` : ''}
        </div>
      </div>

      {activo && (
        <div className="pedido-card-pie">
          {e.estado === 'pendiente' && (
            <>
              <Boton variante="fantasma" tamano="sm" icono={Pencil} onClick={onEditar} disabled={ocupado !== null}>
                Editar
              </Boton>
              <Boton
                variante="secundario"
                icono={PackageCheck}
                cargando={ocupado === 'listo'}
                disabled={ocupado !== null}
                onClick={() => cambiarEstado('listo')}
              >
                Marcar listo
              </Boton>
            </>
          )}
          <Boton variante="primario" icono={CheckCheck} onClick={onEntregar} disabled={ocupado !== null}>
            Entregar
          </Boton>
          <Boton
            variante="peligro-suave"
            tamano="sm"
            icono={XCircle}
            cargando={ocupado === 'cancelado'}
            disabled={ocupado !== null}
            onClick={() => cambiarEstado('cancelado')}
          >
            Cancelar
          </Boton>
        </div>
      )}
      {e.estado === 'entregado' && (
        <div className="pedido-card-pie" style={{ justifyContent: 'space-between' }}>
          <span className="mas-pequeno texto-2 flex gap-6">
            <CheckCheck size={15} aria-hidden className="texto-verde" /> Entregado y saldo sumado a la caja
          </span>
          {e.cliente_whatsapp && (
            <a
              className="btn btn-secundario btn-sm"
              href={`https://wa.me/${e.cliente_whatsapp.replace(/\D/g, '')}`}
              target="_blank"
              rel="noreferrer"
            >
              <Phone size={14} aria-hidden /> WhatsApp
            </a>
          )}
        </div>
      )}
    </article>
  );
}

/* ===================== Hoja: crear / editar encargo ===================== */
function HojaEncargo({ encargo, onCerrar }: { encargo: Encargo | null; onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const hoy = hoyBogota();
  const esEdicion = Boolean(encargo);
  const [cliente, setCliente] = useState(encargo?.cliente_nombre ?? '');
  const [whatsapp, setWhatsapp] = useState(encargo?.cliente_whatsapp ?? '');
  const [descripcion, setDescripcion] = useState(encargo?.descripcion ?? '');
  const [fecha, setFecha] = useState(encargo?.fecha_entrega ?? sumarDias(hoy, 1));
  const [hora, setHora] = useState(encargo?.hora_entrega ?? '');
  const [valor, setValor] = useState(encargo ? String(encargo.valor) : '');
  const [abono, setAbono] = useState('');
  const [medioAbono, setMedioAbono] = useState('efectivo');
  const [costo, setCosto] = useState(encargo && encargo.costo_estimado > 0 ? String(encargo.costo_estimado) : '');
  const [nota, setNota] = useState(encargo?.nota ?? '');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (cliente.trim().length < 2) {
      setError('Escribe el nombre del cliente.');
      return;
    }
    if (descripcion.trim().length < 3) {
      setError('Describe qué encargó el cliente.');
      return;
    }
    const valorNum = aNumeroTexto(valor);
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      setError('Escribe el valor del encargo.');
      return;
    }
    const abonoNum = abono.trim() ? aNumeroTexto(abono) : 0;
    if (!Number.isFinite(abonoNum) || abonoNum < 0) {
      setError('El abono no es válido.');
      return;
    }
    if (!esEdicion && abonoNum > valorNum) {
      setError('El abono no puede ser mayor que el valor del encargo.');
      return;
    }
    const costoNum = costo.trim() ? aNumeroTexto(costo) : 0;
    if (!Number.isFinite(costoNum) || costoNum < 0) {
      setError('El costo estimado no es válido.');
      return;
    }

    setEnviando(true);
    try {
      if (esEdicion && encargo) {
        const r = await api.patch<{ encargo: Encargo }>(`/app/encargos/${encargo.id}`, {
          cliente_nombre: cliente.trim(),
          cliente_whatsapp: whatsapp.trim(),
          descripcion: descripcion.trim(),
          fecha_entrega: fecha,
          hora_entrega: hora || null,
          valor: valorNum,
          costo_estimado: costoNum,
          nota: nota.trim(),
        });
        toast.exito(`Encargo de ${r.encargo.cliente_nombre} actualizado.`);
      } else {
        const r = await api.post<{ encargo: Encargo }>('/app/encargos', {
          cliente_nombre: cliente.trim(),
          cliente_whatsapp: whatsapp.trim() || undefined,
          descripcion: descripcion.trim(),
          fecha_entrega: fecha,
          hora_entrega: hora || undefined,
          valor: valorNum,
          abono: abonoNum,
          costo_estimado: costoNum,
          nota: nota.trim() || undefined,
          medio_abono: abonoNum > 0 ? medioAbono : undefined,
        });
        toast.exito(
          abonoNum > 0
            ? `Encargo anotado. El abono de ${pesos(abonoNum)} entró a la caja.`
            : `Encargo de ${r.encargo.cliente_nombre} anotado.`,
        );
      }
      await qc.invalidateQueries();
      onCerrar();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Hoja
      abierto
      onCerrar={onCerrar}
      titulo={esEdicion ? 'Editar encargo' : 'Nuevo encargo'}
      subtitulo={
        esEdicion
          ? 'Cambia los datos del encargo. El abono inicial no se modifica aquí.'
          : 'Anota el pedido especial con fecha de entrega, valor y abono.'
      }
      ancho="ancha"
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="primario" type="submit" form="form-encargo" cargando={enviando} icono={Cake}>
            {esEdicion ? 'Guardar cambios' : 'Anotar encargo'}
          </Boton>
        </>
      }
    >
      <form id="form-encargo" className="columna gap-16" onSubmit={guardar} noValidate>
        {error && <Alerta tipo="error">{error}</Alerta>}

        <div className="campo-fila">
          <Campo etiqueta="Nombre del cliente" requerido htmlFor="enc-cliente">
            <input
              id="enc-cliente"
              className="control"
              maxLength={80}
              placeholder="Ej.: Familia Gómez"
              value={cliente}
              onChange={(e) => setCliente(e.target.value)}
              autoFocus
            />
          </Campo>
          <Campo etiqueta="WhatsApp" htmlFor="enc-whatsapp" ayuda="Opcional">
            <input
              id="enc-whatsapp"
              className="control"
              type="tel"
              inputMode="tel"
              placeholder="300 123 4567"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
            />
          </Campo>
        </div>

        <Campo etiqueta="¿Qué encargó?" requerido htmlFor="enc-desc">
          <input
            id="enc-desc"
            className="control"
            maxLength={240}
            placeholder="Ej.: torta de chocolate para 20 personas, roscones para la reunión"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
          />
        </Campo>

        <div className="campo-fila">
          <Campo etiqueta="Fecha de entrega" requerido htmlFor="enc-fecha">
            <input
              id="enc-fecha"
              className="control"
              type="date"
              min={hoy}
              max={sumarDias(hoy, 365)}
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </Campo>
          <Campo etiqueta="Hora de entrega" htmlFor="enc-hora" ayuda="Opcional">
            <input id="enc-hora" className="control" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
          </Campo>
        </div>

        <div className="campo-fila">
          <Campo etiqueta="Valor total del encargo" requerido htmlFor="enc-valor">
            <DineroInput id="enc-valor" valor={valor} onCambiar={setValor} placeholder="0" />
          </Campo>
          <Campo
            etiqueta="Costo estimado"
            htmlFor="enc-costo"
            ayuda="Opcional. Lo que te cuestan los ingredientes. Sirve para calcular tu utilidad atribuible."
          >
            <DineroInput id="enc-costo" valor={costo} onCambiar={setCosto} placeholder="0" />
          </Campo>
        </div>

        {!esEdicion && (
          <>
            <div className="campo-fila">
              <Campo
                etiqueta="Abono inicial"
                htmlFor="enc-abono"
                ayuda="Opcional. Si el cliente deja abono, entra a la caja como venta hoy."
              >
                <DineroInput id="enc-abono" valor={abono} onCambiar={setAbono} placeholder="0" />
              </Campo>
              {(abono.trim() === '' || aNumeroTexto(abono) > 0) && (
                <div className="campo">
                  <span className="campo-etiqueta">¿Con qué medio pagó el abono?</span>
                  <SelectorMedio valor={medioAbono} onCambiar={setMedioAbono} opciones={MEDIOS} />
                </div>
              )}
            </div>
            <Alerta tipo="info">
              El abono se registra como venta en la caja el día de hoy. El saldo se registrará como venta cuando entregues
              el encargo.
            </Alerta>
          </>
        )}

        <Campo etiqueta="Nota" htmlFor="enc-nota">
          <input
            id="enc-nota"
            className="control"
            maxLength={300}
            placeholder="Ej.: sin nueces, con velas, entregar en la casa"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />
        </Campo>
      </form>
    </Hoja>
  );
}

/* ===================== Hoja: entregar encargo ===================== */
function HojaEntregar({ encargo, onCerrar }: { encargo: Encargo; onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [medio, setMedio] = useState('efectivo');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const entregar = async () => {
    setError(null);
    setEnviando(true);
    try {
      await api.patch(`/app/encargos/${encargo.id}/estado`, { estado: 'entregado', medio_pago: medio });
      toast.exito(
        encargo.saldo > 0
          ? `Encargo entregado. El saldo de ${pesos(encargo.saldo)} entró a la caja con ${etiquetaMedio(medio)}.`
          : 'Encargo entregado. Ya estaba pagado por completo.',
      );
      await qc.invalidateQueries();
      onCerrar();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Hoja
      abierto
      onCerrar={onCerrar}
      titulo="Entregar encargo"
      subtitulo={`${encargo.cliente_nombre} · ${encargo.descripcion}`}
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Volver
          </Boton>
          <Boton variante="primario" icono={CheckCheck} cargando={enviando} onClick={entregar}>
            Confirmar entrega
          </Boton>
        </>
      }
    >
      {error && <Alerta tipo="error">{error}</Alerta>}
      <div className="grid grid-2" style={{ gap: 10 }}>
        <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 12, padding: '10px 12px' }}>
          <div className="mas-pequeno texto-3">Valor del encargo</div>
          <div className="titulo-display cifra" style={{ fontSize: '1.3rem' }}>
            {pesos(encargo.valor)}
          </div>
        </div>
        <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 12, padding: '10px 12px' }}>
          <div className="mas-pequeno texto-3">Saldo a cobrar</div>
          <div className={cx('titulo-display cifra', encargo.saldo > 0 ? 'texto-marca' : 'texto-verde')} style={{ fontSize: '1.3rem' }}>
            {pesos(encargo.saldo)}
          </div>
        </div>
      </div>

      <Alerta tipo={encargo.saldo > 0 ? 'aviso' : 'exito'}>
        {encargo.saldo > 0
          ? `El cliente ya abonó ${pesos(encargo.abono)}. Al entregar, el saldo de ${pesos(encargo.saldo)} entra a la caja.`
          : 'El cliente ya pagó el valor completo del encargo. Al entregar no entra dinero nuevo a la caja.'}
      </Alerta>

      {encargo.saldo > 0 && (
        <div className="campo">
          <span className="campo-etiqueta">¿Con qué medio pagó el saldo?</span>
          <SelectorMedio valor={medio} onCambiar={setMedio} opciones={MEDIOS} />
        </div>
      )}
    </Hoja>
  );
}
