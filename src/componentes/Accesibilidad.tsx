import { Moon, Sun } from 'lucide-react';
import { ESCALAS, useAccesibilidad } from '../lib/accesibilidad';
import { cx } from './ui';

/**
 * Controles de accesibilidad: cambio entre modo claro y oscuro (contraste) y
 * zoom de texto con A− / A+ (con el porcentaje actual como botón de reinicio).
 *
 * `compacto` oculta el texto del tema y reduce los tamaños para la barra
 * lateral y la hoja "Más"; en el login se muestra completo.
 */
export function ControlesAccesibilidad({
  compacto = false,
  className,
}: {
  compacto?: boolean;
  className?: string;
}) {
  const { tema, escala, alternarTema, cambiarEscala, restablecerEscala } = useAccesibilidad();
  const oscuro = tema === 'oscuro';
  const indice = ESCALAS.indexOf(escala);
  const porcentaje = Math.round(escala * 100);
  const texto = oscuro ? 'Modo claro' : 'Modo oscuro';

  return (
    <div
      className={cx('accesibilidad', compacto && 'accesibilidad-compacta', className)}
      role="group"
      aria-label="Opciones de accesibilidad"
    >
      <button
        type="button"
        className="accesibilidad-tema"
        onClick={alternarTema}
        aria-pressed={oscuro}
        aria-label={texto}
        title={oscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      >
        {oscuro ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}
        <span className="accesibilidad-tema-texto">{texto}</span>
      </button>

      <div className="accesibilidad-zoom" role="group" aria-label="Tamaño del texto">
        <button
          type="button"
          className="accesibilidad-paso"
          onClick={() => cambiarEscala(-1)}
          disabled={indice <= 0}
          aria-label="Reducir tamaño del texto"
          title="Reducir tamaño del texto"
        >
          A−
        </button>
        <button
          type="button"
          className="accesibilidad-nivel"
          onClick={restablecerEscala}
          disabled={escala === 1}
          aria-label={`Tamaño del texto: ${porcentaje} %. Restablecer al 100 %`}
          title="Restablecer al 100 %"
        >
          {porcentaje} %
        </button>
        <button
          type="button"
          className="accesibilidad-paso"
          onClick={() => cambiarEscala(1)}
          disabled={indice >= ESCALAS.length - 1}
          aria-label="Aumentar tamaño del texto"
          title="Aumentar tamaño del texto"
        >
          A+
        </button>
      </div>

      <span className="sr-only" role="status" aria-live="polite">
        {`Tamaño del texto: ${porcentaje} %`}
      </span>
    </div>
  );
}
