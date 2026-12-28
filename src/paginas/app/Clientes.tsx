import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellOff,
  BellRing,
  QrCode,
  Search,
  ShieldCheck,
  UserRoundX,
  Users,
} from 'lucide-react';
import { api, mensajeError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useTitulo } from '../../lib/hooks';
import { fechaCorta, fechaHoraBogota } from '../../lib/fechas';
import { mostrarWhatsapp } from '../../lib/formato';
import type { Cliente } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  Boton,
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

export function PaginaClientes() {
  useTitulo('Clientes y QR');
  const { usuario } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const confirmar = useConfirmar();
  const [busqueda, setBusqueda] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const esDueno = usuario?.rol === 'dueno';

  const consulta = useQuery({
    queryKey: ['clientes'],
    queryFn: () => api.get<RespuestaClientes>('/app/clientes'),
  });

  const clientes = consulta.data?.clientes ?? [];
  const stats = consulta.data?.stats;

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return clientes;
    return clientes.filter(
      (c) => c.nombre.toLowerCase().includes(q) || c.whatsapp.includes(q.replace(/\D/g, '')),
    );
  }, [clientes, busqueda]);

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

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Día a día</span>
          <h1>Clientes y QR</h1>
          <p className="cabecera-pagina-sub">
            Aquí ves a los vecinos que se registraron desde tu enlace público, quiénes aceptan promociones y tu código QR
            para imprimir en el mostrador.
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
            <Kpi etiqueta="Dados de baja" valor={stats.bajas} icono={BellOff} />
          </section>

          <section className="grid grid-13">
            <div className="tarjeta">
              <div className="tarjeta-cabecera">
                <h3>
                  <QrCode size={19} aria-hidden /> Tu QR y enlace público
                </h3>
              </div>
              <TarjetaQR cuentaId={cuentaId} nombre={nombreCuenta} />
              <div className="tarjeta-pie">
                Tus clientes escanean el QR o abren el enlace, hacen su pedido para recoger y, si quieren, se registran
                para recibir promociones. Desde aquí solo se ve el nombre de tu panadería y tus productos activos con su
                precio.
              </div>
            </div>

            <div className="columna gap-16">
              <Truco>
                <strong>Imprime el QR y pégalo en la caja.</strong> Cada cliente que lo escanee puede hacer un pedido
                para recoger y decidir si quiere recibir tus promociones por WhatsApp. Tú decides a quién le escribes;
                la aplicación nunca envía mensajes sola.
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
                  <Users size={19} aria-hidden /> Clientes del barrio
                </h3>
                <p className="mas-pequeno texto-2" style={{ marginTop: 4 }}>
                  {clientes.length === 0
                    ? 'Todavía no hay clientes registrados.'
                    : `${clientes.length} cliente(s) en tu lista.`}
                </p>
              </div>
              {clientes.length > 0 && (
                <div style={{ position: 'relative', minWidth: 200, flex: '0 1 280px' }}>
                  <Search
                    size={16}
                    aria-hidden
                    style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--tinta-3)' }}
                  />
                  <input
                    className="control"
                    style={{ paddingLeft: 36 }}
                    placeholder="Buscar por nombre o celular"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    aria-label="Buscar cliente"
                  />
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
                          <span className="lista-titulo">{c.nombre}</span>
                          {acepta ? (
                            <Badge tipo="ok">
                              <BellRing size={12} aria-hidden /> Acepta promociones
                            </Badge>
                          ) : (
                            <Badge tipo="neutro">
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
                              ? `Baja el ${fechaHoraBogota(c.fecha_baja)}${esDueno ? '' : ' · Solo el dueño puede reactivarlo'}`
                              : 'Sin consentimiento para promociones'}
                        </div>
                      </div>
                      {esDueno && (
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
                      )}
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
