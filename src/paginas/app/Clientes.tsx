import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellOff,
  BellRing,
  Copy,
  QrCode,
  Search,
  Star,
  Share2,
  ShieldCheck,
  ShoppingBag,
  UserRoundX,
  Users,
} from 'lucide-react';
import { api, mensajeError, urlPedidosPanaderia } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { copiarTexto, useTitulo } from '../../lib/hooks';
import { fechaCorta, fechaHoraBogota } from '../../lib/fechas';
import { mostrarWhatsapp } from '../../lib/formato';
import type { Cliente } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  Boton,
  cx,
  Cargando,
  ErrorCaja,
  Kpi,
  Truco,
} from '../../componentes/ui';
import { useToast } from '../../componentes/Toast';
import { useConfirmar } from '../../componentes/Confirmar';
import { TarjetaQR } from '../Publica';

interface RespuestaClientes {
  clientes: Cliente[];
  stats: { total: number; aceptan: number; bajas: number };
}

function sinTildes(valor: string): string {
  return valor.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function coincidenciasCliente(clientes: Cliente[], busqueda: string): Cliente[] {
  const texto = busqueda.trim();
  if (!texto) return [];
  const consulta = sinTildes(texto);
  const digitos = texto.replace(/\D/g, '');
  return clientes.filter((c) => {
    const nombre = sinTildes(c.nombre);
    const whatsapp = (c.whatsapp ?? '').replace(/\D/g, '');
    const local = whatsapp.startsWith('57') && whatsapp.length > 2 ? whatsapp.slice(2) : whatsapp;
    const porNombre = consulta.length > 0 && nombre.startsWith(consulta);
    const porNumero = digitos.length >= 2 && (whatsapp.startsWith(digitos) || local.startsWith(digitos));
    return porNombre || porNumero;
  });
}

export function PaginaClientes() {
  useTitulo('Clientes y QR');
  const { usuario } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const confirmar = useConfirmar();
  const [busqueda, setBusqueda] = useState('');
  const [elegidoId, setElegidoId] = useState<string | null>(null);
  const [sugerenciasAbiertas, setSugerenciasAbiertas] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [destacando, setDestacando] = useState<string | null>(null);
  const [copiadoEnlace, setCopiadoEnlace] = useState(false);


  const consulta = useQuery({
    queryKey: ['clientes'],
    queryFn: () => api.get<RespuestaClientes>('/app/clientes'),
  });

  const clientes = consulta.data?.clientes ?? [];
  const stats = consulta.data?.stats;

  const sugerencias = useMemo(() => coincidenciasCliente(clientes, busqueda).slice(0, 6), [clientes, busqueda]);
  const filtrados = useMemo(() => {
    if (elegidoId) {
      const elegido = clientes.find((c) => c.id === elegidoId);
      return elegido ? [elegido] : coincidenciasCliente(clientes, busqueda);
    }
    if (!busqueda.trim()) return clientes;
    return coincidenciasCliente(clientes, busqueda);
  }, [clientes, busqueda, elegidoId]);

  const destacar = async (cliente: Cliente) => {
    const siguiente = !cliente.destacado;
    setDestacando(cliente.id);
    try {
      await api.patch(`/app/clientes/${cliente.id}/destacado`, { destacado: siguiente });
      toast.exito(
        siguiente
          ? `${cliente.nombre} quedó destacado y saldrá de primero.`
          : `${cliente.nombre} ya no está destacado.`,
      );
      await qc.invalidateQueries({ queryKey: ['clientes'] });
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setDestacando(null);
    }
  };

  const cambiarConsentimiento = async (cliente: Cliente, aceptar: boolean) => {
    const ok = await confirmar(
      aceptar
        ? {
            titulo: `¿Reactivar a ${cliente.nombre}?`,
            texto:
              'Solo reactívalo si el cliente te pidió de nuevo recibir promociones por WhatsApp. Quedará registrado en la bitácora que lo hiciste manualmente.',
            textoConfirmar: 'Sí, reactivar',
            textoCancelar: 'Volver',
          }
        : {
            titulo: `¿Dar de baja a ${cliente.nombre}?`,
            texto:
              'Dejará de recibir tus promociones por WhatsApp y no aparecerá en las próximas campañas. Sus pedidos y su historial se conservan.',
            textoConfirmar: 'Sí, dar de baja',
            textoCancelar: 'Volver',
            peligro: true,
          },
    );
    if (!ok) return;
    setOcupado(cliente.id);
    try {
      await api.patch(`/app/clientes/${cliente.id}/${aceptar ? 'reactivar' : 'baja'}`, {});
      toast.exito(
        aceptar
          ? `${cliente.nombre} vuelve a recibir promociones.`
          : `${cliente.nombre} fue dado de baja de las promociones.`,
      );
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setOcupado(null);
    }
  };

  const cuentaId = usuario?.cuenta?.id ?? '';
  const nombreCuenta = usuario?.cuenta?.nombre ?? 'Mi panadería';
  const enlacePedidos = cuentaId ? urlPedidosPanaderia(cuentaId) : '';

  const copiarEnlacePedidos = async () => {
    const ok = await copiarTexto(enlacePedidos);
    setCopiadoEnlace(ok);
    if (ok) toast.exito('Enlace de pedidos copiado.');
    else toast.error('No pudimos copiar el enlace.');
  };

  const compartirEnlacePedidos = async () => {
    if (!enlacePedidos) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: nombreCuenta,
          text: '¿Quieres apartar productos para recoger? Pide aquí:',
          url: enlacePedidos,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    await copiarEnlacePedidos();
  };

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Día a día</span>
          <h1>Clientes y QR</h1>
          <p className="cabecera-pagina-sub">
            Vecinos registrados, permisos de promociones y tu código QR.
          </p>
        </div>
      </header>

      {consulta.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Cargando tus clientes…" />
        </div>
      ) : consulta.error || !stats ? (
        <ErrorCaja error={consulta.error} onReintentar={() => consulta.refetch()} />
      ) : (
        <>
          <section className="grid grid-kpi">
            <Kpi etiqueta="Clientes registrados" valor={stats.total} icono={Users} />
            <Kpi etiqueta="Aceptan promociones" valor={stats.aceptan} tono="verde" icono={BellRing} />
            <Kpi etiqueta="Dados de baja" valor={stats.bajas} tono="rojo" icono={BellOff} />
          </section>

          <section className="grid grid-13">
            <div className="tarjeta">
              <div className="tarjeta-cabecera">
                <h3>
                  <QrCode size={19} aria-hidden /> Tu QR y enlaces públicos
                </h3>
              </div>
              <div className="etiqueta-seccion" style={{ marginBottom: 8 }}>
                QR para recibir promociones
              </div>
              <TarjetaQR cuentaId={cuentaId} nombre={nombreCuenta} />

              {enlacePedidos && (
                <div style={{ borderTop: '1px solid var(--borde)', marginTop: 14, paddingTop: 14 }} className="columna gap-8">
                  <div className="etiqueta-seccion" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ShoppingBag size={14} aria-hidden /> Enlace para pedidos y recogida
                  </div>
                  <div className="url-caja">
                    <code>{enlacePedidos}</code>
                  </div>
                  <div className="flex gap-8 envolver">
                    <Boton variante="secundario" tamano="sm" icono={Copy} onClick={copiarEnlacePedidos}>
                      {copiadoEnlace ? 'Copiado' : 'Copiar enlace'}
                    </Boton>
                    <Boton variante="secundario" tamano="sm" icono={Share2} onClick={compartirEnlacePedidos}>
                      Compartir
                    </Boton>
                  </div>
                  <p className="mas-pequeno texto-2" style={{ margin: 0 }}>
                    Es un enlace aparte del QR: muestra tu catálogo con precios para pedir y recoger. Compártelo en tus
                    estados de WhatsApp, la bio de tus redes, tu perfil de Google Maps y tus respuestas rápidas.
                  </p>
                </div>
              )}
            </div>

            <div className="columna gap-16">
              <Truco>
                Imprime el QR y pégalo en la caja. Cada cliente que lo escanee puede registrarse para recibir tus
                promociones por WhatsApp.
              </Truco>
              <div className="tarjeta">
                <div className="tarjeta-cabecera">
                  <h3>
                    <ShieldCheck size={19} aria-hidden /> Reglas de las promociones
                  </h3>
                </div>
                <ul className="lista-chequeo">
                  <li>Solo puedes escribir a clientes que marcaron “Sí, quiero recibir promociones”.</li>
                  <li>Cada mensaje incluye un enlace para darse de baja; el cliente puede salir cuando quiera.</li>
                  <li>Si un cliente se da de baja, desaparece de las campañas y no se le puede escribir hasta que lo pida de nuevo.</li>
                  <li>Los mensajes se abren uno a uno en tu WhatsApp con el botón “Enviar por WhatsApp”.</li>
                </ul>
              </div>
            </div>
          </section>

          <section className="tarjeta">
            <div className="tarjeta-cabecera" style={{ alignItems: 'flex-start' }}>
              <div>
                <h3>
                  <Users size={19} aria-hidden /> Clientes
                </h3>
                <p className="mas-pequeno texto-2" style={{ marginTop: 4 }}>
                  {clientes.length === 0
                    ? 'Todavía no hay clientes registrados.'
                    : `${clientes.length} ${clientes.length === 1 ? 'cliente' : 'clientes'} en tu lista.`}
                </p>
              </div>
              {clientes.length > 0 && (
                <div className="buscador-clientes">
                  <Search
                    size={16}
                    aria-hidden
                    style={{ position: 'absolute', left: 12, top: 14, color: 'var(--tinta-3)' }}
                  />
                  <input
                    className="control"
                    style={{ paddingLeft: 36 }}
                    placeholder="Buscar por nombre o celular"
                    value={busqueda}
                    onChange={(e) => {
                      setBusqueda(e.target.value);
                      setElegidoId(null);
                      setSugerenciasAbiertas(true);
                    }}
                    onFocus={() => setSugerenciasAbiertas(true)}
                    onBlur={() => window.setTimeout(() => setSugerenciasAbiertas(false), 150)}
                    aria-label="Buscar cliente"
                    aria-autocomplete="list"
                    aria-expanded={sugerenciasAbiertas && sugerencias.length > 0}
                    role="combobox"
                  />
                  {sugerenciasAbiertas && busqueda.trim() && sugerencias.length > 0 && (
                    <ul className="buscador-clientes-sugerencias" role="listbox">
                      {sugerencias.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            role="option"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setBusqueda(c.nombre);
                              setElegidoId(c.id);
                              setSugerenciasAbiertas(false);
                            }}
                          >
                            <strong>{c.nombre}</strong>
                            <span>{mostrarWhatsapp(c.whatsapp)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {clientes.length === 0 ? (
              <div className="vacio">
                <div className="vacio-icono">
                  <Users size={26} aria-hidden />
                </div>
                <h3>Aún no tienes clientes registrados</h3>
                <p>
                  Comparte tu QR en el mostrador. Cuando un cliente se registre desde el enlace público, aparecerá aquí
                  con su nombre, su WhatsApp y si acepta recibir promociones.
                </p>
              </div>
            ) : filtrados.length === 0 ? (
              <Alerta tipo="info">No encontramos clientes que coincidan con “{busqueda}”.</Alerta>
            ) : (
              <div className="lista">
                {filtrados.map((c) => {
                  const acepta = c.acepta_promociones && !c.fecha_baja;
                  return (
                    <div key={c.id} className="lista-item" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                      <div className="crecer" style={{ minWidth: 190 }}>
                        <div className="flex gap-8 envolver" style={{ alignItems: 'center' }}>
                          <button
                            type="button"
                            className={cx('estrella-cliente', c.destacado && 'activa')}
                            aria-pressed={Boolean(c.destacado)}
                            aria-label={c.destacado ? `Quitar destacado a ${c.nombre}` : `Destacar a ${c.nombre}`}
                            disabled={destacando === c.id}
                            onClick={() => destacar(c)}
                          >
                            <Star size={18} fill={c.destacado ? 'currentColor' : 'none'} aria-hidden />
                          </button>
                          <span className="lista-titulo">{c.nombre}</span>
                          {acepta ? (
                            <Badge tipo="ok">
                              <BellRing size={12} aria-hidden /> Acepta promociones
                            </Badge>
                          ) : (
                            <Badge tipo={c.fecha_baja ? 'alerta' : 'neutro'}>
                              <BellOff size={12} aria-hidden /> {c.fecha_baja ? 'Se dio de baja' : 'No acepta promociones'}
                            </Badge>
                          )}
                        </div>
                        <div className="lista-sub">
                          {mostrarWhatsapp(c.whatsapp)}
                          {c.creado_en ? ` · Registrado el ${fechaCorta(c.creado_en.slice(0, 10), true)}` : ''}
                        </div>
                        <div className="mas-pequeno texto-3">
                          {acepta && c.fecha_consentimiento
                            ? `Aceptó el ${fechaHoraBogota(c.fecha_consentimiento)}`
                            : c.fecha_baja
                              ? `Baja el ${fechaHoraBogota(c.fecha_baja)}`
                              : 'Sin consentimiento para promociones'}
                        </div>
                      </div>
                      <div className="derecha">
                          <Boton
                            variante={acepta ? 'peligro-suave' : 'secundario'}
                            tamano="sm"
                            icono={acepta ? UserRoundX : BellRing}
                            disabled={ocupado === c.id}
                            onClick={() => cambiarConsentimiento(c, !acepta)}
                          >
                            {acepta ? 'Dar de baja' : 'Reactivar'}
                          </Boton>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
