import { Router } from 'express';
import type { BaseDatos } from '../../db/tipos';
import { rutasAuditoria } from './auditoria';
import { rutasB2B } from './b2b';
import { rutasCaja } from './caja';
import { rutasCampanas } from './campanas';
import { rutasClientes } from './clientes';
import { rutasConfig } from './config';
import { rutasEncargos } from './encargos';
import { rutasEquipo } from './equipo';
import { rutasFinanzas } from './finanzas';
import { rutasInicio } from './inicio';
import { rutasMeta } from './meta';
import { rutasPedidos } from './pedidos';
import { rutasProductos } from './productos';

export function rutasApp(db: BaseDatos): Router {
  const router = Router();
  router.use(rutasInicio(db));
  router.use(rutasProductos(db));
  router.use(rutasCaja(db));
  router.use(rutasClientes(db));
  router.use(rutasCampanas(db));
  router.use(rutasPedidos(db));
  router.use(rutasEncargos(db));
  router.use(rutasB2B(db));
  router.use(rutasMeta(db));
  router.use(rutasFinanzas(db));
  router.use(rutasEquipo(db));
  router.use(rutasAuditoria(db));
  router.use(rutasConfig(db));
  return router;
}
