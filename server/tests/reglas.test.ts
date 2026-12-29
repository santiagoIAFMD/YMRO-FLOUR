import test from 'node:test';
import assert from 'node:assert/strict';
import { mantenimientoAplica } from '../src/services/cobro';
import { calcularCargoVariable } from '../src/services/utilidad';
import {
  normalizarWhatsapp,
  generarCuentaId,
  generarTokenBaja,
  generarCodigoPedido,
  generarPasswordTemporal,
} from '../src/lib/seguridad';
import {
  diaSemanaISO,
  diferenciaDias,
  esFechaISO,
  esHora,
  esPeriodo,
  finMes,
  hoyBogota,
  lunesDe,
  nombreMes,
  periodoDeInstante,
  sumarDias,
  sumarMeses,
} from '../src/lib/fechas';

test('mantenimiento: se cobra cada 4 meses contados desde el mes de alta (meses 4, 8, 12…)', () => {
  const alta = new Date('2026-01-10T15:00:00Z');
  assert.equal(mantenimientoAplica(alta, '2026-01'), false, 'mes de alta no cobra');
  assert.equal(mantenimientoAplica(alta, '2026-02'), false);
  assert.equal(mantenimientoAplica(alta, '2026-03'), false);
  assert.equal(mantenimientoAplica(alta, '2026-04'), false, 'mes 3 todavía no');
  assert.equal(mantenimientoAplica(alta, '2026-05'), true, 'mes 4 cobra');
  assert.equal(mantenimientoAplica(alta, '2026-06'), false);
  assert.equal(mantenimientoAplica(alta, '2026-08'), false);
  assert.equal(mantenimientoAplica(alta, '2026-09'), true, 'mes 8 cobra');
  assert.equal(mantenimientoAplica(alta, '2026-12'), false);
  assert.equal(mantenimientoAplica(alta, '2027-01'), true, 'mes 12 cobra');
  assert.equal(mantenimientoAplica(alta, '2025-12'), false, 'antes del alta no cobra');
});

test('mantenimiento: el mes de alta se mide en hora de Bogotá', () => {
  // 1 de febrero 2026, 01:00 UTC = 31 de enero 2026, 20:00 en Bogotá → alta en enero.
  const alta = new Date('2026-02-01T01:00:00Z');
  assert.equal(periodoDeInstante(alta), '2026-01');
  assert.equal(mantenimientoAplica(alta, '2026-05'), true, '4 meses desde enero');
  assert.equal(mantenimientoAplica(alta, '2026-04'), false);
});

test('cargo variable: 20 % de la utilidad positiva, con tope de $200.000 y redondeo al peso', () => {
  assert.equal(calcularCargoVariable(0, 20, 200000), 0, 'utilidad cero no cobra');
  assert.equal(calcularCargoVariable(-350000, 20, 200000), 0, 'utilidad negativa no cobra');
  assert.equal(calcularCargoVariable(100000, 20, 200000), 20000);
  assert.equal(calcularCargoVariable(411452.31, 20, 200000), 82290, 'redondea 82290.462 al peso');
  assert.equal(calcularCargoVariable(999999, 20, 200000), 200000, '999.999 → 199.999,8');
  assert.equal(calcularCargoVariable(1000000, 20, 200000), 200000, 'justo en el tope');
  assert.equal(calcularCargoVariable(5000000, 20, 200000), 200000, 'nunca supera el tope');
  assert.equal(calcularCargoVariable(1234567.89, 20, 200000), 200000);
});

test('normalizarWhatsapp: acepta celulares colombianos y rechaza basura', () => {
  assert.equal(normalizarWhatsapp('300 123 4567'), '573001234567');
  assert.equal(normalizarWhatsapp('3001234567'), '573001234567');
  assert.equal(normalizarWhatsapp('+57 300 123 4567'), '573001234567');
  assert.equal(normalizarWhatsapp('573001234567'), '573001234567');
  assert.throws(() => normalizarWhatsapp('12345'));
  assert.throws(() => normalizarWhatsapp(''));
  assert.throws(() => normalizarWhatsapp('3001234567abc'));
});

test('identificadores generados: formato seguro y sin ambigüedad', () => {
  for (let i = 0; i < 30; i++) {
    const cuenta = generarCuentaId();
    assert.match(cuenta, /^c_[0-9A-HJKMNP-TV-Z]{6}$/);
    assert.doesNotMatch(cuenta, /[ILOU]/);
  }
  const token = generarTokenBaja();
  assert.ok(token.length >= 24 && /^[A-Za-z0-9_-]+$/.test(token));
  const codigo = generarCodigoPedido();
  assert.match(codigo, /^P-[A-Z2-9]{4}$/);
});

test('contraseña temporal: siempre cumple la política de contraseñas', () => {
  for (let i = 0; i < 500; i++) {
    const password = generarPasswordTemporal();
    assert.ok(password.length >= 10, `demasiado corta: ${password}`);
    assert.match(password, /[A-Z]/);
    assert.match(password, /[a-z]/);
    assert.match(password, /[0-9]/);
    assert.match(password, /[^A-Za-z0-9]/);
  }
});

test('fechas de negocio: semana, días, periodos y validaciones', () => {
  // 28 de diciembre de 2026 es lunes.
  assert.equal(diaSemanaISO('2026-12-28'), 1);
  assert.equal(diaSemanaISO('2027-01-03'), 7);
  assert.equal(lunesDe('2026-12-28'), '2026-12-28');
  assert.equal(lunesDe('2027-01-03'), '2026-12-28');
  assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(diferenciaDias('2027-01-03', '2026-12-28'), 6);
  assert.equal(finMes('2026-02'), '2026-02-28');
  assert.equal(finMes('2028-02'), '2028-02-29');
  assert.equal(finMes('2026-12'), '2026-12-31');
  assert.equal(sumarMeses('2026-01-31', 1), '2026-02-28');
  assert.equal(nombreMes('2026-12').toLowerCase().includes('diciembre'), true);
  assert.equal(esFechaISO('2026-02-29'), false, '2026 no es bisiesto');
  assert.equal(esFechaISO('2028-02-29'), true);
  assert.equal(esFechaISO('28-12-2026'), false);
  assert.equal(esPeriodo('2026-12'), true);
  assert.equal(esPeriodo('2026-13'), false);
  assert.equal(esHora('07:30'), true);
  assert.equal(esHora('24:00'), false);
  assert.match(hoyBogota(new Date('2026-12-28T02:00:00Z')), /^2026-12-27$/, 'a las 9 p. m. de Bogotá aún es el día anterior');
});
