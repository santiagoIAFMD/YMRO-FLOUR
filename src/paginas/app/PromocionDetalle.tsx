import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ClipboardCopy,
  Info,
  Megaphone,
  MessageCircle,
  Phone,
  Save,
  Users,
} from 'lucide-react';
import { api, mensajeError, urlBaja, urlPedidosPanaderia } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fechaHoraBogota } from '../../lib/fechas';
import { copiarTexto, useTitulo } from '../../lib/hooks';
import { enlaceWhatsapp, pesos, mostrarWhatsapp } from '../../lib/formato';
import type { ConfigCuenta, DetalleCampana } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  Boton,
  Cargando,
  ErrorCaja,
  Kpi,
  Truco,
  cx,
} from '../../componentes/ui';
import { BarraProgreso } from '../../componentes/ui';
import { useToast } from '../../componentes/Toast';

export function PaginaPromocionDetalle() {
  useTitulo('Detalle de campaña');
  const { id = '' } = useParams();
  const consulta = useQuery({
    queryKey: ['campana', id],
    queryFn: () => api.get<DetalleCampana>(`/app/campanas/${id}`),
    enabled: Boolean(id),
  });

  return (
    <div className="pagina">
      <Link to="/app/promociones" className="migas">
        <ArrowLeft size={16} aria-hidden /> Volver a promociones
      </Link>

      {consulta.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Cargando la campaña…" />
        </div>
      ) : consulta.error || !consulta.data ? (
        <ErrorCaja error={consulta.error} onReintentar={() => consulta.refetch()} />
      ) : (
        <ContenidoCampana data={consulta.data} />
      )}
    </div>
  );
}

function ContenidoCampana({ data }: { data: DetalleCampana }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { usuario } = useAuth();
  const config = useQuery({
    queryKey: ['config'],
    queryFn: () => api.get<{ config: ConfigCuenta }>('/app/config'),
  });
  const { campana, destinatarios, costo_unitario: costo, utilidad_sobrante } = data;
  const [unidades, setUnidades] = useState(String(campana.unidades_vendidas));
  const [guardandoUnidades, setGuardandoUnidades] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const nUnidades = Math.max(0, Math.min(campana.unidades_ofrecidas, Math.floor(Number(unidades) || 0)));
  const utilidadViva = nUnidades * (campana.precio_promocional_unidad - costo);
  const progreso = data.total_destinatarios > 0 ? (data.enviados / data.total_destinatarios) * 100 : 0;
  const todosEnviados = data.total_destinatarios > 0 && data.enviados === data.total_destinatarios;
  const cuentaId = usuario?.cuenta?.id ?? '';
  const pedidosActivos = Boolean(
    config.data?.config.pedidos_remotos_activo && config.data?.config.whatsapp_pedidos,
  );
  const enlacePedidos = cuentaId ? urlPedidosPanaderia(cuentaId) : '';

  const mensajePara = (d: (typeof destinatarios)[number]) => {
    const partes = [campana.texto];
    if (pedidosActivos && enlacePedidos) {
      partes.push(`¿Quieres apartar productos para recoger? Pide aquí: ${enlacePedidos}`);
    }
    partes.push(`Para no recibir más promociones, entra aquí: ${urlBaja(d.token_baja)}`);
    return partes.join('\n\n');
  };

  const guardarUnidades = async () => {
    if (!Number.isInteger(Number(unidades)) || Number(unidades) < 0) {
      toast.error('Escribe un número entero de unidades vendidas.');
      return;
    }
    if (Number(unidades) > campana.unidades_ofrecidas) {
      toast.error(`No puedes vender más de las ${campana.unidades_ofrecidas} unidades ofrecidas.`);
      return;
    }
    setGuardandoUnidades(true);
    try {
      const r = await api.patch<DetalleCampana>(`/app/campanas/${campana.id}`, {
        unidades_vendidas: Number(unidades),
      });
      qc.setQueryData(['campana', campana.id], r);
      await qc.invalidateQueries({ queryKey: ['campanas'] });
      toast.exito(
        Number(unidades) > 0
          ? `Registraste ${unidades} unidad(es) vendidas. Utilidad del sobrante: ${pesos(r.utilidad_sobrante)}.`
          : 'Unidades vendidas actualizadas en cero.',
      );
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setGuardandoUnidades(false);
    }
  };

  const marcarEnviado = async (destId: string, yaEnviado: boolean) => {
    setOcupado(destId);
    try {
      await api.patch(`/app/campanas/${campana.id}/destinatarios/${destId}`, { ya_enviado: yaEnviado });
      await qc.invalidateQueries({ queryKey: ['campana', campana.id] });
      await qc.invalidateQueries({ queryKey: ['campanas'] });
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setOcupado(null);
    }
  };

  return (
    <>
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Campaña de sobrantes</span>
          <h1>{campana.producto_nombre}</h1>
          <p className="cabecera-pagina-sub">
            {campana.creado_en ? `Creada el ${fechaHoraBogota(campana.creado_en)}. ` : ''}Envía cada mensaje por WhatsApp y marca “Ya envié”.
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          <Badge tipo={todosEnviados ? 'ok' : 'marca'}>
            {data.enviados} de {data.total_destinatarios} enviados
          </Badge>
        </div>
      </header>

      {data.aviso_muchos_chats && (
        <Alerta tipo="aviso">
          <strong>Son {data.total_destinatarios} chats (más de 10).</strong> Enviar el mismo mensaje a muchas personas
          puede hacer que WhatsApp lo marque como spam. Prioriza a los clientes más fieles o divide el envío en varios
          días.
        </Alerta>
      )}

      {data.campanas_hoy > data.limite_campanas_dia && (
        <Alerta tipo="aviso">
          Hoy llevas {data.campanas_hoy} campaña(s) y el límite recomendado es {data.limite_campanas_dia}. Si puedes,
          deja las demás para otro día.
        </Alerta>
      )}

      <section className="grid grid-kpi">
        <Kpi
          etiqueta="Oferta"
          valor={`${campana.cantidad_por_paquete} × ${pesos(campana.precio_paquete)}`}
          pie={`${pesos(campana.precio_promocional_unidad)} por unidad · ${campana.cupos} cupo(s)`}
          tono="marca"
        />
        <Kpi
          etiqueta="Unidades ofrecidas"
          valor={campana.unidades_ofrecidas}
          pie={`Vendidas: ${campana.unidades_vendidas}`}
        />
        <Kpi etiqueta="Costo unitario" valor={pesos(costo)} pie="Al momento de la campaña" />
        <Kpi
          etiqueta="Utilidad del sobrante"
          valor={pesos(utilidad_sobrante)}
          tono={utilidad_sobrante < 0 ? 'rojo' : 'verde'}
          pie={`${campana.unidades_vendidas} × (${pesos(campana.precio_promocional_unidad)} − ${pesos(costo)})`}
        />
      </section>

      <section className="grid grid-13">
        {/* ===== Mensaje ===== */}
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <MessageCircle size={19} aria-hidden /> Mensaje de la campaña
            </h3>
            <Boton
              variante="secundario"
              tamano="sm"
              icono={ClipboardCopy}
              onClick={async () => {
                const ok = await copiarTexto(campana.texto);
                if (ok) toast.exito('Mensaje copiado.');
                else toast.error('No pudimos copiar el mensaje.');
              }}
            >
              Copiar texto
            </Boton>
          </div>
          <div className="mensaje-previa">{campana.texto}</div>
          <p className="mas-pequeno texto-2 mt-8">
            A cada mensaje se le agrega automáticamente un enlace personal para darse de baja (<code>/baja/…</code>,
            distinto para cada cliente).
            {pedidosActivos ? (
              <>
                {' '}
                Antes de ese enlace también se agrega tu enlace de pedidos para recoger (<code>/p/…</code>), para que
                quien quiera apartar productos lo haga por ahí.
              </>
            ) : (
              <>
                {' '}
                Si activas los pedidos por enlace en <Link to="/app/ajustes">Ajustes</Link>, también se agregará tu
                enlace de pedidos para recoger antes del enlace de baja.
              </>
            )}
          </p>
          <Alerta tipo="info" icono={Info}>
            La aplicación no envía mensajes automáticamente. Al pulsar “Enviar por WhatsApp” se abre tu WhatsApp con el
            texto listo; tú decides si lo envías y luego marcas “Ya envié”.
          </Alerta>
        </div>

        {/* ===== Registro de ventas ===== */}
        <div className="columna gap-16">
          <div className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>
                <CheckCheck size={19} aria-hidden /> ¿Cuántas unidades vendiste?
              </h3>
            </div>
            <p className="mas-pequeno texto-2" style={{ marginBottom: 10 }}>
              Anota las unidades que efectivamente vendiste con esta promoción. Solo las vendidas cuentan para la
              utilidad atribuible del mes.
            </p>
            <div className="flex gap-8 envolver" style={{ alignItems: 'flex-end' }}>
              <div className="crecer" style={{ minWidth: 140 }}>
                <label className="campo-etiqueta" htmlFor="camp-vendidas">
                  Unidades vendidas (máximo {campana.unidades_ofrecidas})
                </label>
                <input
                  id="camp-vendidas"
                  className="control"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={campana.unidades_ofrecidas}
                  step={1}
                  value={unidades}
                  onChange={(e) => setUnidades(e.target.value)}
                />
              </div>
              <Boton
                variante="primario"
                icono={Save}
                cargando={guardandoUnidades}
                onClick={guardarUnidades}
                disabled={Number(unidades) === campana.unidades_vendidas}
              >
                Guardar vendidas
              </Boton>
            </div>
            <div
              className="flex entre envolver mt-12"
              style={{
                background: 'var(--superficie-2)',
                border: '1px solid var(--borde)',
                borderRadius: 12,
                padding: '10px 12px',
                gap: 8,
              }}
            >
              <span className="mas-pequeno texto-2">Utilidad con las unidades escritas arriba</span>
              <strong className={cx('cifra', utilidadViva < 0 ? 'texto-rojo' : 'texto-verde')} style={{ fontSize: '1.15rem' }}>
                {pesos(utilidadViva)}
              </strong>
            </div>
            {costo <= 0 && (
              <Alerta tipo="aviso" className="mt-12">
                El producto no tiene costo de receta (costo $ 0), así que la utilidad se calcula como si no costara
                producirlo. Actualiza la receta en Costos y precios para un cálculo confiable.
              </Alerta>
            )}
          </div>

          <div className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>
                <Megaphone size={19} aria-hidden /> Oferta publicada
              </h3>
            </div>
            <div className="lista">
              <div className="lista-item" style={{ padding: '0 0 8px' }}>
                <span className="texto-2">Paquete</span>
                <strong>
                  {campana.cantidad_por_paquete} unidad(es) por {pesos(campana.precio_paquete)}
                </strong>
              </div>
              <div className="lista-item" style={{ padding: '8px 0' }}>
                <span className="texto-2">Precio por unidad</span>
                <strong>{pesos(campana.precio_promocional_unidad)}</strong>
              </div>
              <div className="lista-item" style={{ padding: '8px 0' }}>
                <span className="texto-2">Cupos ofrecidos</span>
                <strong>{campana.cupos}</strong>
              </div>
              <div className="lista-item" style={{ padding: '8px 0 0' }}>
                <span className="texto-2">Destinatarios</span>
                <strong>{data.total_destinatarios}</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== Destinatarios ===== */}
      <section className="tarjeta">
        <div className="tarjeta-cabecera" style={{ alignItems: 'flex-start' }}>
          <div>
            <h3>
              <Users size={19} aria-hidden /> Envío por WhatsApp, uno a uno
            </h3>
            <p className="mas-pequeno texto-2" style={{ marginTop: 4 }}>
              Abre el chat con el mensaje listo en WhatsApp, envíalo y vuelve para marcar “Ya envié”. Así sabes a quién
              ya le escribiste.
            </p>
          </div>
          <Badge tipo={todosEnviados ? 'ok' : 'aviso'}>
            {data.enviados} / {data.total_destinatarios} enviados
          </Badge>
        </div>

        <div className="mt-8 mb-0" style={{ marginBottom: 14 }}>
          <BarraProgreso valor={progreso} verde={todosEnviados} />
        </div>

        {destinatarios.length === 0 ? (
          <Alerta tipo="aviso">Esta campaña no tiene destinatarios.</Alerta>
        ) : (
          <div>
            {destinatarios.map((d) => {
              const mensaje = mensajePara(d);
              return (
                <div key={d.id} className={cx('destinatario', d.ya_enviado && 'enviado')}>
                  <div className="destinatario-info">
                    <div className={cx('icono-circulo', d.ya_enviado && 'verde')}>
                      {d.ya_enviado ? <Check size={18} aria-hidden /> : <Phone size={18} aria-hidden />}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div className="lista-titulo">{d.cliente_nombre}</div>
                      <div className="lista-sub">
                        {mostrarWhatsapp(d.whatsapp)}
                        {d.ya_enviado && d.enviado_en ? ` · Marcado como enviado el ${fechaHoraBogota(d.enviado_en)}` : ''}
                      </div>
                      <details style={{ marginTop: 6 }}>
                        <summary className="mas-pequeno texto-marca" style={{ cursor: 'pointer', fontWeight: 600 }}>
                          Ver mensaje completo
                        </summary>
                        <div className="mensaje-previa" style={{ marginTop: 6, fontSize: '0.84rem' }}>
                          {mensaje}
                        </div>
                      </details>
                    </div>
                  </div>
                  <div className="destinatario-acciones">
                    <a
                      className={cx('btn btn-sm', d.ya_enviado ? 'btn-secundario' : 'btn-primario')}
                      href={enlaceWhatsapp(d.whatsapp, mensaje)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => {
                        // No se marca automáticamente: el dueño confirma después de enviar.
                      }}
                    >
                      <MessageCircle size={15} aria-hidden /> Enviar por WhatsApp
                    </a>
                    <Boton
                      variante={d.ya_enviado ? 'fantasma' : 'secundario'}
                      tamano="sm"
                      icono={d.ya_enviado ? undefined : Check}
                      cargando={ocupado === d.id}
                      onClick={() => marcarEnviado(d.id, !d.ya_enviado)}
                    >
                      {d.ya_enviado ? 'Quitar “Ya envié”' : 'Ya envié'}
                    </Boton>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <Truco>
        <strong>Recuerda:</strong> escribe solo a quienes aceptaron promociones. Si alguien te pide no recibir más
        mensajes, no lo borres de la lista: el enlace de baja o el botón “Dar de baja” en Clientes lo saca de las
        próximas campañas y deja registro.
      </Truco>
    </>
  );
}
