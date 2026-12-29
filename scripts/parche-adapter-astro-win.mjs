// Parche local para Windows de @aws-amplifygen3/adapter-astro.
//
// Al generar el paquete de cómputo, el adaptador llama a `nodeFileTrace` de @vercel/nft con
// `base: "C:\\"` (la raíz de la unidad). En Windows eso hace que el rastreo consuma CPU sin
// terminar (en Linux, que es donde compila Amplify, la raíz "/" funciona bien). Usar la raíz
// del proyecto como base produce el mismo cierre de dependencias y termina en segundos.
// En Linux/macOS este script no hace nada.
import fs from 'node:fs';
import path from 'node:path';

if (process.platform === 'win32') {
  const archivo = path.join(
    'node_modules',
    '@aws-amplifygen3',
    'adapter-astro',
    'dist',
    'adapter',
    'compute_generator.js',
  );

  if (fs.existsSync(archivo)) {
    const original = fs.readFileSync(archivo, 'utf8');
    const antes = [
      'base: path.parse(this.appRoot).root,',
      'fileList = new Set([...result.fileList].map((f) => path.join(path.parse(this.appRoot).root, f)));',
    ];
    const despues = [
      'base: this.appRoot,',
      'fileList = new Set([...result.fileList].map((f) => path.join(this.appRoot, f)));',
    ];
    let parcheado = original;
    for (let i = 0; i < antes.length; i++) {
      if (parcheado.includes(despues[i])) continue;
      if (!parcheado.includes(antes[i])) {
        console.warn(`[parche-adapter-astro-win] No se encontró el fragmento esperado: ${antes[i]}`);
        continue;
      }
      parcheado = parcheado.replace(antes[i], despues[i]);
    }
    if (parcheado !== original) {
      fs.writeFileSync(archivo, parcheado, 'utf8');
      console.log('[parche-adapter-astro-win] Adaptador de Astro ajustado para compilar en Windows.');
    }
  }
}
