import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BellRing, CheckCircle2, Megaphone, Store } from 'lucide-react';
import { api, ApiError, mensajeError, urlPublicaPanaderia } from '../lib/api';
import { useTitulo } from '../lib/hooks';
import { Alerta, Boton, Campo, CajaQR, Cargando, cx } from '../componentes/ui';
import { LogoSimbolo } from '../componentes/Logo';

interface DatosPublicos {
  cuenta: { id: string; nombre: string; activa: boolean };
}

export function PaginaPublica() {
  const { cuentaId = '' } = useParams();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['publica', cuentaId],
    queryFn: () => api.get<DatosPublicos>(`/public/cuentas/${encodeURIComponent(cuentaId)}`),
    enabled: Boolean(cuentaId),
    retry: false,
  });

  useTitulo(data ? `${data.cuenta.nombre} · Promociones` : 'Promociones');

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
              <h2>{noExiste ? 'Esta panadería no está disponible por ahora' : 'No pudimos cargar la página'}</h2>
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
            <LogoSimbolo size={28} /> YMRO-FLOUR · Panadería de barrio
          </div>
          <h1>{data.cuenta.nombre}</h1>
          <p>Regístrate para recibir por WhatsApp nuestras promociones de sobrantes.</p>
        </div>
      </header>

      <main className="publico-contenido">
        <TabPromociones cuentaId={cuentaId} nombrePanaderia={data.cuenta.nombre} />

        <p className="publico-pie">
          Hecho con cariño para panaderías de barrio · YMRO-FLOUR
        </p>
      </main>
    </div>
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
          <div
            className="columna gap-8"
            style={{ alignItems: 'center', width: '100%', maxWidth: 360, marginTop: 4 }}
          >
            <span className="mas-pequeno texto-2">¿Quieres apartar productos para recoger?</span>
            <Link to={`/p/${cuentaId}`} className="btn btn-primario btn-bloque">
              Pide aquí para recoger
            </Link>
          </div>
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
          <span className="icono-circulo" style={{ background: 'var(--superficie)', boxShadow: 'var(--sombra)' }}>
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
