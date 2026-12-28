import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BellOff, CheckCircle2, Wheat, XCircle } from 'lucide-react';
import { api, ApiError, mensajeError } from '../lib/api';
import { useTitulo } from '../lib/hooks';
import { Alerta, Boton, Cargando } from '../componentes/ui';

interface DatosBaja {
  panaderia: string;
  ya_dado_de_baja: boolean;
}

export function PaginaBaja() {
  useTitulo('Baja de promociones');
  const { token = '' } = useParams();
  const [resultado, setResultado] = useState<{ mensaje: string; panaderia: string } | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['baja', token],
    queryFn: () => api.get<DatosBaja>(`/public/baja/${encodeURIComponent(token)}`),
    enabled: Boolean(token),
    retry: false,
  });

  const darDeBaja = async () => {
    setErrorAccion(null);
    setEnviando(true);
    try {
      const r = await api.post<{ mensaje: string; panaderia: string }>(`/public/baja/${encodeURIComponent(token)}`, {});
      setResultado(r);
    } catch (err) {
      setErrorAccion(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  const noValido = error instanceof ApiError && error.status === 404;

  return (
    <div className="baja-envoltura">
      <Link to="/" className="flex gap-8" style={{ textDecoration: 'none', marginBottom: 6 }}>
        <span className="marca-icono" style={{ width: 36, height: 36, borderRadius: 11 }}>
          <Wheat size={20} aria-hidden />
        </span>
        <span className="marca-texto">
          <span className="marca-nombre" style={{ fontSize: '1.05rem' }}>
            YMRO-FLOUR
          </span>
          <span className="marca-sub" style={{ color: 'var(--tinta-3)' }}>
            Panadería de barrio
          </span>
        </span>
      </Link>

      <div className="tarjeta baja-caja">
        {isLoading ? (
          <Cargando texto="Revisando tu enlace…" />
        ) : noValido ? (
          <>
            <div className="baja-icono">
              <XCircle size={34} aria-hidden />
            </div>
            <h1>Este enlace ya no es válido</h1>
            <p className="texto-2">Puede que hayas copiado el enlace incompleto. Ábrelo directamente desde el mensaje de WhatsApp.</p>
          </>
        ) : error || !data ? (
          <>
            <div className="baja-icono">
              <XCircle size={34} aria-hidden />
            </div>
            <h1>No pudimos revisar tu enlace</h1>
            <p className="texto-2">{mensajeError(error)}</p>
          </>
        ) : resultado || data.ya_dado_de_baja ? (
          <>
            <div className="baja-icono verde">
              <CheckCircle2 size={34} aria-hidden />
            </div>
            <h1>Ya estás dado de baja</h1>
            <p className="texto-2">
              {resultado?.mensaje ?? `No volverás a recibir promociones de ${data.panaderia}.`}
            </p>
            <p className="mas-pequeno texto-3">
              Si algún día quieres volver a recibirlas, pídeselo al panadero o regístrate de nuevo en la página de la
              panadería.
            </p>
          </>
        ) : (
          <>
            <div className="baja-icono">
              <BellOff size={34} aria-hidden />
            </div>
            <h1>¿Dejar de recibir promociones?</h1>
            <p className="texto-2">
              Confirmas que no quieres recibir más mensajes de promociones de <strong>{data.panaderia}</strong>. No afecta
              tus pedidos ni ninguna otra cosa.
            </p>
            {errorAccion && <Alerta tipo="error">{errorAccion}</Alerta>}
            <div className="columna gap-8" style={{ width: '100%', maxWidth: 320 }}>
              <Boton variante="primario" tamano="lg" bloque cargando={enviando} icono={BellOff} onClick={darDeBaja}>
                Sí, darme de baja
              </Boton>
              <span className="mas-pequeno texto-3">Un solo clic. No tienes que escribir ni responder nada más.</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
