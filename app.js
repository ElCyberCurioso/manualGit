/* ==========================================================================
   MANUAL GIT · app.js
   --------------------------------------------------------------------------
   Un único script clásico (sin módulos ES) para que la página funcione tanto
   en GitHub Pages como haciendo doble clic en index.html: los navegadores
   bloquean `import` cuando la página se abre con file://.

   Índice del archivo
     1. Utilidades             Colores ANSI, errores, analizador de opciones
     2. Texto                  Diff, fusión a tres bandas y patrones gitignore
     3. Simulador              Sistema de archivos, shell y modelo de Git
     4. Comandos de Git        Un método por cada subcomando
     5. Retos                  Escenarios, objetivos, pistas y soluciones
     6. Grafo                  Dibujo SVG de commits, ramas y zonas
     7. Terminal               Consola interactiva y editor de texto
     8. Simuladores visuales   Pull request, merge request y CI/CD
     9. Chuleta                Datos y buscador
    10. Aplicación             Navegación, progreso, tema y arranque
   ========================================================================== */
'use strict';

/* ==========================================================================
   1. UTILIDADES
   ========================================================================== */

/** Colorea texto con códigos ANSI; la terminal los traduce a clases CSS. */
const Color = {
  rojo: (t) => `\x1b[31m${t}\x1b[0m`,
  verde: (t) => `\x1b[32m${t}\x1b[0m`,
  amarillo: (t) => `\x1b[33m${t}\x1b[0m`,
  azul: (t) => `\x1b[34m${t}\x1b[0m`,
  magenta: (t) => `\x1b[35m${t}\x1b[0m`,
  cian: (t) => `\x1b[36m${t}\x1b[0m`,
  negrita: (t) => `\x1b[1m${t}\x1b[0m`,
  tenue: (t) => `\x1b[2m${t}\x1b[0m`,
  quitar: (t) => t.replace(/\x1b\[\d+m/g, ''),
};

/** Error esperado de un comando: su mensaje se muestra tal cual en la consola. */
class Fallo extends Error {
  constructor(mensaje, codigo = 1) {
    super(mensaje);
    this.codigo = codigo;
  }
}

/** Escapa texto para insertarlo en HTML sin riesgo de inyección. */
const escaparHtml = (t) =>
  String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Devuelve "1 archivo" o "3 archivos". */
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** Quita tildes y pasa a minúsculas, para búsquedas tolerantes. */
const normalizar = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Hash de 40 caracteres hexadecimales. No es criptográfico: imita la forma de un SHA-1. */
function hashFalso(texto) {
  let resultado = '';
  for (let semilla = 1; semilla <= 4; semilla++) {
    let a = 0xdeadbeef ^ (semilla * 7919);
    let b = 0x41c6ce57 ^ (semilla * 104729);
    for (let i = 0; i < texto.length; i++) {
      const c = texto.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    resultado += (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
  }
  return resultado.slice(0, 40);
}

/** Distancia de edición, para sugerir "quizá quisiste decir…". */
function distancia(a, b) {
  const fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previo = fila[0];
    fila[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const guardado = fila[j];
      fila[j] = Math.min(fila[j] + 1, fila[j - 1] + 1, previo + (a[i - 1] === b[j - 1] ? 0 : 1));
      previo = guardado;
    }
  }
  return fila[b.length];
}

/**
 * Analiza los argumentos de un comando.
 * `esquema` asocia cada opción (sin guiones) con un nombre canónico:
 *   { m: 'mensaje=', message: 'mensaje=', a: 'todo' }
 * Sufijo '='  → la opción lleva valor obligatorio.
 * Sufijo '=?' → el valor es opcional y solo se acepta con la forma --opcion=valor.
 */
function analizar(args, esquema, comando) {
  const o = { resto: [], tras: null };
  const anotar = (def, valor) => {
    const nombre = def.replace(/=\??$/, '');
    if (def.endsWith('=')) (o[nombre] = o[nombre] || []).push(valor);
    else o[nombre] = valor === undefined ? true : valor;
  };
  const desconocida = (op) => {
    throw new Fallo(
      `error: opción desconocida \`${op}'\nayuda: escribe "git help ${comando}" para ver qué admite este simulador`,
      129
    );
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') {
      o.tras = args.slice(i + 1);
      break;
    }
    if (a.startsWith('--') && a.length > 2) {
      const igual = a.indexOf('=');
      const nombre = igual > 0 ? a.slice(2, igual) : a.slice(2);
      const def = Object.hasOwn(esquema, nombre) ? esquema[nombre] : null;
      if (!def) desconocida(a);
      if (def.endsWith('=')) {
        const valor = igual > 0 ? a.slice(igual + 1) : args[++i];
        if (valor === undefined) throw new Fallo(`error: la opción \`${nombre}' necesita un valor`, 129);
        anotar(def, valor);
      } else anotar(def, igual > 0 ? a.slice(igual + 1) : undefined);
    } else if (a.startsWith('-') && a.length > 1) {
      if (/^-\d+$/.test(a) && esquema['#']) {
        o[esquema['#']] = Number(a.slice(1));
        continue;
      }
      // Opciones cortas, que pueden ir agrupadas: -am "mensaje"
      for (let j = 1; j < a.length; j++) {
        const def = Object.hasOwn(esquema, a[j]) ? esquema[a[j]] : null;
        if (!def) desconocida(`-${a[j]}`);
        if (def.endsWith('=')) {
          const valor = j + 1 < a.length ? a.slice(j + 1) : args[++i];
          if (valor === undefined) throw new Fallo(`error: la opción \`${a[j]}' necesita un valor`, 129);
          anotar(def, valor);
          break;
        }
        anotar(def);
      }
    } else o.resto.push(a);
  }
  return o;
}

/* ==========================================================================
   2. TEXTO: diff, fusión a tres bandas y patrones de .gitignore
   ========================================================================== */
const Texto = (() => {
  /** Divide un texto en líneas ignorando el salto final. */
  function lineas(texto) {
    if (!texto) return [];
    const l = texto.split('\n');
    if (l[l.length - 1] === '') l.pop();
    return l;
  }

  /** Parejas [i, j] de la subsecuencia común más larga entre dos listas. */
  function comunes(a, b) {
    const n = a.length;
    const m = b.length;
    const t = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    const parejas = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) parejas.push([i++, j++]);
      else if (t[i + 1][j] >= t[i][j + 1]) i++;
      else j++;
    }
    return parejas;
  }

  /** Lista de operaciones {t: ' ' | '-' | '+', l, i, j} que convierten `a` en `b`. */
  function operaciones(textoA, textoB) {
    const a = lineas(textoA);
    const b = lineas(textoB);
    const ops = [];
    let i = 0;
    let j = 0;
    const vaciarHasta = (hi, hj) => {
      while (i < hi) ops.push({ t: '-', l: a[i], i: i++, j });
      while (j < hj) ops.push({ t: '+', l: b[j], i, j: j++ });
    };
    for (const [pi, pj] of comunes(a, b)) {
      vaciarHasta(pi, pj);
      ops.push({ t: ' ', l: a[pi], i: i++, j: j++ });
    }
    vaciarHasta(a.length, b.length);
    return ops;
  }

  /** Agrupa las operaciones en fragmentos (hunks) con tres líneas de contexto. */
  function fragmentos(textoA, textoB, contexto = 3) {
    const ops = operaciones(textoA, textoB);
    const cambios = ops.map((o, k) => (o.t === ' ' ? -1 : k)).filter((k) => k >= 0);
    const grupos = [];
    for (const k of cambios) {
      const desde = Math.max(0, k - contexto);
      const hasta = Math.min(ops.length - 1, k + contexto);
      const ultimo = grupos[grupos.length - 1];
      if (ultimo && desde <= ultimo[1] + 1) ultimo[1] = hasta;
      else grupos.push([desde, hasta]);
    }
    return grupos.map(([desde, hasta]) => {
      const trozo = ops.slice(desde, hasta + 1);
      const enA = trozo.filter((o) => o.t !== '+').length;
      const enB = trozo.filter((o) => o.t !== '-').length;
      const inicioA = enA ? trozo[0].i + 1 : trozo[0].i;
      const inicioB = enB ? trozo[0].j + 1 : trozo[0].j;
      const rango = (inicio, n) => (n === 1 ? `${inicio}` : `${inicio},${n}`);
      return { cabecera: `@@ -${rango(inicioA, enA)} +${rango(inicioB, enB)} @@`, ops: trozo };
    });
  }

  /** Cuenta líneas añadidas y eliminadas. */
  function contar(textoA, textoB) {
    const ops = operaciones(textoA, textoB);
    return { mas: ops.filter((o) => o.t === '+').length, menos: ops.filter((o) => o.t === '-').length };
  }

  /**
   * Fusión a tres bandas (algoritmo diff3 por líneas). Si ambos lados cambian
   * el mismo bloque de forma distinta, inserta los marcadores de conflicto.
   */
  function fusionar(textoBase, textoA, textoB, nombreA, nombreB) {
    const base = lineas(textoBase);
    const a = lineas(textoA);
    const b = lineas(textoB);
    const enA = new Map(comunes(base, a));
    const enB = new Map(comunes(base, b));
    const salida = [];
    let conflicto = false;
    let i = 0;
    let ia = 0;
    let ib = 0;
    const iguales = (x, y) => x.length === y.length && x.every((l, k) => l === y[k]);
    const cerrarBloque = (k, ka, kb) => {
      const trozoBase = base.slice(i, k);
      const trozoA = a.slice(ia, ka);
      const trozoB = b.slice(ib, kb);
      if (iguales(trozoA, trozoBase)) salida.push(...trozoB);
      else if (iguales(trozoB, trozoBase) || iguales(trozoA, trozoB)) salida.push(...trozoA);
      else {
        conflicto = true;
        salida.push(`<<<<<<< ${nombreA}`, ...trozoA, '=======', ...trozoB, `>>>>>>> ${nombreB}`);
      }
    };
    for (let k = 0; k < base.length; k++) {
      if (!enA.has(k) || !enB.has(k)) continue;
      cerrarBloque(k, enA.get(k), enB.get(k));
      salida.push(base[k]);
      i = k + 1;
      ia = enA.get(k) + 1;
      ib = enB.get(k) + 1;
    }
    cerrarBloque(base.length, a.length, b.length);
    return { texto: salida.length ? salida.join('\n') + '\n' : '', conflicto };
  }

  /** Convierte un patrón de .gitignore / .gitattributes en una expresión regular. */
  function patron(p) {
    let cuerpo = p.trim();
    const soloCarpeta = cuerpo.endsWith('/');
    if (soloCarpeta) cuerpo = cuerpo.slice(0, -1);
    const anclado = cuerpo.includes('/');
    if (cuerpo.startsWith('/')) cuerpo = cuerpo.slice(1);
    let re = '';
    for (let i = 0; i < cuerpo.length; i++) {
      if (cuerpo.startsWith('**/', i)) {
        re += '(?:.*/)?';
        i += 2;
      } else if (cuerpo.startsWith('**', i)) {
        re += '.*';
        i += 1;
      } else if (cuerpo[i] === '*') re += '[^/]*';
      else if (cuerpo[i] === '?') re += '[^/]';
      else re += cuerpo[i].replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
    return new RegExp(`^${anclado ? '' : '(?:.*/)?'}${re}${soloCarpeta ? '/.*' : '(?:/.*)?'}$`);
  }

  /** ¿La ruta queda excluida por el contenido de un .gitignore? Manda la última regla. */
  function ignorada(ruta, gitignore) {
    let excluida = false;
    for (const linea of lineas(gitignore || '')) {
      const regla = linea.trim();
      if (!regla || regla.startsWith('#')) continue;
      const negada = regla.startsWith('!');
      if (patron(negada ? regla.slice(1) : regla).test(ruta)) excluida = !negada;
    }
    return excluida;
  }

  return { lineas, comunes, operaciones, fragmentos, contar, fusionar, patron, ignorada };
})();

/* ==========================================================================
   3. SIMULADOR: sistema de archivos virtual, shell y modelo de Git
   ==========================================================================
   Modelo de datos
     archivos   Map ruta absoluta → contenido            (el "disco")
     objetos    Map id → commit                          (commits inmutables)
     arboles    Map ruta raíz → árbol de trabajo {raiz, repo, head, indice…}
     remotos    Map URL → repositorio remoto {ramas, etiquetas, principal…}
   Cada commit guarda una instantánea completa: { ruta: contenido }.
   ========================================================================== */
const HOGAR = '/home/dev';

class Simulador {
  constructor() {
    this.archivos = new Map();
    this.carpetas = new Set([HOGAR]);
    this.cwd = HOGAR;
    this.objetos = new Map();
    this.arboles = new Map();
    this.remotos = new Map();
    this.configGlobal = {
      'user.name': 'Dev Aprendiz',
      'user.email': 'dev@ejemplo.com',
      'init.defaultbranch': 'main',
    };
    this.usos = []; // órdenes ejecutadas: [{texto, codigo}]
    this.pruebas = null; // función que simula `npm test` en algunos retos
    this.secuencia = 0;
    this.reloj = Date.UTC(2026, 0, 12, 8, 0, 0);
  }

  /* ---------- Sistema de archivos ---------- */

  /** Convierte una ruta escrita por el usuario en absoluta. */
  abs(ruta, desde = this.cwd) {
    let r = ruta;
    if (r === '~' || r.startsWith('~/')) r = HOGAR + r.slice(1);
    else if (!r.startsWith('/')) r = `${desde}/${r}`;
    const partes = [];
    for (const p of r.split('/')) {
      if (!p || p === '.') continue;
      if (p === '..') partes.pop();
      else partes.push(p);
    }
    return '/' + partes.join('/');
  }

  /** Ruta absoluta en formato corto, con ~ para la carpeta personal. */
  mostrar(ruta) {
    return ruta === HOGAR ? '~' : ruta.startsWith(HOGAR + '/') ? '~' + ruta.slice(HOGAR.length) : ruta;
  }

  esCarpeta(ruta) {
    if (ruta === '/' || ruta === '/home' || this.carpetas.has(ruta) || this.arboles.has(ruta)) return true;
    if (ruta.endsWith('/.git') && this.arboles.has(ruta.slice(0, -5))) return true;
    const prefijo = ruta + '/';
    for (const a of this.archivos.keys()) if (a.startsWith(prefijo)) return true;
    for (const c of this.carpetas) if (c.startsWith(prefijo)) return true;
    return false;
  }

  escribir(ruta, contenido) {
    this.archivos.set(this.abs(ruta), contenido);
  }

  leer(ruta) {
    return this.archivos.get(this.abs(ruta));
  }

  borrarCarpeta(ruta) {
    const dentro = (r) => r === ruta || r.startsWith(ruta + '/');
    for (const a of [...this.archivos.keys()]) if (dentro(a)) this.archivos.delete(a);
    for (const c of [...this.carpetas]) if (dentro(c)) this.carpetas.delete(c);
    for (const w of [...this.arboles.keys()]) if (dentro(w)) this.arboles.delete(w);
  }

  /** Nombres directamente contenidos en una carpeta: [{nombre, carpeta}]. */
  listar(ruta) {
    const prefijo = ruta === '/' ? '/' : ruta + '/';
    const hallados = new Map();
    const mirar = (r, esCarpeta) => {
      if (!r.startsWith(prefijo) || r === ruta) return;
      const [nombre, ...mas] = r.slice(prefijo.length).split('/');
      if (nombre) hallados.set(nombre, hallados.get(nombre) || esCarpeta || mas.length > 0);
    };
    for (const a of this.archivos.keys()) mirar(a, false);
    for (const c of this.carpetas) mirar(c, true);
    for (const w of this.arboles.keys()) mirar(w, true);
    if (this.arboles.has(ruta)) hallados.set('.git', this.arboles.get(ruta).repo.principal === ruta);
    if (ruta.endsWith('/.git') && this.arboles.has(ruta.slice(0, -5)))
      for (const [n, c] of [['HEAD', false], ['config', false], ['hooks', true], ['objects', true], ['refs', true]]) hallados.set(n, c);
    return [...hallados].map(([nombre, carpeta]) => ({ nombre, carpeta })).sort((x, y) => (x.nombre < y.nombre ? -1 : 1));
  }

  /** Algunos ficheros internos de .git se generan al vuelo para poder curiosear. */
  leerInterno(ruta) {
    const m = ruta.match(/^(.*)\/\.git\/(HEAD|config|refs\/heads\/(.+))$/);
    const wt = m && this.arboles.get(m[1]);
    if (!wt) return undefined;
    if (m[2] === 'HEAD') return wt.head.rama ? `ref: refs/heads/${wt.head.rama}\n` : `${wt.head.id}\n`;
    if (m[2] === 'config') {
      const remotos = Object.entries(wt.repo.remotos).map(([n, u]) => `[remote "${n}"]\n\turl = ${u}\n`);
      const claves = Object.entries(wt.repo.config).map(([k, v]) => `${k} = ${v}\n`);
      return `[core]\n\trepositoryformatversion = 0\n\tbare = false\n${remotos.join('')}${claves.join('')}`;
    }
    const id = wt.repo.ramas[m[3]];
    return id ? `${id}\n` : undefined;
  }

  /* ---------- Intérprete de órdenes ---------- */

  /** Trocea la línea en sentencias respetando comillas, && ; > y >>. */
  trocear(linea) {
    const sentencias = [];
    let actual = { args: [], redir: null, union: ';' };
    let palabra = null;
    let citada = false;
    let esperaRuta = null;
    const cerrarPalabra = () => {
      if (palabra === null) return;
      if (esperaRuta) {
        actual.redir = { tipo: esperaRuta, ruta: palabra };
        esperaRuta = null;
      } else if (!citada && /[*?]/.test(palabra) && !palabra.startsWith('-')) actual.args.push(...this.expandir(palabra));
      else actual.args.push(palabra);
      palabra = null;
      citada = false;
    };
    const cerrarSentencia = (union) => {
      cerrarPalabra();
      if (actual.args.length || actual.redir) sentencias.push(actual);
      actual = { args: [], redir: null, union };
    };
    for (let i = 0; i < linea.length; i++) {
      const c = linea[i];
      if (c === '"' || c === "'") {
        const fin = linea.indexOf(c, i + 1);
        if (fin < 0) throw new Fallo(`bash: falta cerrar la comilla ${c}`);
        palabra = (palabra || '') + linea.slice(i + 1, fin);
        citada = true;
        i = fin;
      } else if (c === '\\' && i + 1 < linea.length) palabra = (palabra || '') + linea[++i];
      else if (/\s/.test(c)) cerrarPalabra();
      else if (c === '#' && palabra === null) break;
      else if (c === '&' && linea[i + 1] === '&') {
        cerrarSentencia('&&');
        i++;
      } else if (c === ';') cerrarSentencia(';');
      else if (c === '|')
        throw new Fallo('bash: este simulador no admite tuberías (|). Ejecuta cada orden por separado.');
      else if (c === '>') {
        cerrarPalabra();
        esperaRuta = linea[i + 1] === '>' ? '>>' : '>';
        if (esperaRuta === '>>') i++;
      } else palabra = (palabra || '') + c;
    }
    cerrarSentencia(';');
    if (esperaRuta) throw new Fallo("bash: error de sintaxis: falta el archivo después de '>'");
    return sentencias;
  }

  /** Expande comodines (*.js) contra los archivos de la carpeta actual. */
  expandir(palabra) {
    const re = Texto.patron('/' + palabra);
    const nombres = this.listar(this.cwd)
      .map((e) => e.nombre)
      .filter((n) => !n.startsWith('.') && re.test(n));
    return nombres.length ? nombres : [palabra];
  }

  /** Ejecuta una función de comando y recoge salida, código y posible editor. */
  correr(fn) {
    const out = [];
    let codigo = 0;
    let editor = null;
    let limpiar = false;
    try {
      const r = fn(out) || {};
      codigo = r.codigo || 0;
      editor = r.editor || null;
      limpiar = Boolean(r.limpiar);
    } catch (e) {
      if (!(e instanceof Fallo)) throw e;
      if (e.message) out.push(e.message);
      codigo = e.codigo;
    }
    return { salida: out.flatMap((l) => String(l).split('\n')), codigo, editor, limpiar };
  }

  /**
   * Punto de entrada: ejecuta una línea completa.
   * Devuelve {salida, codigo, editor, limpiar}. Si hay `editor`, la interfaz debe
   * mostrarlo y llamar a editor.guardar(texto), que devuelve otro resultado igual.
   */
  ejecutar(linea) {
    let sentencias;
    try {
      sentencias = this.trocear(linea);
    } catch (e) {
      if (!(e instanceof Fallo)) throw e;
      return { salida: [e.message], codigo: 2, editor: null, limpiar: false };
    }
    return this.encadenar(sentencias, 0, 0);
  }

  encadenar(sentencias, desde, codigoPrevio) {
    const total = { salida: [], codigo: codigoPrevio, editor: null, limpiar: false };
    for (let i = desde; i < sentencias.length; i++) {
      const s = sentencias[i];
      if (s.union === '&&' && total.codigo !== 0) continue;
      const r = this.correr((out) => this.orden(s, out));
      if (r.limpiar) {
        total.salida = [];
        total.limpiar = true;
      }
      total.salida.push(...r.salida);
      if (r.editor) {
        total.editor = this.envolverEditor(r.editor, s, sentencias, i);
        return total;
      }
      total.codigo = r.codigo;
      this.usos.push({ texto: s.args.join(' '), codigo: r.codigo });
    }
    return total;
  }

  /** Al cerrar el editor, el comando termina y continúa el resto de la línea. */
  envolverEditor(editor, sentencia, sentencias, i) {
    return {
      ...editor,
      guardar: (texto) => {
        const r = this.correr((out) => editor.guardar(texto, out));
        if (r.editor) return { ...r, editor: this.envolverEditor(r.editor, sentencia, sentencias, i) };
        this.usos.push({ texto: sentencia.args.join(' '), codigo: r.codigo });
        const resto = this.encadenar(sentencias, i + 1, r.codigo);
        return { ...resto, salida: [...r.salida, ...resto.salida] };
      },
    };
  }

  /** Ejecuta una sola orden, con redirección opcional a archivo. */
  orden({ args, redir }, out) {
    const destino = redir ? [] : out;
    let r;
    if (args.length) {
      const [nombre, ...resto] = args;
      if (nombre === 'git') r = this.git(resto, destino);
      else if (Object.hasOwn(Simulador.ordenes, nombre)) r = Simulador.ordenes[nombre].call(this, resto, destino);
      else {
        const parecidas = [...Object.keys(Simulador.ordenes), 'git'].filter((c) => distancia(c, nombre) <= 1);
        const pista = parecidas.length ? `¿Quizá querías decir "${parecidas[0]}"?` : 'Escribe "help" para ver las órdenes disponibles.';
        throw new Fallo(`bash: ${nombre}: orden no encontrada\n${pista}`, 127);
      }
    }
    if (redir) {
      const ruta = this.abs(redir.ruta);
      if (this.esCarpeta(ruta)) throw new Fallo(`bash: ${redir.ruta}: Es un directorio`);
      const texto = destino.length ? Color.quitar(destino.join('\n')) + '\n' : '';
      this.escribir(ruta, (redir.tipo === '>>' ? this.archivos.get(ruta) || '' : '') + texto);
    }
    return r;
  }

  /** Para preparar escenarios: ejecuta en silencio y avisa si algo falla. */
  preparar(...lineas) {
    for (const l of lineas) {
      const r = this.ejecutar(l);
      if (r.codigo !== 0 || r.editor) throw new Error(`Escenario roto en "${l}": ${Color.quitar(r.salida.join(' / '))}`);
    }
    return this;
  }

  /** Ejecuta una función con otra identidad de autoría (para simular compañeros). */
  como(nombre, email, fn) {
    const previa = { ...this.configGlobal };
    Object.assign(this.configGlobal, { 'user.name': nombre, 'user.email': email });
    fn();
    Object.assign(this.configGlobal, previa);
  }

  /** ¿Se ha ejecutado con éxito alguna orden que encaje con el patrón? */
  uso(patron) {
    return this.usos.some((u) => u.codigo === 0 && patron.test(u.texto));
  }

  /** ¿Se ha intentado (aunque fallara) alguna orden que encaje con el patrón? */
  intento(patron) {
    return this.usos.some((u) => patron.test(u.texto));
  }

  /* ---------- Modelo de Git: consultas ---------- */

  /** Árbol de trabajo que contiene la carpeta actual (el más profundo). */
  arbolActual() {
    let mejor = null;
    for (const [raiz, wt] of this.arboles)
      if ((this.cwd === raiz || this.cwd.startsWith(raiz + '/')) && (!mejor || raiz.length > mejor.raiz.length)) mejor = wt;
    return mejor;
  }

  exigirArbol() {
    const wt = this.arbolActual();
    if (!wt)
      throw new Fallo(
        'fatal: no es un repositorio git (ni ninguno de los directorios superiores): .git\nayuda: crea uno con "git init" o entra en una carpeta que ya lo sea con "cd"',
        128
      );
    return wt;
  }

  cabeza(wt) {
    return wt.head.rama ? wt.repo.ramas[wt.head.rama] || null : wt.head.id;
  }

  commit(id) {
    return this.objetos.get(id);
  }

  arbolDe(id) {
    return id ? this.objetos.get(id).arbol : {};
  }

  corto(id) {
    return id.slice(0, 7);
  }

  asunto(id) {
    return this.objetos.get(id).mensaje.split('\n')[0];
  }

  /** Valor de configuración: primero el local del repositorio, luego el global. */
  configurado(clave, wt = this.arbolActual()) {
    const k = clave.toLowerCase();
    return (wt && wt.repo.config[k]) ?? this.configGlobal[k];
  }

  /** Conjunto con el commit y todos sus antepasados. */
  ancestros(...ids) {
    const vistos = new Set();
    const pila = ids.filter(Boolean);
    while (pila.length) {
      const id = pila.pop();
      if (vistos.has(id)) continue;
      vistos.add(id);
      pila.push(...this.objetos.get(id).padres);
    }
    return vistos;
  }

  esAncestro(posible, id) {
    return Boolean(id) && this.ancestros(id).has(posible);
  }

  /** Mejor antepasado común de dos commits (merge base). */
  baseComun(a, b) {
    const deB = this.ancestros(b);
    const comunes = [...this.ancestros(a)].filter((id) => deB.has(id));
    return comunes.sort((x, y) => this.objetos.get(y).orden - this.objetos.get(x).orden)[0] || null;
  }

  /** Commits alcanzables desde `incluir` y no desde `excluir`, del más nuevo al más antiguo. */
  rango(incluir, excluir = []) {
    const fuera = this.ancestros(...excluir);
    return [...this.ancestros(...incluir)]
      .filter((id) => !fuera.has(id))
      .sort((x, y) => this.objetos.get(y).orden - this.objetos.get(x).orden);
  }

  /** Traduce una revisión (HEAD~2, main, a1b2c3d, HEAD@{1}…) a un id de commit, o null. */
  resolver(wt, expresion) {
    const m = expresion.match(/^(.+?)((?:~\d*|\^\d*)*)$/);
    if (!m) return null;
    let id = this.resolverBase(wt, m[1]);
    for (const paso of m[2].match(/[~^]\d*/g) || []) {
      if (!id) return null;
      const n = paso.length > 1 ? Number(paso.slice(1)) : 1;
      if (paso[0] === '^') id = n === 0 ? id : this.objetos.get(id).padres[n - 1] || null;
      else for (let i = 0; i < n && id; i++) id = this.objetos.get(id).padres[0] || null;
    }
    return id || null;
  }

  resolverBase(wt, nombre) {
    const { repo } = wt;
    if (nombre === 'HEAD' || nombre === '@') return this.cabeza(wt);
    if (nombre === 'ORIG_HEAD') return wt.origHead || null;
    if (nombre === 'MERGE_HEAD') return wt.operacion && wt.operacion.tipo === 'merge' ? wt.operacion.otro : null;
    const deReflog = nombre.match(/^(?:HEAD|@)?@\{(\d+)\}$/);
    if (deReflog) return wt.reflog[Number(deReflog[1])] ? wt.reflog[Number(deReflog[1])].id : null;
    const deUpstream = nombre.match(/^(.*)@\{(?:u|upstream)\}$/);
    if (deUpstream) return repo.remotas[repo.seguimiento[deUpstream[1] || wt.head.rama]] || null;
    const limpio = nombre.replace(/^refs\/(heads|tags|remotes)\//, '');
    if (repo.ramas[limpio]) return repo.ramas[limpio];
    if (repo.etiquetas[limpio]) return repo.etiquetas[limpio].id;
    if (repo.remotas[limpio]) return repo.remotas[limpio];
    if (/^[0-9a-f]{4,40}$/.test(nombre)) {
      const hallados = [...this.objetos.keys()].filter((id) => id.startsWith(nombre));
      if (hallados.length === 1) return hallados[0];
    }
    return null;
  }

  exigirRevision(wt, expresion) {
    const id = this.resolver(wt, expresion);
    if (id) return id;
    if (expresion === 'HEAD' && !this.cabeza(wt))
      throw new Fallo(`fatal: tu rama actual '${wt.head.rama}' no tiene ningún commit todavía`, 128);
    throw new Fallo(
      `fatal: argumento ambiguo '${expresion}': revisión desconocida o ruta fuera del árbol de trabajo.\nayuda: usa "git log --oneline" o "git branch -a" para ver hashes y ramas válidas`,
      128
    );
  }

  /** Referencias que apuntan a un commit, para decorar el log y el grafo. */
  referencias(wt, id) {
    const { repo } = wt;
    const lista = [];
    if (this.cabeza(wt) === id) lista.push({ tipo: 'head', nombre: wt.head.rama || null });
    for (const [n, v] of Object.entries(repo.ramas)) if (v === id && n !== wt.head.rama) lista.push({ tipo: 'rama', nombre: n });
    for (const [n, v] of Object.entries(repo.etiquetas)) if (v.id === id) lista.push({ tipo: 'etiqueta', nombre: n });
    for (const [n, v] of Object.entries(repo.remotas)) if (v === id) lista.push({ tipo: 'remota', nombre: n });
    return lista;
  }

  /** Archivos del directorio de trabajo, con rutas relativas a la raíz del repositorio. */
  trabajo(wt) {
    const prefijo = wt.raiz + '/';
    const anidados = [...this.arboles.keys()].filter((r) => r.startsWith(prefijo));
    const res = {};
    for (const [ruta, contenido] of this.archivos) {
      if (!ruta.startsWith(prefijo) || ruta.startsWith(prefijo + '.git/')) continue;
      if (anidados.some((r) => ruta.startsWith(r + '/'))) continue;
      res[ruta.slice(prefijo.length)] = contenido;
    }
    // Un submódulo se representa con el commit al que apunta, como hace Git.
    for (const [ruta, valor] of Object.entries(wt.indice)) {
      if (!valor.startsWith('Subproject commit ')) continue;
      const sub = this.arboles.get(prefijo + ruta);
      res[ruta] = sub ? `Subproject commit ${this.cabeza(sub)}\n` : valor;
    }
    return res;
  }

  /** Compara HEAD, índice y directorio de trabajo. */
  estado(wt) {
    const base = this.arbolDe(this.cabeza(wt));
    const { indice, conflictos } = wt;
    const disco = this.trabajo(wt);
    const union = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    let preparados = [];
    for (const r of union(base, indice)) {
      if (conflictos.has(r) || base[r] === indice[r]) continue;
      preparados.push({ ruta: r, tipo: base[r] === undefined ? 'A' : indice[r] === undefined ? 'D' : 'M' });
    }
    // Renombrado: un borrado y un alta con el mismo contenido.
    for (const alta of preparados.filter((p) => p.tipo === 'A' && indice[p.ruta])) {
      const baja = preparados.find((p) => p.tipo === 'D' && base[p.ruta] === indice[alta.ruta]);
      if (!baja) continue;
      preparados = preparados.filter((p) => p !== baja);
      Object.assign(alta, { tipo: 'R', de: baja.ruta });
    }
    const cambios = [];
    for (const r of Object.keys(indice).sort()) {
      if (conflictos.has(r) || disco[r] === indice[r]) continue;
      cambios.push({ ruta: r, tipo: disco[r] === undefined ? 'D' : 'M' });
    }
    const reglas = disco['.gitignore'];
    const sueltos = Object.keys(disco).filter((r) => indice[r] === undefined && !conflictos.has(r)).sort();
    return {
      preparados,
      cambios,
      nuevos: sueltos.filter((r) => !Texto.ignorada(r, reglas)),
      ignorados: sueltos.filter((r) => Texto.ignorada(r, reglas)),
      conflictos: [...conflictos].map(([ruta, c]) => ({ ruta, ...c })),
    };
  }

  /** ¿Hay cambios sin confirmar en archivos seguidos? */
  sucio(wt) {
    const e = this.estado(wt);
    return e.preparados.length + e.cambios.length + e.conflictos.length > 0;
  }

  /* ---------- Modelo de Git: modificaciones ---------- */

  /** Fecha simulada: cada operación avanza el reloj unos minutos. */
  avanzarReloj() {
    this.reloj += 11 * 60 * 1000;
    return this.reloj;
  }

  crearCommit({ arbol, padres, mensaje, autor, email, firma = null }) {
    const fecha = this.avanzarReloj();
    const orden = ++this.secuencia;
    const id = hashFalso(JSON.stringify([arbol, padres, mensaje, autor, fecha, orden]));
    this.objetos.set(id, { id, arbol: { ...arbol }, padres: [...padres], mensaje, autor, email, fecha, orden, firma });
    return id;
  }

  crearArbol(raiz, repo, head) {
    const wt = {
      raiz,
      repo,
      head,
      indice: {},
      conflictos: new Map(), // ruta → {tipo: 'ambos' | 'borrado'}
      operacion: null, // fusión, rebase, cherry-pick o revert a medias
      bisect: null,
      reflog: [],
      origHead: null,
      ramaPrevia: null,
    };
    this.arboles.set(raiz, wt);
    this.carpetas.add(raiz);
    return wt;
  }

  crearRepo(raiz, rama) {
    const repo = {
      principal: raiz,
      ramas: {},
      etiquetas: {},
      remotos: {},
      remotas: {},
      seguimiento: {},
      config: {},
      stash: [],
    };
    return this.crearArbol(raiz, repo, { rama });
  }

  /** Mueve HEAD (o la rama a la que apunta) y lo anota en el reflog. */
  moverHead(wt, id, motivo) {
    const previo = this.cabeza(wt);
    if (wt.head.rama) wt.repo.ramas[wt.head.rama] = id;
    else wt.head = { id };
    wt.reflog.unshift({ id, previo, motivo });
  }

  /** Escribe o borra un archivo del directorio de trabajo. */
  volcar(wt, ruta, contenido) {
    const destino = `${wt.raiz}/${ruta}`;
    if (contenido === undefined) {
      this.archivos.delete(destino);
      // Git no conserva carpetas vacías.
      let carpeta = destino.slice(0, destino.lastIndexOf('/'));
      while (carpeta.length > wt.raiz.length && !this.listar(carpeta).length && carpeta !== this.cwd) {
        this.carpetas.delete(carpeta);
        carpeta = carpeta.slice(0, carpeta.lastIndexOf('/'));
      }
    } else if (contenido.startsWith('Subproject commit ')) this.carpetas.add(destino);
    else this.archivos.set(destino, contenido);
  }

  /** Impide que una operación pise cambios sin confirmar. */
  protegerCambios(wt, rutas, operacion) {
    const base = this.arbolDe(this.cabeza(wt));
    const disco = this.trabajo(wt);
    const locales = [];
    const sueltos = [];
    for (const r of rutas) {
      if (base[r] === undefined && wt.indice[r] === undefined) {
        if (disco[r] !== undefined) sueltos.push(r);
      } else if (wt.indice[r] !== base[r] || disco[r] !== wt.indice[r]) locales.push(r);
    }
    if (locales.length)
      throw new Fallo(
        `error: Los cambios locales de estos archivos se sobrescribirían al ejecutar ${operacion}:\n${locales
          .map((r) => '\t' + r)
          .join('\n')}\nHaz commit de tus cambios o guárdalos con "git stash" antes de continuar.\nAbortando`
      );
    if (sueltos.length)
      throw new Fallo(
        `error: Estos archivos sin seguimiento se sobrescribirían al ejecutar ${operacion}:\n${sueltos
          .map((r) => '\t' + r)
          .join('\n')}\nMuévelos o elimínalos antes de continuar.\nAbortando`
      );
  }

  rutasDistintas(a, b) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((r) => a[r] !== b[r]);
  }

  /** Lleva índice y disco del árbol de HEAD al árbol destino, conservando lo no afectado. */
  cambiarContenido(wt, destino, operacion) {
    const base = this.arbolDe(this.cabeza(wt));
    const rutas = this.rutasDistintas(base, destino);
    this.protegerCambios(wt, rutas, operacion);
    for (const r of rutas) {
      if (destino[r] === undefined) delete wt.indice[r];
      else wt.indice[r] = destino[r];
      this.volcar(wt, r, destino[r]);
    }
  }

  /** Fusiona dos árboles respecto a una base común. */
  fusionarArboles(base, nuestro, suyo, nombreA, nombreB) {
    const arbol = {};
    const conflictos = [];
    for (const r of new Set([...Object.keys(base), ...Object.keys(nuestro), ...Object.keys(suyo)])) {
      const [b, o, s] = [base[r], nuestro[r], suyo[r]];
      let final;
      if (o === s || s === b) final = o;
      else if (o === b) final = s;
      else if (o === undefined || s === undefined) {
        final = o ?? s;
        conflictos.push({ ruta: r, tipo: 'borrado', en: o === undefined ? nombreA : nombreB });
      } else {
        const m = Texto.fusionar(b || '', o, s, nombreA, nombreB);
        final = m.texto;
        if (m.conflicto) conflictos.push({ ruta: r, tipo: b === undefined ? 'agregado' : 'contenido' });
      }
      if (final !== undefined) arbol[r] = final;
    }
    return { arbol, conflictos };
  }

  /**
   * Aplica sobre HEAD la diferencia base → suyo. Es el corazón de merge, rebase,
   * cherry-pick, revert y stash. Devuelve la lista de conflictos.
   */
  aplicarDiferencia(wt, base, suyo, nombre, operacion, out, nombreNuestro = 'HEAD') {
    const nuestro = this.arbolDe(this.cabeza(wt));
    const { arbol, conflictos } = this.fusionarArboles(base, nuestro, suyo, nombreNuestro, nombre);
    const rutas = this.rutasDistintas(nuestro, arbol);
    this.protegerCambios(wt, rutas, operacion);
    const enConflicto = new Set(conflictos.map((c) => c.ruta));
    for (const r of rutas) {
      this.volcar(wt, r, arbol[r]);
      if (enConflicto.has(r)) continue;
      if (arbol[r] === undefined) delete wt.indice[r];
      else wt.indice[r] = arbol[r];
    }
    for (const c of conflictos) {
      wt.conflictos.set(c.ruta, { tipo: c.tipo });
      if (c.tipo === 'contenido') out.push(`Auto-fusionando ${c.ruta}`);
      out.push(
        c.tipo === 'borrado'
          ? `CONFLICTO (modificar/eliminar): ${c.ruta} se eliminó en ${c.en} y se modificó en el otro lado.`
          : `CONFLICTO (${c.tipo === 'agregado' ? 'agregar/agregar' : 'contenido'}): Conflicto de fusión en ${c.ruta}`
      );
    }
    return conflictos;
  }

  /* ---------- Repositorios remotos ---------- */

  /** Crea un remoto vacío, como si se hubiera hecho desde la web. */
  crearRemoto(url, opciones = {}) {
    const remoto = {
      url,
      tipo: url.includes('gitlab') ? 'gitlab' : 'github',
      ramas: {},
      etiquetas: {},
      principal: 'main',
      protegidas: new Set(),
      bloqueaSecretos: false,
      mrs: [],
      ...opciones,
    };
    this.remotos.set(url, remoto);
    return remoto;
  }

  /** Alguien del equipo sube un commit al remoto sin pasar por nuestra copia local. */
  commitRemoto(url, rama, cambios, mensaje, autor = 'Lucía Rey', email = 'lucia@ejemplo.com') {
    const remoto = this.remotos.get(url);
    const padre = remoto.ramas[rama] || remoto.ramas[remoto.principal] || null;
    const arbol = { ...this.arbolDe(padre) };
    for (const [r, c] of Object.entries(cambios)) {
      if (c === null) delete arbol[r];
      else arbol[r] = c;
    }
    remoto.ramas[rama] = this.crearCommit({ arbol, padres: padre ? [padre] : [], mensaje, autor, email });
    return remoto.ramas[rama];
  }

  /** Texto que identifica rama y operación en curso, para el prompt. */
  etiquetaPrompt() {
    const wt = this.arbolActual();
    if (!wt) return '';
    const donde = wt.head.rama || `(${this.corto(wt.head.id)}…)`;
    const op = wt.operacion
      ? { merge: '|MERGING', rebase: '|REBASE', 'cherry-pick': '|CHERRY-PICKING', revert: '|REVERTING' }[wt.operacion.tipo]
      : wt.bisect
        ? '|BISECTING'
        : '';
    return donde + op;
  }
}

/* ---------- Órdenes de shell (todo lo que no es git) ---------- */
Simulador.ordenes = {
  help(args, out) {
    if (args.length) return this.git(['help', ...args], out);
    out.push(
      Color.negrita('Órdenes de esta consola'),
      '  ls [-a]            lista archivos (con -a, también los ocultos)',
      '  cat <archivo>      muestra el contenido de un archivo',
      '  touch <archivo>    crea un archivo vacío',
      '  echo "texto" > f   escribe texto en un archivo (>> para añadir al final)',
      '  nano <archivo>     abre el editor de texto (también edit, vim o code)',
      '  mkdir, cd, pwd     crea carpetas, entra en ellas, muestra dónde estás',
      '  cp, mv, rm         copia, mueve y borra archivos',
      '  npm test           ejecuta las pruebas, en los retos que las traen',
      '  history, clear     historial de órdenes, limpiar la pantalla',
      '',
      Color.negrita('Git'),
      '  git help           lista los subcomandos disponibles',
      '  git help <orden>   explica uno, por ejemplo: git help rebase',
      '',
      Color.negrita('Teclado'),
      '  ↑ ↓ historial   Tab autocompletar   Ctrl+L limpiar   Ctrl+C cancelar'
    );
    return undefined;
  },
  clear: () => ({ limpiar: true }),
  pwd(_, out) {
    out.push(this.cwd);
  },
  whoami(_, out) {
    out.push('dev');
  },
  history(_, out) {
    this.usos.forEach((u, i) => out.push(`${String(i + 1).padStart(4)}  ${u.texto}`));
  },
  echo(args, out) {
    const interpretar = args[0] === '-e';
    const texto = (interpretar ? args.slice(1) : args).join(' ');
    out.push(interpretar ? texto.replace(/\\n/g, '\n').replace(/\\t/g, '\t') : texto);
  },
  ls(args, out) {
    const banderas = args.filter((a) => a.startsWith('-')).join('');
    const rutas = args.filter((a) => !a.startsWith('-'));
    const ruta = this.abs(rutas[0] || '.');
    if (this.archivos.has(ruta)) return void out.push(rutas[0]);
    if (!this.esCarpeta(ruta)) throw new Fallo(`ls: no se puede acceder a '${rutas[0]}': No existe el archivo o directorio`, 2);
    const entradas = this.listar(ruta).filter((e) => /a/i.test(banderas) || !e.nombre.startsWith('.'));
    const pintar = (e) => (e.carpeta ? Color.azul(e.nombre + '/') : e.nombre);
    if (banderas.includes('l')) {
      for (const e of entradas) {
        const peso = e.carpeta ? 4096 : (this.archivos.get(`${ruta}/${e.nombre}`) || '').length;
        out.push(`${e.carpeta ? 'drwxr-xr-x' : '-rw-r--r--'} dev ${String(peso).padStart(5)} ${pintar(e)}`);
      }
    } else if (entradas.length) out.push(entradas.map(pintar).join('  '));
    return undefined;
  },
  cd(args) {
    const ruta = this.abs(args[0] || '~');
    if (this.archivos.has(ruta)) throw new Fallo(`bash: cd: ${args[0]}: No es un directorio`);
    if (!this.esCarpeta(ruta)) throw new Fallo(`bash: cd: ${args[0]}: No existe el archivo o directorio`);
    this.cwd = ruta;
  },
  cat(args, out) {
    if (!args.length) throw new Fallo('cat: indica qué archivo quieres ver, por ejemplo: cat README.md');
    for (const a of args) {
      const ruta = this.abs(a);
      const contenido = this.archivos.get(ruta) ?? this.leerInterno(ruta);
      if (contenido === undefined)
        throw new Fallo(`cat: ${a}: ${this.esCarpeta(ruta) ? 'Es un directorio' : 'No existe el archivo o directorio'}`);
      for (const l of Texto.lineas(contenido))
        out.push(/^(<{7}|={7}|>{7})/.test(l) ? Color.magenta(l) : l);
    }
  },
  touch(args) {
    if (!args.length) throw new Fallo('touch: falta el nombre del archivo, por ejemplo: touch index.html');
    for (const a of args) if (!this.archivos.has(this.abs(a))) this.escribir(a, '');
  },
  mkdir(args) {
    const rutas = args.filter((a) => !a.startsWith('-'));
    if (!rutas.length) throw new Fallo('mkdir: falta el nombre de la carpeta');
    for (const r of rutas) {
      if (this.esCarpeta(this.abs(r)) && !args.includes('-p'))
        throw new Fallo(`mkdir: no se puede crear el directorio '${r}': Ya existe`);
      this.carpetas.add(this.abs(r));
    }
  },
  rm(args) {
    const recursivo = args.some((a) => /^-\w*r/i.test(a));
    const forzado = args.some((a) => /^-\w*f/.test(a));
    const rutas = args.filter((a) => !a.startsWith('-'));
    if (!rutas.length) throw new Fallo('rm: falta indicar qué borrar');
    for (const r of rutas) {
      const ruta = this.abs(r);
      if (this.archivos.has(ruta)) this.archivos.delete(ruta);
      else if (this.esCarpeta(ruta)) {
        if (!recursivo) throw new Fallo(`rm: no se puede borrar '${r}': Es un directorio (usa rm -r)`);
        if (this.cwd === ruta || this.cwd.startsWith(ruta + '/') || HOGAR.startsWith(ruta))
          throw new Fallo(`rm: no se puede borrar '${r}': estás dentro de esa carpeta`);
        if (ruta.endsWith('/.git')) {
          const raiz = ruta.slice(0, -5);
          this.arboles.delete(raiz);
          this.carpetas.add(raiz);
        } else this.borrarCarpeta(ruta);
      } else if (!forzado) throw new Fallo(`rm: no se puede borrar '${r}': No existe el archivo o directorio`);
    }
  },
  mv(args) {
    const [de, a] = args.filter((x) => !x.startsWith('-'));
    if (!a) throw new Fallo('mv: uso: mv <origen> <destino>');
    const origen = this.abs(de);
    if (!this.archivos.has(origen)) throw new Fallo(`mv: no se puede mover '${de}': No existe el archivo`);
    const destino = this.esCarpeta(this.abs(a)) ? `${this.abs(a)}/${origen.split('/').pop()}` : this.abs(a);
    this.archivos.set(destino, this.archivos.get(origen));
    this.archivos.delete(origen);
  },
  cp(args) {
    const [de, a] = args.filter((x) => !x.startsWith('-'));
    if (!a) throw new Fallo('cp: uso: cp <origen> <destino>');
    const origen = this.abs(de);
    if (!this.archivos.has(origen)) throw new Fallo(`cp: no se puede copiar '${de}': No existe el archivo`);
    const destino = this.esCarpeta(this.abs(a)) ? `${this.abs(a)}/${origen.split('/').pop()}` : this.abs(a);
    this.archivos.set(destino, this.archivos.get(origen));
  },
  chmod() {
    /* Los permisos no se simulan: los hooks siempre se consideran ejecutables. */
  },
  npm(args, out) {
    if (args[0] !== 'test' && args.join(' ') !== 'run test') throw new Fallo('npm: este simulador solo admite "npm test"');
    if (!this.pruebas) throw new Fallo('npm ERR! Falta el script "test": este reto no trae pruebas');
    const wt = this.arbolActual();
    const { ok, lineas } = this.pruebas(wt ? this.trabajo(wt) : {});
    out.push(...lineas, ok ? Color.verde('Todas las pruebas pasan') : Color.rojo('Hay pruebas que fallan'));
    return { codigo: ok ? 0 : 1 };
  },
  nano(args) {
    if (!args.length) throw new Fallo('nano: indica qué archivo quieres editar, por ejemplo: nano index.html');
    const ruta = this.abs(args[0]);
    if (this.esCarpeta(ruta)) throw new Fallo(`nano: ${args[0]}: Es un directorio`);
    return {
      editor: {
        titulo: args[0],
        archivo: true, // al cancelar no se escribe nada
        texto: this.archivos.get(ruta) || '',
        guardar: (texto, out) => {
          this.escribir(ruta, texto && !texto.endsWith('\n') ? texto + '\n' : texto);
          out.push(Color.tenue(`Guardado ${args[0]}`));
        },
      },
    };
  },
};
for (const alias of ['edit', 'vim', 'vi', 'code']) Simulador.ordenes[alias] = Simulador.ordenes.nano;

/* ==========================================================================
   4. COMANDOS DE GIT
   ========================================================================== */

/** Ayuda de cada subcomando: resumen y formas admitidas por el simulador. */
const AYUDA_GIT = {
  init: ['Crea un repositorio nuevo en la carpeta actual', ['git init', 'git init -b main <carpeta>']],
  config: ['Consulta o cambia la configuración', ['git config --global user.name "Tu nombre"', 'git config list', 'git config get <clave>', 'git config set <clave> <valor>', 'git config --unset <clave>']],
  status: ['Muestra en qué estado está cada archivo', ['git status', 'git status --short']],
  add: ['Lleva cambios al área de staging', ['git add <archivo>', 'git add .', 'git add --all', 'git add --update']],
  commit: ['Guarda lo preparado como un nuevo commit', ['git commit -m "mensaje"', 'git commit --all -m "mensaje"', 'git commit --amend --no-edit', 'git commit --allow-empty', 'git commit -S -m "mensaje firmado"', 'git commit --no-verify']],
  log: ['Recorre el historial de commits', ['git log', 'git log --oneline --graph --all', 'git log --stat', 'git log --patch -n 2', 'git log --author="Ana" --grep="fix"', 'git log main..rama', 'git log -- <archivo>', 'git log --show-signature']],
  show: ['Enseña un commit con sus cambios', ['git show <commit>', 'git show --stat <commit>', 'git show <commit>:<archivo>']],
  diff: ['Compara versiones línea a línea', ['git diff', 'git diff --staged', 'git diff <commit> <commit>', 'git diff main...rama', 'git diff --stat', 'git diff --name-only']],
  restore: ['Deshace cambios en archivos', ['git restore <archivo>', 'git restore --staged <archivo>', 'git restore --source=<commit> <archivo>']],
  rm: ['Borra archivos y prepara el borrado', ['git rm <archivo>', 'git rm --cached <archivo>', 'git rm -r <carpeta>']],
  mv: ['Mueve o renombra un archivo y lo prepara', ['git mv <origen> <destino>']],
  branch: ['Lista, crea, renombra o borra ramas', ['git branch', 'git branch --all -vv', 'git branch <nueva>', 'git branch -d <rama>', 'git branch -D <rama>', 'git branch -m <nuevo-nombre>', 'git branch --merged', 'git branch --show-current', 'git branch --set-upstream-to=origin/main']],
  switch: ['Cambia de rama', ['git switch <rama>', 'git switch -c <nueva>', 'git switch -', 'git switch --detach <commit>']],
  checkout: ['Cambia de rama o recupera archivos (comando clásico)', ['git checkout <rama>', 'git checkout -b <nueva>', 'git checkout <commit>', 'git checkout -- <archivo>', 'git checkout --ours <archivo>', 'git checkout --theirs <archivo>']],
  merge: ['Une otra rama con la actual', ['git merge <rama>', 'git merge --no-ff <rama>', 'git merge --ff-only <rama>', 'git merge --squash <rama>', 'git merge --continue', 'git merge --abort']],
  rebase: ['Reaplica tus commits sobre otra base', ['git rebase main', 'git rebase -i HEAD~3', 'git rebase --onto <nueva-base> <desde> <rama>', 'git rebase --continue', 'git rebase --skip', 'git rebase --abort']],
  'cherry-pick': ['Copia commits concretos a la rama actual', ['git cherry-pick <commit>', 'git cherry-pick A..B', 'git cherry-pick -x <commit>', 'git cherry-pick --no-commit <commit>', 'git cherry-pick --continue', 'git cherry-pick --abort']],
  revert: ['Crea un commit que deshace otro', ['git revert <commit>', 'git revert -m 1 <commit-de-fusión>', 'git revert --no-commit <commit>', 'git revert --continue', 'git revert --abort']],
  stash: ['Aparca cambios sin hacer commit', ['git stash', 'git stash push -m "nota" --include-untracked', 'git stash list', 'git stash show', 'git stash pop', 'git stash apply stash@{1}', 'git stash drop', 'git stash clear']],
  tag: ['Pone nombre permanente a un commit', ['git tag', 'git tag v1.0.0', 'git tag -a v1.0.0 -m "Primera versión"', 'git tag -d v1.0.0']],
  reset: ['Mueve la rama actual a otro commit', ['git reset --soft HEAD~1', 'git reset --mixed HEAD~1', 'git reset --hard <commit>', 'git reset <archivo>']],
  reflog: ['Diario de todos los movimientos de HEAD', ['git reflog']],
  bisect: ['Búsqueda binaria del commit que rompió algo', ['git bisect start', 'git bisect bad', 'git bisect good <commit>', 'git bisect run npm test', 'git bisect skip', 'git bisect log', 'git bisect reset']],
  blame: ['Quién tocó cada línea por última vez', ['git blame <archivo>', 'git blame -L 3,5 <archivo>']],
  clone: ['Copia un repositorio remoto completo', ['git clone <url>', 'git clone <url> <carpeta>', 'git clone --recurse-submodules <url>', 'git clone --depth 1 <url>']],
  remote: ['Gestiona las conexiones con remotos', ['git remote -v', 'git remote add origin <url>', 'git remote rename origin upstream', 'git remote set-url origin <url>', 'git remote remove origin', 'git remote show origin']],
  fetch: ['Descarga novedades sin tocar tus ramas', ['git fetch', 'git fetch origin', 'git fetch --all --prune']],
  pull: ['Descarga novedades y las integra', ['git pull', 'git pull --rebase', 'git pull --no-rebase', 'git pull --ff-only']],
  push: ['Sube tus commits al remoto', ['git push', 'git push -u origin <rama>', 'git push --force-with-lease', 'git push --tags', 'git push origin --delete <rama>', 'git push -o merge_request.create']],
  clean: ['Borra archivos sin seguimiento', ['git clean -n', 'git clean -fd']],
  submodule: ['Incluye otro repositorio dentro del tuyo', ['git submodule add <url> <ruta>', 'git submodule status', 'git submodule update --init --recursive', 'git submodule update --remote']],
  worktree: ['Varias carpetas de trabajo para un mismo repositorio', ['git worktree add <ruta> <rama>', 'git worktree add -b <nueva> <ruta>', 'git worktree list', 'git worktree remove <ruta>']],
  lfs: ['Guarda archivos grandes fuera del historial', ['git lfs install', 'git lfs track "*.psd"', 'git lfs ls-files']],
  'ls-files': ['Lista los archivos con seguimiento', ['git ls-files']],
  'rev-parse': ['Traduce una referencia a su hash', ['git rev-parse HEAD', 'git rev-parse --abbrev-ref HEAD', 'git rev-parse --short HEAD']],
  shortlog: ['Resumen de commits por autor', ['git shortlog -sn']],
  'verify-commit': ['Comprueba la firma de un commit', ['git verify-commit HEAD']],
  help: ['Muestra esta ayuda', ['git help <orden>']],
};

/* ---------- Despacho y utilidades compartidas entre comandos ---------- */
Object.assign(Simulador.prototype, {
  git(args, out) {
    const [sub, ...resto] = args;
    if (!sub || sub === '--help') return Simulador.git.help.call(this, [], out);
    if (sub === '--version' || sub === '-v') return void out.push('git version 2.56.0 (simulado)');
    if (Object.hasOwn(Simulador.git, sub)) {
      if (resto.includes('--help')) return Simulador.git.help.call(this, [sub], out);
      return Simulador.git[sub].call(this, resto, out);
    }
    const alias = this.configurado(`alias.${sub}`);
    if (alias) return this.git([...this.trocear(alias)[0].args, ...resto], out);
    const cercanos = Object.keys(Simulador.git).filter((c) => distancia(c, sub) <= 2);
    throw new Fallo(
      `git: '${sub}' no es un comando de git. Mira 'git help'.` +
        (cercanos.length ? `\n\nEl comando más parecido es\n\t${cercanos.join('\n\t')}` : '')
    );
  },

  identidad() {
    const autor = this.configurado('user.name');
    const email = this.configurado('user.email');
    if (!autor || !email)
      throw new Fallo(
        [
          'Identidad del autor desconocida',
          '',
          '*** Por favor, dime quién eres.',
          '',
          'Ejecuta',
          '',
          '  git config --global user.name "Tu nombre"',
          '  git config --global user.email "tu@ejemplo.com"',
          '',
          'para establecer la identidad por defecto de tu cuenta.',
          '',
          'fatal: no se permite un nombre de identidad vacío',
        ].join('\n'),
        128
      );
    return { autor, email };
  },

  /** Rutas del repositorio que encajan con lo escrito por el usuario. */
  seleccionar(wt, especificacion, candidatas) {
    const abs = this.abs(especificacion);
    if (abs !== wt.raiz && !abs.startsWith(wt.raiz + '/'))
      throw new Fallo(`fatal: '${especificacion}' está fuera del repositorio en '${this.mostrar(wt.raiz)}'`, 128);
    const rel = abs.slice(wt.raiz.length + 1);
    if (!rel) return [...candidatas];
    if (/[*?]/.test(rel)) {
      const re = Texto.patron(rel);
      return candidatas.filter((c) => re.test(c));
    }
    return candidatas.filter((c) => c === rel || c.startsWith(rel + '/'));
  },

  exigirSinOperacion(wt, accion) {
    if (wt.operacion)
      throw new Fallo(
        `fatal: no se puede ${accion} mientras hay un ${wt.operacion.tipo} en curso.\nayuda: termínalo con "git ${wt.operacion.tipo} --continue" o cancélalo con "git ${wt.operacion.tipo} --abort"`,
        128
      );
  },

  exigirIndiceLimpio(wt, accion) {
    if (this.estado(wt).preparados.length)
      throw new Fallo(
        `error: tu índice contiene cambios sin confirmar.\nayuda: haz commit o "git stash" antes de ejecutar ${accion}.`,
        128
      );
  },

  fecha(ms, corta = false) {
    const d = new Date(ms + 3600000); // UTC+1 fijo, para que todo el mundo vea lo mismo
    const dos = (n) => String(n).padStart(2, '0');
    if (corta) return `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`;
    const dia = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][d.getUTCDay()];
    const mes = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][d.getUTCMonth()];
    return `${dia} ${mes} ${d.getUTCDate()} ${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())}:00 ${d.getUTCFullYear()} +0100`;
  },

  hace(ms) {
    const min = Math.max(1, Math.round((this.reloj - ms) / 60000));
    if (min < 60) return `hace ${plural(min, 'minuto', 'minutos')}`;
    const h = Math.round(min / 60);
    return h < 48 ? `hace ${plural(h, 'hora', 'horas')}` : `hace ${Math.round(h / 24)} días`;
  },

  /** Texto "(HEAD -> main, tag: v1, origin/main)" del log. */
  decoracion(wt, id) {
    const refs = this.referencias(wt, id).map((r) => {
      if (r.tipo === 'head') return Color.cian(Color.negrita(r.nombre ? `HEAD -> ${r.nombre}` : 'HEAD'));
      if (r.tipo === 'etiqueta') return Color.amarillo(`tag: ${r.nombre}`);
      return r.tipo === 'remota' ? Color.rojo(r.nombre) : Color.verde(r.nombre);
    });
    return refs.length ? ` (${refs.join(', ')})` : '';
  },

  /** Resumen de cambios al estilo --stat. */
  estadistica(a, b, out, soloResumen = false) {
    const rutas = this.rutasDistintas(a, b).sort();
    let mas = 0;
    let menos = 0;
    const ancho = Math.max(0, ...rutas.map((r) => r.length));
    for (const r of rutas) {
      const c = Texto.contar(a[r], b[r]);
      mas += c.mas;
      menos += c.menos;
      if (!soloResumen)
        out.push(
          ` ${r.padEnd(ancho)} | ${String(c.mas + c.menos).padStart(2)} ${Color.verde('+'.repeat(Math.min(c.mas, 30)))}${Color.rojo('-'.repeat(Math.min(c.menos, 30)))}`
        );
    }
    if (!rutas.length) return;
    out.push(
      ` ${plural(rutas.length, 'archivo cambiado', 'archivos cambiados')}` +
        (mas ? `, ${plural(mas, 'inserción(+)', 'inserciones(+)')}` : '') +
        (menos ? `, ${plural(menos, 'eliminación(-)', 'eliminaciones(-)')}` : '')
    );
    for (const r of rutas) {
      if (a[r] === undefined) out.push(` create mode 100644 ${r}`);
      else if (b[r] === undefined) out.push(` delete mode 100644 ${r}`);
    }
  },

  /** Diff unificado entre dos árboles, limitado opcionalmente a unas rutas. */
  imprimirDiff(a, b, rutas, modo, out) {
    const lista = rutas.sort();
    if (modo === 'stat') {
      const filtrar = (t) => Object.fromEntries(Object.entries(t).filter(([r]) => lista.includes(r)));
      return this.estadistica(filtrar(a), filtrar(b), out);
    }
    for (const r of lista) {
      const letra = a[r] === undefined ? 'A' : b[r] === undefined ? 'D' : 'M';
      if (modo === 'nombres') out.push(r);
      else if (modo === 'estado') out.push(`${letra}\t${r}`);
      else {
        out.push(Color.negrita(`diff --git a/${r} b/${r}`));
        if (letra === 'A') out.push(Color.negrita('new file mode 100644'));
        if (letra === 'D') out.push(Color.negrita('deleted file mode 100644'));
        out.push(Color.negrita(`index ${hashFalso(a[r] || '').slice(0, 7)}..${hashFalso(b[r] || '').slice(0, 7)}`));
        const frag = Texto.fragmentos(a[r], b[r]);
        if (frag.length)
          out.push(Color.negrita(`--- ${letra === 'A' ? '/dev/null' : 'a/' + r}`), Color.negrita(`+++ ${letra === 'D' ? '/dev/null' : 'b/' + r}`));
        for (const f of frag) {
          out.push(Color.cian(f.cabecera));
          for (const o of f.ops) out.push(o.t === '+' ? Color.verde('+' + o.l) : o.t === '-' ? Color.rojo('-' + o.l) : ' ' + o.l);
        }
      }
    }
    return undefined;
  },

  /** Cabecera larga de un commit, como la de `git log`. */
  cabeceraCommit(wt, id, conFirma = false) {
    const c = this.commit(id);
    const l = [Color.amarillo(`commit ${id}`) + this.decoracion(wt, id)];
    if (conFirma)
      l.push(c.firma ? Color.verde(`Firma ${c.firma.toUpperCase()} correcta de "${c.autor} <${c.email}>"`) : Color.tenue('Sin firma'));
    if (c.padres.length > 1) l.push(`Merge: ${c.padres.map((p) => this.corto(p)).join(' ')}`);
    l.push(`Autor: ${c.autor} <${c.email}>`, `Fecha: ${this.fecha(c.fecha)}`, '', ...c.mensaje.split('\n').map((x) => (x ? '    ' + x : '')));
    return l;
  },

  /** Frases sobre adelanto o retraso respecto a la rama remota. */
  seguimiento(wt) {
    const rama = wt.head.rama;
    const remota = rama && wt.repo.seguimiento[rama];
    if (!remota || !this.cabeza(wt)) return [];
    const destino = wt.repo.remotas[remota];
    if (!destino) return [`Tu rama está basada en '${remota}', pero esa rama ya no existe en el remoto.`];
    const mas = this.rango([this.cabeza(wt)], [destino]).length;
    const menos = this.rango([destino], [this.cabeza(wt)]).length;
    if (mas && menos)
      return [
        `Tu rama y '${remota}' han divergido,`,
        `y tienen ${mas} y ${menos} commits diferentes cada una respectivamente.`,
        '  (usa "git pull --rebase" o "git pull --no-rebase" para integrarlas)',
      ];
    if (mas) return [`Tu rama está adelantada a '${remota}' por ${plural(mas, 'commit', 'commits')}.`, '  (usa "git push" para publicar tus commits locales)'];
    if (menos)
      return [`Tu rama está detrás de '${remota}' por ${plural(menos, 'commit', 'commits')}, y puede avanzarse rápido.`, '  (usa "git pull" para actualizar tu rama local)'];
    return [`Tu rama está actualizada con '${remota}'.`];
  },

  /** Deja índice y disco idénticos a un árbol (reset --hard, abortar…). */
  restaurarTodo(wt, arbol) {
    const rutas = new Set([...Object.keys(arbol), ...Object.keys(wt.indice), ...wt.conflictos.keys()]);
    for (const r of rutas) {
      if (arbol[r] === undefined) delete wt.indice[r];
      else wt.indice[r] = arbol[r];
      this.volcar(wt, r, arbol[r]);
    }
    wt.conflictos.clear();
  },

  /** Quita comentarios y espacios sobrantes de un mensaje de commit. */
  limpiarMensaje(texto) {
    return texto
      .split('\n')
      .filter((l) => !l.startsWith('#'))
      .join('\n')
      .trim();
  },

  pedirMensaje(inicial, alGuardar, titulo = 'COMMIT_EDITMSG') {
    return {
      editor: {
        titulo,
        texto: `${inicial}\n\n# Escribe el mensaje del commit. Las líneas que empiezan por '#'\n# se ignoran, y un mensaje vacío cancela el commit.\n`,
        guardar: (texto, out) => {
          const mensaje = this.limpiarMensaje(texto);
          if (!mensaje) throw new Fallo('Abortando commit debido a un mensaje de commit vacío.');
          return alGuardar(mensaje, out);
        },
      },
    };
  },

  /**
   * Hooks simulados. No se ejecuta shell real: se reconocen los patrones
   * habituales (grep -E "regex", npm test, exit 1) del script encontrado.
   */
  lanzarHook(wt, nombre, mensaje, out) {
    const carpeta = this.configurado('core.hookspath', wt) || '.git/hooks';
    const scripts = [this.archivos.get(this.abs(`${carpeta}/${nombre}`, wt.raiz))];
    // Hooks definidos en la configuración (desde Git 2.54).
    for (const [clave, evento] of Object.entries({ ...this.configGlobal, ...wt.repo.config })) {
      const m = clave.match(/^hook\.(.+)\.event$/);
      if (!m || evento !== nombre) continue;
      const orden = this.configurado(`hook.${m[1]}.command`, wt) || '';
      scripts.push(this.archivos.get(this.abs(orden, wt.raiz)) ?? orden);
    }
    for (const script of scripts.filter(Boolean)) {
      const avisos = [...script.matchAll(/echo\s+(["'])(.*?)\1/g)].map((m) => m[2]);
      const re = script.match(/grep\s+-\w*E\w*\s+(["'])(.*?)\1/);
      let rechaza = false;
      if (re) rechaza = !new RegExp(re[2]).test(mensaje || '');
      else if (/npm (run )?test/.test(script)) rechaza = this.pruebas ? !this.pruebas(this.trabajo(wt)).ok : false;
      else rechaza = /^\s*exit [1-9]/m.test(script) && !/\bif\b/.test(script);
      if (rechaza) {
        (avisos.length ? avisos : [`El hook ${nombre} ha terminado con error`]).forEach((a) => out.push(Color.rojo(a)));
        throw new Fallo(Color.tenue(`(hook ${nombre}: commit rechazado)`));
      }
    }
  },

  /** Crea el commit con lo que hay en el índice y remata la operación en curso. */
  confirmar(wt, mensaje, { enmendar = false, firma = null, padres = null, saltarHooks = false } = {}, out) {
    if (!saltarHooks) this.lanzarHook(wt, 'commit-msg', mensaje, out);
    const { autor, email } = this.identidad();
    const previo = this.cabeza(wt);
    const c = enmendar ? this.commit(previo) : null;
    const id = this.crearCommit({
      arbol: wt.indice,
      padres: padres || (enmendar ? c.padres : previo ? [previo] : []),
      mensaje,
      autor: c ? c.autor : autor,
      email: c ? c.email : email,
      firma,
    });
    const asunto = mensaje.split('\n')[0];
    this.moverHead(wt, id, `commit${enmendar ? ' (amend)' : previo ? '' : ' (initial)'}: ${asunto}`);
    out.push(`[${wt.head.rama || 'HEAD desacoplada'}${previo ? '' : ' (commit-raíz)'} ${this.corto(id)}] ${asunto}`);
    this.estadistica(this.arbolDe(this.commit(id).padres[0]), wt.indice, out, true);
    return id;
  },

  /** Decide si toca firmar y con qué formato. */
  firmaPara(wt, pedida) {
    const auto = this.configurado('commit.gpgsign', wt) === 'true';
    if (!pedida && !auto) return null;
    const formato = this.configurado('gpg.format', wt) === 'ssh' ? 'ssh' : 'gpg';
    if (!this.configurado('user.signingkey', wt))
      throw new Fallo(
        `error: no hay ninguna clave de firma configurada\nayuda: indícala con "git config --global user.signingkey <clave>"\nfatal: falló al escribir el objeto commit`,
        128
      );
    return formato;
  },

  /* ---------- Cambio de rama ---------- */

  cambiarARama(wt, rama, out) {
    this.exigirSinOperacion(wt, 'cambiar de rama');
    if (wt.head.rama === rama) return void out.push(`Ya en '${rama}'`);
    for (const otro of this.arboles.values())
      if (otro !== wt && otro.repo === wt.repo && otro.head.rama === rama)
        throw new Fallo(`fatal: '${rama}' ya está en uso por el árbol de trabajo en '${this.mostrar(otro.raiz)}'`, 128);
    const destino = wt.repo.ramas[rama];
    this.cambiarContenido(wt, this.arbolDe(destino), 'checkout');
    const desde = wt.head.rama || this.corto(wt.head.id);
    wt.reflog.unshift({ id: destino, previo: this.cabeza(wt), motivo: `checkout: moving from ${desde} to ${rama}` });
    wt.ramaPrevia = desde;
    wt.head = { rama };
    out.push(`Cambiado a rama '${rama}'`, ...this.seguimiento(wt));
    return undefined;
  },

  desacoplar(wt, id, out, silencioso = false) {
    this.cambiarContenido(wt, this.arbolDe(id), 'checkout');
    const desde = wt.head.rama || this.corto(wt.head.id);
    wt.reflog.unshift({ id, previo: this.cabeza(wt), motivo: `checkout: moving from ${desde} to ${this.corto(id)}` });
    wt.ramaPrevia = desde;
    wt.head = { id };
    if (!silencioso)
      out.push(
        `Nota: cambiando a '${this.corto(id)}'.`,
        '',
        "Te encuentras en estado 'HEAD desacoplada'. Puedes mirar y experimentar, pero los",
        'commits que hagas aquí no pertenecen a ninguna rama. Para conservarlos:',
        '',
        '  git switch -c <nombre-de-rama>',
        ''
      );
    out.push(`HEAD está ahora en ${this.corto(id)} ${this.asunto(id)}`);
  },

  crearRama(wt, nombre, desde, { forzar = false } = {}) {
    if (!/^[^\s~^:?*[\\]+$/.test(nombre) || /^-|\.\.|\/$|\.lock$|^\/|@\{/.test(nombre) || nombre === 'HEAD')
      throw new Fallo(`fatal: '${nombre}' no es un nombre de rama válido`, 128);
    if (wt.repo.ramas[nombre] && !forzar) throw new Fallo(`fatal: una rama llamada '${nombre}' ya existe`, 128);
    const id = this.exigirRevision(wt, desde || 'HEAD');
    wt.repo.ramas[nombre] = id;
    if (desde && wt.repo.remotas[desde]) wt.repo.seguimiento[nombre] = desde;
    return id;
  },

  /* ---------- Fusión ---------- */

  fusionar(wt, id, nombre, o, out) {
    const actual = this.cabeza(wt);
    if (!actual) {
      this.cambiarContenido(wt, this.arbolDe(id), 'merge');
      this.moverHead(wt, id, `merge ${nombre}: Fast-forward`);
      return void out.push(`Fast-forward a ${this.corto(id)}`);
    }
    if (this.esAncestro(id, actual)) return void out.push('Ya está actualizado.');
    this.exigirIndiceLimpio(wt, 'git merge');
    const avanceRapido = this.esAncestro(actual, id);
    if (o.squash) {
      const base = this.baseComun(actual, id);
      const conflictos = this.aplicarDiferencia(wt, this.arbolDe(base), this.arbolDe(id), nombre, 'merge', out);
      out.push('Commit de squash -- HEAD no se actualiza');
      if (conflictos.length) return { codigo: 1 };
      return void out.push('Los cambios están en staging: remátalos con "git commit".');
    }
    if (avanceRapido && !o.noff) {
      this.cambiarContenido(wt, this.arbolDe(id), 'merge');
      wt.origHead = actual;
      this.moverHead(wt, id, `merge ${nombre}: Fast-forward`);
      out.push(`Actualizando ${this.corto(actual)}..${this.corto(id)}`, 'Fast-forward');
      return this.estadistica(this.arbolDe(actual), this.arbolDe(id), out);
    }
    if (o.soloff) throw new Fallo('fatal: No es posible hacer fast-forward, abortando.', 128);
    const base = this.baseComun(actual, id);
    if (!base) throw new Fallo('fatal: rehusando fusionar historias no relacionadas', 128);
    const conflictos = this.aplicarDiferencia(wt, this.arbolDe(base), this.arbolDe(id), nombre, 'merge', out);
    const mensaje =
      o.mensaje || `Merge ${wt.repo.remotas[nombre] ? 'remote-tracking branch' : 'branch'} '${nombre}'${['main', 'master'].includes(wt.head.rama) ? '' : ` into ${wt.head.rama || 'HEAD'}`}`;
    wt.origHead = actual;
    if (conflictos.length) {
      wt.operacion = { tipo: 'merge', otro: id, nombre, mensaje };
      out.push('Fusión automática falló; arregla los conflictos y luego haz commit con el resultado.');
      return { codigo: 1 };
    }
    const { autor, email } = this.identidad();
    const nuevo = this.crearCommit({ arbol: wt.indice, padres: [actual, id], mensaje, autor, email, firma: this.firmaPara(wt) });
    this.moverHead(wt, nuevo, `merge ${nombre}: Merge made by the 'ort' strategy.`);
    out.push("Merge hecho por la estrategia 'ort'.");
    return this.estadistica(this.arbolDe(actual), this.arbolDe(nuevo), out);
  },

  /* ---------- Rebase ---------- */

  rebasar(wt, { sobre, desde, nombre, interactivo }, out) {
    this.exigirSinOperacion(wt, 'empezar un rebase');
    if (this.sucio(wt))
      throw new Fallo('error: no se puede hacer rebase: tienes cambios sin confirmar.\nayuda: haz commit o guárdalos con "git stash".');
    const actual = this.cabeza(wt);
    const pendientes = this.rango([actual], [desde])
      .reverse()
      .filter((id) => this.commit(id).padres.length < 2);
    const alDia = this.esAncestro(sobre, actual) && sobre === desde;
    if (alDia && !interactivo) return void out.push(`La rama actual ${wt.head.rama || 'HEAD'} está actualizada.`);
    const empezar = (pasos, salida) => {
      wt.operacion = { tipo: 'rebase', rama: wt.head.rama || null, origen: actual, sobre, nombre, pendientes: pasos, total: pasos.length, hechos: 0, actual: null, grupo: null };
      wt.origHead = actual;
      const primero = pasos[0];
      // Si el primer paso ya cuelga de la base, no hace falta moverse: se conservan los hashes.
      this.cambiarContenido(wt, this.arbolDe(sobre), 'rebase');
      wt.reflog.unshift({ id: sobre, previo: actual, motivo: `rebase (start): checkout ${nombre}` });
      wt.head = { id: sobre };
      return primero ? this.avanzarRebase(wt, salida) : this.terminarRebase(wt, salida);
    };
    if (!interactivo) return empezar(pendientes.map((id) => ({ accion: 'pick', id })), out);
    if (!pendientes.length) throw new Fallo('error: no hay commits que reorganizar en ese rango');
    const lista = pendientes.map((id) => `pick ${this.corto(id)} ${this.asunto(id)}`).join('\n');
    return {
      editor: {
        titulo: 'git-rebase-todo',
        texto: `${lista}

# Rebase de ${this.corto(sobre)}..${this.corto(actual)} sobre ${this.corto(sobre)} (${plural(pendientes.length, 'comando', 'comandos')})
#
# Cambia la palabra "pick" del principio de la línea por:
#   p, pick    usar el commit tal cual
#   r, reword  usar el commit, pero editar su mensaje
#   e, edit    usar el commit, pero parar para modificarlo
#   s, squash  unirlo al commit anterior y juntar los mensajes
#   f, fixup   unirlo al anterior y descartar su mensaje
#   d, drop    eliminar el commit
#
# Puedes reordenar las líneas: se ejecutan de arriba abajo.
# Si borras una línea, ESE COMMIT SE PIERDE.
`,
        guardar: (texto, salida) => empezar(this.leerPasos(texto), salida),
      },
    };
  },

  leerPasos(texto) {
    const acciones = { p: 'pick', r: 'reword', e: 'edit', s: 'squash', f: 'fixup', d: 'drop' };
    const pasos = [];
    for (const linea of texto.split('\n')) {
      const l = linea.trim();
      if (!l || l.startsWith('#')) continue;
      const [orden, hash] = l.split(/\s+/);
      const accion = acciones[orden] || (Object.values(acciones).includes(orden) ? orden : null);
      const id = hash && [...this.objetos.keys()].find((k) => k.startsWith(hash));
      if (!accion) throw new Fallo(`error: comando inválido '${orden}' en la lista del rebase. No se ha cambiado nada.`);
      if (!id) throw new Fallo(`error: no reconozco el commit '${hash || ''}' en la lista del rebase. No se ha cambiado nada.`);
      if (['squash', 'fixup'].includes(accion) && !pasos.some((p) => p.accion !== 'drop'))
        throw new Fallo(`error: no se puede hacer '${accion}' sin un commit previo al que unirlo. No se ha cambiado nada.`);
      pasos.push({ accion, id });
    }
    if (!pasos.length) throw new Fallo('error: nada que hacer');
    return pasos;
  },

  avanzarRebase(wt, out) {
    const op = wt.operacion;
    while (op.pendientes.length) {
      const paso = op.pendientes.shift();
      op.hechos++;
      const c = this.commit(paso.id);
      if (paso.accion === 'drop') continue;
      const enCabeza = !['squash', 'fixup'].includes(paso.accion) && c.padres[0] === this.cabeza(wt);
      if (enCabeza) {
        this.cambiarContenido(wt, c.arbol, 'rebase');
        this.moverHead(wt, c.id, `rebase (${paso.accion}): ${this.asunto(c.id)}`);
      } else {
        const etiqueta = `${this.corto(c.id)} (${this.asunto(c.id)})`;
        const conflictos = this.aplicarDiferencia(wt, this.arbolDe(c.padres[0]), c.arbol, etiqueta, 'rebase', out);
        if (conflictos.length) {
          op.actual = paso;
          out.push(
            Color.rojo(`error: no se pudo aplicar ${this.corto(c.id)}... ${this.asunto(c.id)}`),
            Color.amarillo('ayuda: Resuelve los conflictos, márcalos con "git add <archivo>" y ejecuta "git rebase --continue".'),
            Color.amarillo('ayuda: Para saltarte este commit usa "git rebase --skip".'),
            Color.amarillo('ayuda: Para volver al estado de antes del rebase usa "git rebase --abort".')
          );
          return { codigo: 1 };
        }
        if (!this.rutasDistintas(wt.indice, this.arbolDe(this.cabeza(wt))).length && this.rutasDistintas(this.arbolDe(c.padres[0]), c.arbol).length) {
          out.push(`descartando ${this.corto(c.id)} ${this.asunto(c.id)} -- sus cambios ya están en la base`);
          continue;
        }
        this.registrarPaso(wt, paso);
      }
      const pausa = this.pausaTrasPaso(wt, paso, out);
      if (pausa) return pausa;
    }
    return this.terminarRebase(wt, out);
  },

  /** Convierte el índice en commit según la acción del paso. */
  registrarPaso(wt, paso) {
    const op = wt.operacion;
    const c = this.commit(paso.id);
    const cabeza = this.commit(this.cabeza(wt));
    const datos = { arbol: wt.indice, firma: this.firmaPara(wt) };
    let id;
    if (paso.accion === 'squash' || paso.accion === 'fixup') {
      if (!op.grupo) op.grupo = { mensajes: [cabeza.mensaje], editar: false };
      if (paso.accion === 'squash') {
        op.grupo.mensajes.push(c.mensaje);
        op.grupo.editar = true;
      }
      id = this.crearCommit({ ...datos, padres: cabeza.padres, mensaje: op.grupo.mensajes.join('\n\n'), autor: cabeza.autor, email: cabeza.email });
    } else id = this.crearCommit({ ...datos, padres: [cabeza.id], mensaje: c.mensaje, autor: c.autor, email: c.email });
    this.moverHead(wt, id, `rebase (${paso.accion}): ${this.asunto(id)}`);
  },

  /** Devuelve una pausa (editor o parada) si el paso la necesita. */
  pausaTrasPaso(wt, paso, out) {
    const op = wt.operacion;
    const siguiente = op.pendientes[0];
    const sigueGrupo = siguiente && ['squash', 'fixup'].includes(siguiente.accion);
    const reescribir = (mensaje, salida) => {
      const c = this.commit(this.cabeza(wt));
      if (mensaje !== c.mensaje) this.moverHead(wt, this.crearCommit({ ...c, mensaje }), `rebase (reword): ${mensaje.split('\n')[0]}`);
      return this.avanzarRebase(wt, salida);
    };
    if (paso.accion === 'reword') return this.pedirMensaje(this.commit(this.cabeza(wt)).mensaje, reescribir, 'COMMIT_EDITMSG (reword)');
    if (paso.accion === 'edit') {
      out.push(
        `Detenido en ${this.corto(this.cabeza(wt))}  ${this.asunto(this.cabeza(wt))}`,
        'Puedes corregir el commit ahora con "git commit --amend"',
        'y, cuando termines, seguir con "git rebase --continue"'
      );
      return { codigo: 0 };
    }
    if (op.grupo && !sigueGrupo) {
      const { editar } = op.grupo;
      op.grupo = null;
      if (editar) return this.pedirMensaje(this.commit(this.cabeza(wt)).mensaje, reescribir, 'COMMIT_EDITMSG (squash)');
    }
    return null;
  },

  terminarRebase(wt, out) {
    const op = wt.operacion;
    const id = this.cabeza(wt);
    if (op.rama) {
      wt.repo.ramas[op.rama] = id;
      wt.head = { rama: op.rama };
      wt.reflog.unshift({ id, previo: id, motivo: `rebase (finish): returning to refs/heads/${op.rama}` });
    }
    wt.operacion = null;
    out.push(`Rebase aplicado satisfactoriamente y actualizado ${op.rama ? `refs/heads/${op.rama}` : 'HEAD'}.`);
  },

  /* ---------- Cherry-pick y revert comparten mecánica ---------- */

  avanzarSecuencia(wt, out) {
    const op = wt.operacion;
    while (op.pendientes.length) {
      const id = op.pendientes.shift();
      const c = this.commit(id);
      if (c.padres.length > 1 && !op.linea) {
        wt.operacion = null;
        throw new Fallo(
          `error: el commit ${this.corto(id)} es una fusión pero no se indicó la opción -m.\nayuda: "-m 1" conserva la línea principal, que suele ser lo que buscas.\nfatal: ${op.tipo} falló`,
          128
        );
      }
      op.actual = id;
      const padre = this.arbolDe(c.padres[(op.linea || 1) - 1]);
      const inverso = op.tipo === 'revert';
      const nombre = inverso ? `parent of ${this.corto(id)} (${this.asunto(id)})` : `${this.corto(id)} (${this.asunto(id)})`;
      let conflictos;
      try {
        conflictos = this.aplicarDiferencia(wt, inverso ? c.arbol : padre, inverso ? padre : c.arbol, nombre, op.tipo, out);
      } catch (e) {
        wt.operacion = null;
        throw e;
      }
      if (conflictos.length) {
        out.push(
          Color.rojo(`error: no se pudo ${inverso ? 'revertir' : 'aplicar'} ${this.corto(id)}... ${this.asunto(id)}`),
          Color.amarillo(`ayuda: Resuelve los conflictos, usa "git add <archivo>" y ejecuta "git ${op.tipo} --continue".`),
          Color.amarillo(`ayuda: Para cancelar y volver atrás, ejecuta "git ${op.tipo} --abort".`)
        );
        return { codigo: 1 };
      }
      if (op.sinCommit) continue;
      if (!this.estado(wt).preparados.length) out.push(`${this.corto(id)} no aporta cambios nuevos: se omite.`);
      else this.confirmarSecuencia(wt, out);
    }
    wt.operacion = null;
    return undefined;
  },

  confirmarSecuencia(wt, out) {
    const op = wt.operacion;
    const c = this.commit(op.actual);
    const inverso = op.tipo === 'revert';
    const propio = this.identidad();
    const mensaje = inverso
      ? `Revert "${this.asunto(c.id)}"\n\nThis reverts commit ${c.id}.`
      : c.mensaje + (op.anotar ? `\n\n(cherry picked from commit ${c.id})` : '');
    const previo = this.cabeza(wt);
    const id = this.crearCommit({
      arbol: wt.indice,
      padres: [previo],
      mensaje,
      autor: inverso ? propio.autor : c.autor,
      email: inverso ? propio.email : c.email,
      firma: this.firmaPara(wt),
    });
    this.moverHead(wt, id, `${op.tipo}: ${mensaje.split('\n')[0]}`);
    out.push(`[${wt.head.rama || 'HEAD desacoplada'} ${this.corto(id)}] ${mensaje.split('\n')[0]}`);
    this.estadistica(this.arbolDe(previo), wt.indice, out, true);
    op.actual = null;
  },

  secuenciar(tipo, args, out) {
    const wt = this.exigirArbol();
    const o = analizar(
      args,
      { n: 'sinCommit', 'no-commit': 'sinCommit', x: 'anotar', m: 'linea=', mainline: 'linea=', continue: 'continuar', abort: 'abortar', skip: 'saltar', 'no-edit': 'sinEditar', e: 'editar', edit: 'editar' },
      tipo
    );
    const op = wt.operacion;
    if (o.continuar || o.abortar || o.saltar) {
      if (!op || op.tipo !== tipo) throw new Fallo(`error: no hay ningún ${tipo} en curso`, 128);
      if (o.abortar) {
        wt.operacion = null;
        const origen = op.origen;
        this.restaurarTodo(wt, this.arbolDe(origen));
        if (this.cabeza(wt) !== origen) this.moverHead(wt, origen, `${tipo}: abort`);
        return undefined;
      }
      if (o.saltar) this.restaurarTodo(wt, this.arbolDe(this.cabeza(wt)));
      else {
        if (wt.conflictos.size) throw this.errorSinFusionar(wt);
        if (op.actual && this.estado(wt).preparados.length) this.confirmarSecuencia(wt, out);
      }
      return this.avanzarSecuencia(wt, out);
    }
    this.exigirSinOperacion(wt, `empezar un ${tipo}`);
    if (!o.resto.length) throw new Fallo(`uso: git ${tipo} <commit>...`, 129);
    this.exigirIndiceLimpio(wt, `git ${tipo}`);
    const ids = o.resto.flatMap((r) => {
      const m = r.match(/^(.+?)\.\.(.+)$/);
      if (!m) return [this.exigirRevision(wt, r)];
      const lista = this.rango([this.exigirRevision(wt, m[2])], [this.exigirRevision(wt, m[1])]);
      return tipo === 'revert' ? lista : lista.reverse();
    });
    wt.operacion = {
      tipo,
      pendientes: ids,
      actual: null,
      origen: this.cabeza(wt),
      sinCommit: o.sinCommit,
      anotar: o.anotar,
      linea: o.linea ? Number(o.linea[0]) : null,
    };
    wt.origHead = this.cabeza(wt);
    return this.avanzarSecuencia(wt, out);
  },

  errorSinFusionar(wt) {
    return new Fallo(
      `error: todavía hay archivos con conflictos:\n${[...wt.conflictos.keys()].map((r) => '\t' + r).join('\n')}\nayuda: Edítalos, quita los marcadores y márcalos como resueltos con "git add <archivo>".\nfatal: Saliendo porque existe un conflicto sin resolver.`,
      128
    );
  },

  /* ---------- Remotos ---------- */

  exigirRemoto(wt, nombre) {
    const url = wt.repo.remotos[nombre];
    if (!url)
      throw new Fallo(
        `fatal: '${nombre}' no parece ser un repositorio git\nfatal: No se pudo leer del repositorio remoto.\nayuda: conéctalo con "git remote add ${nombre} <url>"`,
        128
      );
    const remoto = this.remotos.get(url);
    if (!remoto) throw new Fallo(`remote: Repositorio no encontrado.\nfatal: repositorio '${url}' no encontrado`, 128);
    return remoto;
  },

  traer(wt, nombre, { podar = false } = {}, out) {
    const remoto = this.exigirRemoto(wt, nombre);
    const { repo } = wt;
    const lineas = [];
    for (const [rama, id] of Object.entries(remoto.ramas)) {
      const ref = `${nombre}/${rama}`;
      const previo = repo.remotas[ref];
      if (previo === id) continue;
      repo.remotas[ref] = id;
      const flecha = `${rama.padEnd(12)} -> ${ref}`;
      if (!previo) lineas.push(` * [nueva rama]      ${flecha}`);
      else if (this.esAncestro(previo, id)) lineas.push(`   ${this.corto(previo)}..${this.corto(id)}  ${flecha}`);
      else lineas.push(` + ${this.corto(previo)}...${this.corto(id)} ${flecha}  (actualización forzada)`);
    }
    for (const [t, v] of Object.entries(remoto.etiquetas)) {
      if (repo.etiquetas[t]) continue;
      repo.etiquetas[t] = { ...v };
      lineas.push(` * [nuevo tag]       ${t.padEnd(12)} -> ${t}`);
    }
    if (podar)
      for (const ref of Object.keys(repo.remotas)) {
        if (!ref.startsWith(nombre + '/') || remoto.ramas[ref.slice(nombre.length + 1)]) continue;
        delete repo.remotas[ref];
        lineas.push(` - [eliminado]       (nada)       -> ${ref}`);
      }
    if (lineas.length) out.push(`Desde ${remoto.url.replace(/\.git$/, '')}`, ...lineas);
    return remoto;
  },

  clonar(url, raiz, out) {
    const remoto = this.remotos.get(url) || this.remotos.get(url + '.git') || this.remotos.get(url.replace(/\.git$/, ''));
    if (!remoto) {
      const disponibles = [...this.remotos.keys()];
      throw new Fallo(
        `remote: Repositorio no encontrado.\nfatal: repositorio '${url}' no encontrado` +
          (disponibles.length ? `\nayuda: en este entorno existe:\n${disponibles.map((u) => '\t' + u).join('\n')}` : ''),
        128
      );
    }
    const wt = this.crearRepo(raiz, remoto.principal);
    wt.repo.remotos.origin = remoto.url;
    for (const [rama, id] of Object.entries(remoto.ramas)) wt.repo.remotas[`origin/${rama}`] = id;
    for (const [t, v] of Object.entries(remoto.etiquetas)) wt.repo.etiquetas[t] = { ...v };
    const id = remoto.ramas[remoto.principal];
    if (id) {
      this.cambiarContenido(wt, this.arbolDe(id), 'clone');
      this.moverHead(wt, id, `clone: from ${remoto.url}`);
      wt.repo.seguimiento[remoto.principal] = `origin/${remoto.principal}`;
    } else out.push('advertencia: Parece que has clonado un repositorio sin contenido.');
    return wt;
  },

  /** Rutas de submódulos declarados en .gitmodules: [{ruta, url}]. */
  submodulos(wt) {
    const texto = this.trabajo(wt)['.gitmodules'] || '';
    return texto
      .split('[submodule')
      .slice(1)
      .map((b) => ({ ruta: (b.match(/path = (.+)/) || [])[1], url: (b.match(/url = (.+)/) || [])[1] }))
      .filter((s) => s.ruta && s.url);
  },
});

/* ---------- Dibujo ASCII para git log --graph ---------- */
function grafoAscii(commits, describir, out) {
  const tintes = [Color.rojo, Color.verde, Color.amarillo, Color.azul, Color.magenta];
  const pinta = (i, s) => tintes[i % tintes.length](s);
  const barras = (n) => Array.from({ length: n }, (_, i) => pinta(i, '|'));
  const visibles = new Set(commits.map((c) => c.id));
  const columnas = [];
  for (const c of commits) {
    let col = columnas.indexOf(c.id);
    if (col < 0) col = columnas.push(c.id) - 1;
    // Varias líneas que llegan al mismo commit se juntan antes de dibujarlo.
    for (let dup = columnas.indexOf(c.id, col + 1); dup > 0; dup = columnas.indexOf(c.id, col + 1)) {
      out.push(barras(dup).join(' ') + pinta(dup, '/') + (columnas.length > dup + 1 ? ' ' + barras(columnas.length - dup - 1).join(' ') : ''));
      columnas.splice(dup, 1);
    }
    const [primera, ...resto] = describir(c);
    out.push(`${columnas.map((_, i) => (i === col ? '*' : pinta(i, '|'))).join(' ')} ${primera}`);
    const padres = c.padres.filter((p) => visibles.has(p));
    columnas.splice(col, 1, ...padres);
    if (padres.length > 1) out.push(barras(col + 1).join(' ') + pinta(col + 1, '\\') + (columnas.length > col + 2 ? ' ' + barras(columnas.length - col - 2).join(' ') : ''));
    for (const l of resto) out.push(`${barras(columnas.length).join(' ')} ${l}`);
  }
}

/* ---------- Subcomandos ---------- */
Simulador.git = {
  help(args, out) {
    const [cmd] = args;
    if (!cmd) {
      out.push(Color.negrita('Subcomandos de Git que entiende este simulador'));
      for (const [n, [resumen]] of Object.entries(AYUDA_GIT)) out.push(`  ${n.padEnd(14)} ${resumen}`);
      out.push('', 'Escribe "git help <orden>" para ver ejemplos de uso.');
      return;
    }
    if (!Object.hasOwn(AYUDA_GIT, cmd)) throw new Fallo(`No hay ayuda para '${cmd}'. Escribe "git help" para ver la lista.`);
    const [resumen, formas] = AYUDA_GIT[cmd];
    out.push(Color.negrita(`git ${cmd}`) + ` · ${resumen}`, '', ...formas.map((f) => '  ' + f));
  },

  init(args, out) {
    const o = analizar(args, { b: 'rama=', 'initial-branch': 'rama=', q: 'silencio', quiet: 'silencio' }, 'init');
    const raiz = this.abs(o.resto[0] || '.');
    if (this.arboles.has(raiz)) return void out.push(`Reinicializado el repositorio Git existente en ${this.mostrar(raiz)}/.git/`);
    this.crearRepo(raiz, o.rama ? o.rama[0] : this.configurado('init.defaultbranch', null) || 'main');
    out.push(`Inicializado repositorio Git vacío en ${this.mostrar(raiz)}/.git/`);
    return undefined;
  },

  config(args, out) {
    // Admite la sintaxis clásica (--get, --list) y la de subcomandos (get, set, list, unset).
    let lista = args.filter((a) => a !== '--append' && a !== '--add');
    const global = lista.includes('--global') || lista.includes('--system');
    const local = lista.includes('--local');
    lista = lista.filter((a) => !['--global', '--system', '--local'].includes(a));
    let accion = null;
    const equivalencias = { '--list': 'list', '-l': 'list', '--get': 'get', '--unset': 'unset', list: 'list', get: 'get', set: 'set', unset: 'unset' };
    if (Object.hasOwn(equivalencias, lista[0])) accion = equivalencias[lista.shift()];
    if (lista[0] && lista[0].startsWith('-')) throw new Fallo(`error: opción desconocida \`${lista[0]}'`, 129);
    const [clave, valor] = lista;
    const wt = this.arbolActual();
    if (accion === 'list') {
      const pares = { ...(local ? {} : this.configGlobal), ...(global || !wt ? {} : wt.repo.config) };
      for (const [k, v] of Object.entries(pares)) out.push(`${k}=${v}`);
      return undefined;
    }
    if (!clave) throw new Fallo('uso: git config [--global] <clave> [<valor>]', 129);
    if (!/^[\w-]+\..+/.test(clave)) throw new Fallo(`error: la clave no contiene una sección: ${clave}`);
    const k = clave.toLowerCase();
    if (accion === 'get' || (valor === undefined && accion === null)) {
      const v = global ? this.configGlobal[k] : this.configurado(k);
      if (v === undefined) return { codigo: 1 };
      return void out.push(v);
    }
    if (!global) this.exigirArbol();
    const almacen = global ? this.configGlobal : wt.repo.config;
    if (accion === 'unset') delete almacen[k];
    else if (valor === undefined) throw new Fallo(`error: falta el valor para ${clave}`, 129);
    else almacen[k] = valor;
    return undefined;
  },

  status(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { s: 'breve', short: 'breve', porcelain: 'breve=?', b: 'rama', branch: 'rama', u: 'x', long: 'x' }, 'status');
    const e = this.estado(wt);
    // Una carpeta completamente nueva se muestra una sola vez, como carpeta/
    const seguidas = Object.keys(wt.indice);
    const nuevos = [
      ...new Set(
        e.nuevos.map((r) => {
          const partes = r.split('/');
          for (let i = 1; i < partes.length; i++) {
            const carpeta = partes.slice(0, i).join('/') + '/';
            if (!seguidas.some((s) => s.startsWith(carpeta))) return carpeta;
          }
          return r;
        })
      ),
    ];
    if (o.breve) {
      if (o.rama) out.push(`## ${Color.verde(wt.head.rama || 'HEAD (sin rama)')}`);
      const letras = new Map();
      const anotar = (r, i, l) => letras.set(r, Object.assign(letras.get(r) || [' ', ' '], { [i]: l }));
      e.preparados.forEach((p) => anotar(p.de ? `${p.de} -> ${p.ruta}` : p.ruta, 0, p.tipo));
      e.cambios.forEach((p) => anotar(p.ruta, 1, p.tipo));
      e.conflictos.forEach((p) => letras.set(p.ruta, p.tipo === 'agregado' ? ['A', 'A'] : ['U', 'U']));
      for (const [r, [x, y]] of [...letras].sort((a, b) => (a[0] < b[0] ? -1 : 1))) out.push(`${Color.verde(x)}${Color.rojo(y)} ${r}`);
      nuevos.forEach((r) => out.push(`${Color.rojo('??')} ${r}`));
      return;
    }
    const op = wt.operacion;
    if (op && op.tipo === 'rebase') {
      out.push(Color.rojo('rebase en progreso; ') + `sobre ${this.corto(op.sobre)}`, `Has completado ${op.hechos} de ${op.total} pasos.`);
    } else out.push(wt.head.rama ? `En la rama ${wt.head.rama}` : Color.rojo(`HEAD desacoplada en ${this.corto(wt.head.id)}`));
    out.push(...this.seguimiento(wt));
    if (op && op.tipo !== 'rebase') {
      if (op.tipo === 'merge')
        out.push('', wt.conflictos.size ? 'Tienes rutas no fusionadas.\n  (arregla los conflictos y ejecuta "git commit")\n  (usa "git merge --abort" para cancelar la fusión)' : 'Todos los conflictos resueltos, pero sigues fusionando.\n  (usa "git commit" para concluir la fusión)');
      else out.push('', `Estás en medio de un ${op.tipo}.\n  (usa "git ${op.tipo} --continue" cuando resuelvas los conflictos)\n  (usa "git ${op.tipo} --abort" para cancelar)`);
    }
    if (wt.bisect) out.push('', `Estás en medio de una bisección${wt.bisect.inicio.rama ? `, que empezó en la rama '${wt.bisect.inicio.rama}'` : ''}.\n  (usa "git bisect reset" para volver a la rama original)`);
    if (!this.cabeza(wt)) out.push('', 'No hay commits todavía');
    const nombre = { A: 'nuevo archivo: ', M: 'modificado:    ', D: 'borrado:       ', R: 'renombrado:    ' };
    if (e.preparados.length) {
      out.push('', 'Cambios a ser confirmados:', this.cabeza(wt) ? '  (usa "git restore --staged <archivo>..." para sacar del área de staging)' : '  (usa "git rm --cached <archivo>..." para sacar del área de staging)');
      e.preparados.forEach((p) => out.push('\t' + Color.verde(nombre[p.tipo] + (p.de ? `${p.de} -> ` : '') + p.ruta)));
    }
    if (e.conflictos.length) {
      out.push('', 'Rutas no fusionadas:', '  (usa "git add <archivo>..." para marcar una resolución)');
      e.conflictos.forEach((p) => out.push('\t' + Color.rojo(`${{ borrado: 'borrado en un lado:   ', agregado: 'agregado por ambos:   ' }[p.tipo] || 'modificado por ambos: '}${p.ruta}`)));
    }
    if (e.cambios.length) {
      out.push('', 'Cambios no preparados para el commit:', '  (usa "git add <archivo>..." para incluirlos en el commit)', '  (usa "git restore <archivo>..." para descartar los cambios)');
      e.cambios.forEach((p) => out.push('\t' + Color.rojo(nombre[p.tipo] + p.ruta)));
    }
    if (nuevos.length) {
      out.push('', 'Archivos sin seguimiento:', '  (usa "git add <archivo>..." para incluirlos en el commit)');
      nuevos.forEach((r) => out.push('\t' + Color.rojo(r)));
    }
    if (!e.preparados.length) {
      out.push('');
      if (e.cambios.length || e.conflictos.length) out.push('sin cambios agregados al commit (usa "git add" o "git commit -a")');
      else if (nuevos.length) out.push('no hay nada agregado al commit pero hay archivos sin seguimiento presentes (usa "git add" para hacerles seguimiento)');
      else out.push(this.cabeza(wt) ? 'nada para hacer commit, el árbol de trabajo está limpio' : 'no hay nada para confirmar (crea o copia archivos y usa "git add" para hacerles seguimiento)');
    }
  },

  add(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { A: 'todo', all: 'todo', u: 'seguidos', update: 'seguidos', f: 'forzar', force: 'forzar', n: 'simular', 'dry-run': 'simular', v: 'detalle', verbose: 'detalle', p: 'parche', patch: 'parche' }, 'add');
    if (o.parche)
      throw new Fallo('El modo interactivo -p no está simulado. En Git real te muestra cada fragmento del diff\ny te pregunta si quieres prepararlo: perfecto para dividir un cambio en varios commits.');
    const specs = [...o.resto, ...(o.tras || [])];
    if (!specs.length && !o.todo && !o.seguidos)
      throw new Fallo('Nada especificado, nada agregado.\nayuda: ¿Quizá quisiste decir "git add ."?');
    const disco = this.trabajo(wt);
    const reglas = disco['.gitignore'];
    const candidatas = [...new Set([...Object.keys(disco), ...Object.keys(wt.indice), ...wt.conflictos.keys()])];
    const seguida = (r) => wt.indice[r] !== undefined || wt.conflictos.has(r);
    const elegidas = new Set(specs.length ? [] : candidatas);
    for (const s of specs) {
      const halladas = this.seleccionar(wt, s, candidatas);
      if (!halladas.length && this.abs(s) !== wt.raiz && !this.esCarpeta(this.abs(s)))
        throw new Fallo(`fatal: la ruta especificada '${s}' no concordó con ningún archivo`, 128);
      const bloqueadas = halladas.filter((r) => !seguida(r) && Texto.ignorada(r, reglas));
      if (halladas.length && bloqueadas.length === halladas.length && !o.forzar && this.abs(s) !== wt.raiz)
        throw new Fallo(`Las siguientes rutas son ignoradas por tu archivo .gitignore:\n${bloqueadas.join('\n')}\nayuda: Usa -f si de verdad quieres agregarlas.`);
      halladas.forEach((r) => elegidas.add(r));
    }
    for (const r of [...elegidas].sort()) {
      if (!seguida(r) && (o.seguidos || (!o.forzar && Texto.ignorada(r, reglas)))) continue;
      if (disco[r] === wt.indice[r] && !wt.conflictos.has(r)) continue;
      if (o.simular || o.detalle) out.push(`${disco[r] === undefined ? 'remove' : 'add'} '${r}'`);
      if (o.simular) continue;
      if (wt.conflictos.has(r) && /^(<{7} |>{7} )/m.test(disco[r] || ''))
        out.push(Color.amarillo(`aviso del simulador: ${r} aún contiene marcadores de conflicto (<<<<<<<). Git no te lo impide, pero revísalo.`));
      if (disco[r] === undefined) delete wt.indice[r];
      else wt.indice[r] = disco[r];
      wt.conflictos.delete(r);
    }
  },

  commit(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(
      args,
      { m: 'mensaje=', message: 'mensaje=', a: 'todo', all: 'todo', amend: 'enmendar', 'no-edit': 'sinEditar', 'allow-empty': 'vacio', S: 'firmar', 'gpg-sign': 'firmar', n: 'saltar', 'no-verify': 'saltar', s: 'visto', signoff: 'visto', v: 'x', q: 'x' },
      'commit'
    );
    if (o.resto.length) throw new Fallo(`error: la ruta especificada '${o.resto[0]}' no concordó con ningún archivo.\nayuda: si el mensaje tiene espacios, ponlo entre comillas: git commit -m "mi mensaje"`);
    if (wt.conflictos.size) throw this.errorSinFusionar(wt);
    const op = wt.operacion;
    const previo = this.cabeza(wt);
    if (o.enmendar && !previo) throw new Fallo('fatal: No tienes nada que enmendar.', 128);
    if (o.enmendar && op && op.tipo !== 'rebase') throw new Fallo(`fatal: Estás en medio de un ${op.tipo} -- no puedes enmendar.`, 128);
    if (o.todo) {
      const disco = this.trabajo(wt);
      for (const r of Object.keys(wt.indice)) {
        if (disco[r] === undefined) delete wt.indice[r];
        else wt.indice[r] = disco[r];
      }
    }
    this.identidad();
    const firma = this.firmaPara(wt, o.firmar);
    const fusionando = op && op.tipo === 'merge';
    const hayCambios = this.rutasDistintas(wt.indice, this.arbolDe(previo)).length > 0;
    if (!hayCambios && !o.vacio && !fusionando && !o.enmendar) {
      Simulador.git.status.call(this, [], out);
      return { codigo: 1 };
    }
    if (!o.saltar) this.lanzarHook(wt, 'pre-commit', null, out);
    const original = op && op.actual ? this.commit(op.actual.id || op.actual).mensaje : '';
    const porDefecto = o.enmendar ? this.commit(previo).mensaje : fusionando ? op.mensaje : original;
    const rematar = (mensaje, salida) => {
      const texto = o.visto ? `${mensaje}\n\nSigned-off-by: ${this.configurado('user.name')} <${this.configurado('user.email')}>` : mensaje;
      this.confirmar(wt, texto, { enmendar: o.enmendar, firma, saltarHooks: o.saltar, padres: fusionando ? [previo, op.otro] : null }, salida);
      if (op) op.actual = null;
      if (fusionando) wt.operacion = null;
      else if (op && op.tipo !== 'rebase' && !op.pendientes.length) wt.operacion = null;
    };
    if (o.mensaje) {
      const mensaje = this.limpiarMensaje(o.mensaje.join('\n\n'));
      if (!mensaje) throw new Fallo('Abortando commit debido a un mensaje de commit vacío.');
      return rematar(mensaje, out);
    }
    if (o.sinEditar && porDefecto) return rematar(porDefecto, out);
    return this.pedirMensaje(porDefecto, rematar);
  },

  log(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(
      args,
      { oneline: 'corto', graph: 'grafo', all: 'todas', n: 'limite=', 'max-count': 'limite=', '#': 'numero', stat: 'stat', p: 'parche', patch: 'parche', author: 'autor=', grep: 'buscar=', S: 'contenido=', decorate: 'x=?', pretty: 'formato=?', format: 'formato=?', 'show-signature': 'firma', reverse: 'inverso', merges: 'fusiones', 'no-merges': 'sinFusiones', follow: 'x', 'first-parent': 'principal', 'abbrev-commit': 'x' },
      'log'
    );
    const rutas = [...(o.tras || [])];
    const incluir = [];
    const excluir = [];
    for (const r of o.resto) {
      const tres = r.match(/^(.*?)\.\.\.(.*)$/);
      const dos = r.match(/^(.*?)\.\.(.*)$/);
      if (tres) {
        const [a, b] = [this.exigirRevision(wt, tres[1] || 'HEAD'), this.exigirRevision(wt, tres[2] || 'HEAD')];
        incluir.push(a, b);
        excluir.push(this.baseComun(a, b));
      } else if (dos) {
        excluir.push(this.exigirRevision(wt, dos[1] || 'HEAD'));
        incluir.push(this.exigirRevision(wt, dos[2] || 'HEAD'));
      } else if (r.startsWith('^')) excluir.push(this.exigirRevision(wt, r.slice(1)));
      else if (!this.resolver(wt, r) && this.archivos.has(this.abs(r))) rutas.push(r);
      else incluir.push(this.exigirRevision(wt, r));
    }
    if (o.todas) incluir.push(...Object.values(wt.repo.ramas), ...Object.values(wt.repo.remotas), ...Object.values(wt.repo.etiquetas).map((t) => t.id));
    if (!incluir.length) incluir.push(this.exigirRevision(wt, 'HEAD'));
    let lista = this.rango(incluir, excluir).map((id) => this.commit(id));
    if (o.principal) {
      const linea = new Set();
      for (let id = incluir[0]; id; id = this.commit(id).padres[0]) linea.add(id);
      lista = lista.filter((c) => linea.has(c.id));
    }
    const padre = (c) => this.arbolDe(c.padres[0]);
    if (o.autor) lista = lista.filter((c) => normalizar(`${c.autor} <${c.email}>`).includes(normalizar(o.autor[0])));
    if (o.buscar) lista = lista.filter((c) => new RegExp(o.buscar[0], 'i').test(c.mensaje));
    if (o.fusiones) lista = lista.filter((c) => c.padres.length > 1);
    if (o.sinFusiones) lista = lista.filter((c) => c.padres.length < 2);
    if (o.contenido) {
      const veces = (arbol) => Object.values(arbol).join('\n').split(o.contenido[0]).length;
      lista = lista.filter((c) => veces(c.arbol) !== veces(padre(c)));
    }
    if (rutas.length)
      lista = lista.filter((c) => {
        const tocadas = this.rutasDistintas(padre(c), c.arbol);
        return c.padres.length < 2 && rutas.some((r) => this.seleccionar(wt, r, tocadas).length);
      });
    const limite = o.numero || (o.limite && Number(o.limite[0]));
    if (limite) lista = lista.slice(0, limite);
    if (o.inverso) lista.reverse();
    const formato = typeof o.formato === 'string' ? o.formato : null;
    if (formato === 'oneline') o.corto = true;
    const plantilla = formato && formato.includes('%') ? formato.replace(/^(t?format:)/, '') : null;
    const describir = (c) => {
      const l = [];
      if (plantilla) {
        const campos = { H: c.id, h: this.corto(c.id), s: this.asunto(c.id), an: c.autor, ae: c.email, ad: this.fecha(c.fecha), as: this.fecha(c.fecha, true), ar: this.hace(c.fecha), d: Color.quitar(this.decoracion(wt, c.id)), n: '\n', 'G?': c.firma ? 'G' : 'N' };
        l.push(...plantilla.replace(/%C(\([^)]*\)|\w+)/g, '').replace(/%(an|ae|ad|as|ar|G\?|[Hhsdn])/g, (_, k) => campos[k]).split('\n'));
      } else if (o.corto) l.push(Color.amarillo(this.corto(c.id)) + this.decoracion(wt, c.id) + ` ${this.asunto(c.id)}`);
      else l.push(...this.cabeceraCommit(wt, c.id, o.firma), '');
      if ((o.stat || o.parche) && c.padres.length < 2) {
        this.imprimirDiff(padre(c), c.arbol, this.rutasDistintas(padre(c), c.arbol), o.stat ? 'stat' : null, l);
        if (!o.corto) l.push('');
      }
      return l;
    };
    if (o.grafo) grafoAscii(lista, describir, out);
    else lista.forEach((c) => out.push(...describir(c)));
    if (out[out.length - 1] === '') out.pop();
  },

  show(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { stat: 'stat', 'name-only': 'nombres', oneline: 'corto', 'show-signature': 'firma', s: 'sinDiff', 'no-patch': 'sinDiff' }, 'show');
    const objetivo = o.resto[0] || 'HEAD';
    const m = objetivo.match(/^(.+?):(.+)$/);
    if (m) {
      const contenido = this.arbolDe(this.exigirRevision(wt, m[1]))[m[2]];
      if (contenido === undefined) throw new Fallo(`fatal: la ruta '${m[2]}' no existe en '${m[1]}'`, 128);
      return void out.push(...Texto.lineas(contenido));
    }
    const etiqueta = wt.repo.etiquetas[objetivo];
    if (etiqueta && etiqueta.mensaje) out.push(Color.amarillo(`tag ${objetivo}`), `Etiquetado por: ${etiqueta.autor}`, '', etiqueta.mensaje, '');
    const id = this.exigirRevision(wt, objetivo);
    const c = this.commit(id);
    if (o.corto) out.push(Color.amarillo(this.corto(id)) + this.decoracion(wt, id) + ` ${this.asunto(id)}`);
    else out.push(...this.cabeceraCommit(wt, id, o.firma), '');
    if (c.padres.length < 2 && !o.sinDiff) {
      const padre = this.arbolDe(c.padres[0]);
      this.imprimirDiff(padre, c.arbol, this.rutasDistintas(padre, c.arbol), o.stat ? 'stat' : o.nombres ? 'nombres' : null, out);
    }
    return undefined;
  },

  diff(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { staged: 'stage', cached: 'stage', stat: 'stat', 'name-only': 'nombres', 'name-status': 'estado', 'word-diff': 'x=?', w: 'x' }, 'diff');
    const rutas = [...(o.tras || [])];
    const revs = [];
    for (const r of o.resto) {
      const tres = r.match(/^(.*?)\.\.\.(.*)$/);
      const dos = r.match(/^(.*?)\.\.(.*)$/);
      if (tres) {
        const b = this.exigirRevision(wt, tres[2] || 'HEAD');
        revs.push(this.baseComun(this.exigirRevision(wt, tres[1] || 'HEAD'), b), b);
      } else if (dos && !this.archivos.has(this.abs(r))) revs.push(this.exigirRevision(wt, dos[1] || 'HEAD'), this.exigirRevision(wt, dos[2] || 'HEAD'));
      else if (this.resolver(wt, r)) revs.push(this.resolver(wt, r));
      else if (this.esCarpeta(this.abs(r)) || this.archivos.has(this.abs(r)) || wt.indice[r] !== undefined) rutas.push(r);
      else this.exigirRevision(wt, r);
    }
    const disco = this.trabajo(wt);
    const seguido = Object.fromEntries(Object.entries(disco).filter(([r]) => wt.indice[r] !== undefined || wt.conflictos.has(r)));
    let a;
    let b;
    if (o.stage) [a, b] = [this.arbolDe(revs[0] || this.cabeza(wt)), wt.indice];
    else if (revs.length >= 2) [a, b] = [this.arbolDe(revs[0]), this.arbolDe(revs[1])];
    else if (revs.length === 1) [a, b] = [this.arbolDe(revs[0]), seguido];
    else [a, b] = [wt.indice, seguido];
    let distintas = this.rutasDistintas(a, b);
    if (rutas.length) distintas = [...new Set(rutas.flatMap((r) => this.seleccionar(wt, r, distintas)))];
    this.imprimirDiff(a, b, distintas, o.stat ? 'stat' : o.nombres ? 'nombres' : o.estado ? 'estado' : null, out);
  },

  restore(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { staged: 'stage', S: 'stage', worktree: 'trabajo', W: 'trabajo', source: 'origen=', s: 'origen=', ours: 'nuestro', theirs: 'suyo' }, 'restore');
    const specs = [...o.resto, ...(o.tras || [])];
    if (!specs.length) throw new Fallo('fatal: debes especificar la(s) ruta(s) a restaurar', 128);
    if (o.nuestro || o.suyo) return this.elegirLado(wt, specs, o.nuestro, out);
    const origen = o.origen ? this.arbolDe(this.exigirRevision(wt, o.origen[0])) : o.stage ? this.arbolDe(this.cabeza(wt)) : { ...wt.indice };
    const candidatas = [...new Set([...Object.keys(origen), ...Object.keys(wt.indice)])];
    for (const s of specs) {
      const halladas = this.seleccionar(wt, s, candidatas);
      if (!halladas.length && s !== '.') throw new Fallo(`error: la ruta especificada '${s}' no concordó con ningún archivo conocido por git`);
      for (const r of halladas) {
        if (wt.conflictos.has(r) && !o.stage && !o.origen) throw new Fallo(`error: la ruta '${r}' no está fusionada`);
        if (o.stage) {
          if (origen[r] === undefined) delete wt.indice[r];
          else wt.indice[r] = origen[r];
        }
        if (!o.stage || o.trabajo) this.volcar(wt, r, origen[r]);
      }
    }
    return undefined;
  },

  rm(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { cached: 'indice', r: 'recursivo', f: 'forzar', force: 'forzar', q: 'x' }, 'rm');
    const specs = [...o.resto, ...(o.tras || [])];
    if (!specs.length) throw new Fallo('fatal: No se indicó ninguna ruta. ¿Qué archivos debo eliminar?', 128);
    const base = this.arbolDe(this.cabeza(wt));
    const disco = this.trabajo(wt);
    for (const s of specs) {
      const halladas = this.seleccionar(wt, s, [...Object.keys(wt.indice), ...wt.conflictos.keys()]);
      if (!halladas.length) throw new Fallo(`fatal: la ruta especificada '${s}' no concordó con ningún archivo`, 128);
      if (this.esCarpeta(this.abs(s)) && !o.recursivo) throw new Fallo(`fatal: no se elimina '${s}' de forma recursiva sin -r`, 128);
      for (const r of new Set(halladas)) {
        if (!o.forzar && !o.indice && disco[r] !== undefined && !wt.conflictos.has(r) && (disco[r] !== wt.indice[r] || wt.indice[r] !== base[r]))
          throw new Fallo(`error: '${r}' tiene cambios sin confirmar\n(usa --cached para conservar el archivo en disco, o -f para forzar su eliminación)`);
        delete wt.indice[r];
        wt.conflictos.delete(r);
        if (!o.indice) this.volcar(wt, r, undefined);
        out.push(`rm '${r}'`);
      }
    }
  },

  mv(args) {
    const wt = this.exigirArbol();
    const [de, a] = args.filter((x) => !x.startsWith('-'));
    if (!a) throw new Fallo('uso: git mv <origen> <destino>', 129);
    const relativa = (p) => this.abs(p).slice(wt.raiz.length + 1);
    const origen = relativa(de);
    if (wt.indice[origen] === undefined) throw new Fallo(`fatal: no está bajo control de versiones, origen=${de}, destino=${a}`, 128);
    const destino = this.esCarpeta(this.abs(a)) ? `${relativa(a)}/${origen.split('/').pop()}` : relativa(a);
    if (this.trabajo(wt)[destino] !== undefined) throw new Fallo(`fatal: el destino ya existe: ${a}`, 128);
    const contenido = this.archivos.get(`${wt.raiz}/${origen}`);
    wt.indice[destino] = wt.indice[origen];
    delete wt.indice[origen];
    this.volcar(wt, destino, contenido);
    this.volcar(wt, origen, undefined);
  },

  clean(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { n: 'simular', 'dry-run': 'simular', f: 'forzar', force: 'forzar', d: 'carpetas', x: 'ignorados' }, 'clean');
    if (!o.simular && !o.forzar) throw new Fallo('fatal: clean.requireForce es true: necesitas -f para borrar de verdad (o -n para ver qué borraría)', 128);
    const e = this.estado(wt);
    for (const r of [...e.nuevos, ...(o.ignorados ? e.ignorados : [])]) {
      if (r.includes('/') && !o.carpetas) continue;
      out.push(`${o.simular ? 'Sería eliminado' : 'Eliminando'} ${r}`);
      if (!o.simular) this.volcar(wt, r, undefined);
    }
  },

  'ls-files'(args, out) {
    out.push(...Object.keys(this.exigirArbol().indice).sort());
  },

  'rev-parse'(args, out) {
    const wt = this.exigirArbol();
    const [ref] = args.filter((a) => !a.startsWith('--'));
    if (args.includes('--show-toplevel')) return void out.push(wt.raiz);
    if (args.includes('--abbrev-ref')) return void out.push(ref === 'HEAD' ? wt.head.rama || 'HEAD' : ref);
    const id = this.exigirRevision(wt, ref || 'HEAD');
    out.push(args.includes('--short') ? this.corto(id) : id);
    return undefined;
  },

  shortlog(args, out) {
    const wt = this.exigirArbol();
    const grupos = new Map();
    for (const id of this.rango([this.exigirRevision(wt, 'HEAD')])) {
      const c = this.commit(id);
      grupos.set(c.autor, [...(grupos.get(c.autor) || []), this.asunto(id)]);
    }
    const breve = args.some((a) => /^-\w*s/.test(a));
    for (const [autor, asuntos] of [...grupos].sort((a, b) => b[1].length - a[1].length)) {
      if (breve) out.push(`${String(asuntos.length).padStart(6)}\t${autor}`);
      else out.push(`${autor} (${asuntos.length}):`, ...asuntos.reverse().map((x) => '      ' + x), '');
    }
  },

  branch(args, out) {
    const wt = this.exigirArbol();
    const { repo } = wt;
    const o = analizar(
      args,
      { a: 'todas', all: 'todas', r: 'remotas', remotes: 'remotas', v: 'detalle', verbose: 'detalle', d: 'borrar', delete: 'borrar', D: 'borrarForzado', m: 'renombrar', move: 'renombrar', M: 'renombrarForzado', f: 'forzar', force: 'forzar', 'show-current': 'actual', merged: 'fusionadas', 'no-merged': 'sinFusionar', u: 'upstream=', 'set-upstream-to': 'upstream=', 'unset-upstream': 'sinUpstream', list: 'x', l: 'x' },
      'branch'
    );
    const [nombre, segundo] = o.resto;
    if (o.actual) return void (wt.head.rama && out.push(wt.head.rama));
    if (o.upstream) {
      const rama = nombre || wt.head.rama;
      if (!repo.remotas[o.upstream[0]]) throw new Fallo(`fatal: la rama de upstream '${o.upstream[0]}' no existe\nayuda: descárgala antes con "git fetch"`, 128);
      repo.seguimiento[rama] = o.upstream[0];
      return void out.push(`rama '${rama}' configurada para rastrear '${o.upstream[0]}'.`);
    }
    if (o.sinUpstream) return void delete repo.seguimiento[nombre || wt.head.rama];
    if (o.borrar || o.borrarForzado) {
      if (!o.resto.length) throw new Fallo('fatal: el nombre de la rama es obligatorio', 128);
      for (const rama of o.resto) {
        if (o.remotas) {
          if (!repo.remotas[rama]) throw new Fallo(`error: rama de rastreo remoto '${rama}' no encontrada.`);
          delete repo.remotas[rama];
          out.push(`Eliminada la rama de rastreo remoto ${rama}.`);
          continue;
        }
        const id = repo.ramas[rama];
        if (!id) throw new Fallo(`error: rama '${rama}' no encontrada.`);
        const enUso = [...this.arboles.values()].find((w) => w.repo === repo && w.head.rama === rama);
        if (enUso) throw new Fallo(`error: no se puede eliminar la rama '${rama}', que está en uso en '${this.mostrar(enUso.raiz)}'\nayuda: cámbiate antes a otra rama con "git switch"`);
        const integrada = this.esAncestro(id, this.cabeza(wt)) || this.esAncestro(id, repo.remotas[repo.seguimiento[rama]]);
        if (!integrada && !o.borrarForzado && !o.forzar)
          throw new Fallo(`error: la rama '${rama}' no ha sido fusionada completamente.\nayuda: Si estás seguro de querer borrarla, ejecuta 'git branch -D ${rama}'`);
        delete repo.ramas[rama];
        delete repo.seguimiento[rama];
        out.push(`Eliminada la rama ${rama} (era ${this.corto(id)}).`);
      }
      return undefined;
    }
    if (o.renombrar || o.renombrarForzado) {
      const [vieja, nueva] = segundo ? [nombre, segundo] : [wt.head.rama, nombre];
      if (!nueva) throw new Fallo('fatal: falta el nombre nuevo de la rama', 128);
      if (!repo.ramas[vieja] && wt.head.rama !== vieja) throw new Fallo(`error: no existe una rama llamada '${vieja}'`);
      if (repo.ramas[nueva] && !o.renombrarForzado) throw new Fallo(`fatal: una rama llamada '${nueva}' ya existe`, 128);
      if (repo.ramas[vieja]) repo.ramas[nueva] = repo.ramas[vieja];
      if (vieja !== nueva) delete repo.ramas[vieja];
      if (repo.seguimiento[vieja]) repo.seguimiento[nueva] = repo.seguimiento[vieja];
      if (vieja !== nueva) delete repo.seguimiento[vieja];
      for (const w of this.arboles.values()) if (w.repo === repo && w.head.rama === vieja) w.head.rama = nueva;
      return undefined;
    }
    if (nombre && !o.fusionadas && !o.sinFusionar && !args.includes('--list') && !args.includes('-l')) return void this.crearRama(wt, nombre, segundo, { forzar: o.forzar });
    // Sin nombre: listar
    const cabeza = this.cabeza(wt);
    const filas = [];
    if (!wt.head.rama) filas.push(['*', Color.verde(`(HEAD desacoplada en ${this.corto(wt.head.id)})`), wt.head.id, null]);
    if (!o.remotas)
      for (const n of Object.keys(repo.ramas).sort()) {
        const enOtro = [...this.arboles.values()].some((w) => w !== wt && w.repo === repo && w.head.rama === n);
        filas.push([n === wt.head.rama ? '*' : enOtro ? '+' : ' ', n === wt.head.rama ? Color.verde(n) : enOtro ? Color.cian(n) : n, repo.ramas[n], n]);
      }
    if (o.todas || o.remotas) for (const n of Object.keys(repo.remotas).sort()) filas.push([' ', Color.rojo(o.remotas ? n : `remotes/${n}`), repo.remotas[n], null]);
    const ref = nombre ? this.exigirRevision(wt, nombre) : cabeza;
    for (const [marca, texto, id, rama] of filas) {
      if (o.fusionadas && !this.esAncestro(id, ref)) continue;
      if (o.sinFusionar && this.esAncestro(id, ref)) continue;
      const sigue = rama && repo.seguimiento[rama];
      out.push(`${marca} ${texto}` + (o.detalle ? ` ${this.corto(id)} ${sigue ? `[${Color.azul(sigue)}] ` : ''}${this.asunto(id)}` : ''));
    }
    return undefined;
  },

  switch(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { c: 'crear=', create: 'crear=', C: 'recrear=', d: 'suelta', detach: 'suelta', f: 'x' }, 'switch');
    const nueva = o.crear || o.recrear;
    if (nueva) return this.crearYCambiar(wt, nueva[0], o.resto[0], Boolean(o.recrear), out);
    const [destino] = o.resto;
    if (!destino) throw new Fallo('fatal: falta el nombre de la rama', 128);
    if (o.suelta) return this.desacoplar(wt, this.exigirRevision(wt, destino), out, true);
    const rama = destino === '-' ? wt.ramaPrevia : destino;
    if (!rama) throw new Fallo('fatal: no hay ninguna rama anterior a la que volver', 128);
    if (wt.repo.ramas[rama]) return this.cambiarARama(wt, rama, out);
    if (this.seguirRemota(wt, rama, out)) return undefined;
    if (this.resolver(wt, rama))
      throw new Fallo(`fatal: se esperaba una rama, se obtuvo el commit '${rama}'\nayuda: Si quieres mirar ese commit, usa "git switch --detach ${rama}".`, 128);
    throw new Fallo(`fatal: referencia inválida: ${rama}\nayuda: para crear la rama usa "git switch -c ${rama}"`, 128);
  },

  checkout(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { b: 'crear=', B: 'recrear=', ours: 'nuestro', theirs: 'suyo', detach: 'suelta', f: 'x', t: 'x', track: 'x' }, 'checkout');
    const nueva = o.crear || o.recrear;
    if (nueva) return this.crearYCambiar(wt, nueva[0], o.resto[0], Boolean(o.recrear), out);
    if (o.nuestro || o.suyo) return this.elegirLado(wt, [...o.resto, ...(o.tras || [])], o.nuestro, out);
    const [destino] = o.resto;
    if (o.tras) return Simulador.git.restore.call(this, destino ? ['--staged', '--worktree', `--source=${destino}`, ...o.tras] : o.tras, out);
    if (!destino) throw new Fallo('fatal: indica una rama, un commit o un archivo', 128);
    const rama = destino === '-' ? wt.ramaPrevia : destino;
    if (wt.repo.ramas[rama] && !o.suelta) return this.cambiarARama(wt, rama, out);
    if (o.resto.length > 1 && this.resolver(wt, destino))
      return Simulador.git.restore.call(this, ['--staged', '--worktree', `--source=${destino}`, ...o.resto.slice(1)], out);
    if (!this.resolver(wt, rama) && this.seguirRemota(wt, rama, out)) return undefined;
    if (this.resolver(wt, rama)) {
      this.exigirSinOperacion(wt, 'cambiar de commit');
      return this.desacoplar(wt, this.resolver(wt, rama), out);
    }
    if (this.seleccionar(wt, destino, Object.keys(wt.indice)).length) return Simulador.git.restore.call(this, o.resto, out);
    throw new Fallo(`error: la ruta especificada '${destino}' no concordó con ningún archivo conocido por git`);
  },

  merge(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { 'no-ff': 'noff', 'ff-only': 'soloff', ff: 'x', squash: 'squash', m: 'mensaje=', abort: 'abortar', continue: 'continuar', 'no-edit': 'x', edit: 'x', e: 'x' }, 'merge');
    if (o.abortar || o.continuar) {
      if (!wt.operacion || wt.operacion.tipo !== 'merge') throw new Fallo(`fatal: No hay una fusión que ${o.abortar ? 'abortar' : 'continuar'} (falta MERGE_HEAD).`, 128);
      if (o.continuar) return Simulador.git.commit.call(this, [], out);
      this.restaurarTodo(wt, this.arbolDe(this.cabeza(wt)));
      wt.operacion = null;
      return undefined;
    }
    this.exigirSinOperacion(wt, 'empezar una fusión');
    const nombre = o.resto[0] || wt.repo.seguimiento[wt.head.rama];
    if (!nombre) throw new Fallo('fatal: indica qué rama quieres fusionar, por ejemplo: git merge mi-rama', 128);
    const id = this.resolver(wt, nombre);
    if (!id) throw new Fallo(`merge: ${nombre} - no es algo que podamos fusionar`);
    return this.fusionar(wt, id, nombre, { ...o, mensaje: o.mensaje && o.mensaje.join('\n\n') }, out);
  },

  rebase(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { i: 'interactivo', interactive: 'interactivo', onto: 'sobre=', continue: 'continuar', abort: 'abortar', skip: 'saltar', root: 'raiz', autosquash: 'x', 'update-refs': 'x' }, 'rebase');
    const op = wt.operacion;
    if (o.continuar || o.abortar || o.saltar) {
      if (!op || op.tipo !== 'rebase') throw new Fallo('fatal: No hay ningún rebase en progreso', 128);
      if (o.abortar) {
        this.restaurarTodo(wt, this.arbolDe(op.origen));
        wt.operacion = null;
        wt.head = op.rama ? { rama: op.rama } : { id: op.origen };
        wt.reflog.unshift({ id: op.origen, previo: null, motivo: `rebase (abort): returning to refs/heads/${op.rama}` });
        return undefined;
      }
      if (o.saltar) {
        this.restaurarTodo(wt, this.arbolDe(this.cabeza(wt)));
        op.actual = null;
        return this.avanzarRebase(wt, out);
      }
      if (wt.conflictos.size) throw this.errorSinFusionar(wt);
      if (this.estado(wt).cambios.length) throw new Fallo('error: tienes cambios sin preparar.\nayuda: añádelos con "git add" antes de continuar el rebase.');
      if (op.actual) {
        const paso = op.actual;
        op.actual = null;
        if (this.estado(wt).preparados.length) this.registrarPaso(wt, paso);
        const pausa = this.pausaTrasPaso(wt, paso, out);
        if (pausa) return pausa;
      } else if (this.estado(wt).preparados.length) {
        // Tras un "edit": lo preparado se incorpora al commit en el que se paró.
        const c = this.commit(this.cabeza(wt));
        this.moverHead(wt, this.crearCommit({ ...c, arbol: wt.indice }), `rebase (continue): ${this.asunto(c.id)}`);
      }
      return this.avanzarRebase(wt, out);
    }
    if (o.raiz) throw new Fallo('error: --root no está simulado. Usa por ejemplo "git rebase -i HEAD~3".');
    this.exigirSinOperacion(wt, 'empezar un rebase');
    const [upstream, rama] = o.resto;
    const nombre = upstream || wt.repo.seguimiento[wt.head.rama];
    if (!nombre) throw new Fallo('fatal: indica sobre qué rama quieres hacer el rebase, por ejemplo: git rebase main', 128);
    if (rama) this.cambiarARama(wt, rama, []);
    const desde = this.exigirRevision(wt, nombre);
    const destino = o.sobre ? o.sobre[0] : nombre;
    const sobre = o.sobre ? this.exigirRevision(wt, destino) : desde;
    this.exigirRevision(wt, 'HEAD');
    return this.rebasar(wt, { sobre, desde, nombre: destino, interactivo: o.interactivo }, out);
  },

  'cherry-pick'(args, out) {
    return this.secuenciar('cherry-pick', args, out);
  },

  revert(args, out) {
    return this.secuenciar('revert', args, out);
  },

  stash(args, out) {
    const wt = this.exigirArbol();
    const pila = wt.repo.stash;
    const sub = args[0] && !args[0].startsWith('-') ? args[0] : 'push';
    const resto = args[0] && !args[0].startsWith('-') ? args.slice(1) : args;
    const indiceDe = (ref) => {
      const m = (ref || '0').match(/^(?:stash@\{)?(\d+)\}?$/);
      const n = m ? Number(m[1]) : -1;
      if (!pila.length) throw new Fallo('No se encontraron entradas de stash.');
      if (!pila[n]) throw new Fallo(`error: ${ref} no es una referencia válida`);
      return n;
    };
    if (sub === 'list') return void pila.forEach((s, i) => out.push(`stash@{${i}}: ${s.mensaje}`));
    if (sub === 'clear') return void pila.splice(0);
    if (sub === 'drop') {
      const n = indiceDe(resto[0]);
      pila.splice(n, 1);
      return void out.push(`Descartado stash@{${n}}`);
    }
    if (sub === 'show') {
      const s = pila[indiceDe(resto.find((a) => !a.startsWith('-')))];
      const base = this.arbolDe(s.base);
      return this.imprimirDiff(base, s.trabajo, this.rutasDistintas(base, s.trabajo), resto.includes('-p') ? null : 'stat', out);
    }
    if (sub === 'pop' || sub === 'apply') {
      const n = indiceDe(resto.find((a) => !a.startsWith('-')));
      const s = pila[n];
      const disco = this.trabajo(wt);
      const chocan = Object.keys(s.sueltos).filter((r) => disco[r] !== undefined);
      if (chocan.length) throw new Fallo(`${chocan[0]} ya existe, no hay checkout\nerror: no se pudieron restaurar los archivos sin seguimiento del stash`);
      const base = this.arbolDe(this.cabeza(wt));
      const conflictos = this.aplicarDiferencia(wt, this.arbolDe(s.base), s.trabajo, 'Stashed changes', 'stash', out, 'Updated upstream');
      // Lo recuperado vuelve sin preparar, salvo los archivos nuevos.
      for (const r of this.rutasDistintas(base, wt.indice)) if (base[r] !== undefined) wt.indice[r] = base[r];
      for (const [r, c] of Object.entries(s.sueltos)) this.volcar(wt, r, c);
      if (conflictos.length) {
        out.push('La entrada de stash se conserva por si la necesitas de nuevo.');
        return { codigo: 1 };
      }
      Simulador.git.status.call(this, [], out);
      if (sub === 'pop') {
        pila.splice(n, 1);
        out.push(`Descartado stash@{${n}}`);
      }
      return undefined;
    }
    if (sub !== 'push' && sub !== 'save') throw new Fallo(`error: subcomando desconocido: ${sub}\nayuda: mira "git help stash"`, 129);
    const o = analizar(resto, { m: 'mensaje=', message: 'mensaje=', u: 'sueltos', 'include-untracked': 'sueltos', a: 'sueltos', all: 'sueltos', k: 'x', q: 'x' }, 'stash');
    const cabeza = this.exigirRevision(wt, 'HEAD');
    if (wt.conflictos.size) throw this.errorSinFusionar(wt);
    const base = this.arbolDe(cabeza);
    const disco = this.trabajo(wt);
    const e = this.estado(wt);
    let tocadas = [...new Set([...e.preparados.flatMap((p) => [p.ruta, p.de].filter(Boolean)), ...e.cambios.map((c) => c.ruta)])];
    let nuevas = o.sueltos ? e.nuevos : [];
    const specs = sub === 'push' ? [...o.resto, ...(o.tras || [])] : [];
    if (specs.length) [tocadas, nuevas] = [tocadas, nuevas].map((l) => specs.flatMap((s) => this.seleccionar(wt, s, l)));
    if (!tocadas.length && !nuevas.length) return void out.push('No hay cambios locales para guardar');
    const trabajo = { ...base };
    for (const r of tocadas) {
      if (disco[r] === undefined) delete trabajo[r];
      else trabajo[r] = disco[r];
    }
    const nota = o.mensaje ? o.mensaje[0] : sub === 'save' && o.resto.length ? o.resto.join(' ') : null;
    const donde = wt.head.rama || '(sin rama)';
    const mensaje = nota ? `On ${donde}: ${nota}` : `WIP on ${donde}: ${this.corto(cabeza)} ${this.asunto(cabeza)}`;
    pila.unshift({ base: cabeza, trabajo, sueltos: Object.fromEntries(nuevas.map((r) => [r, disco[r]])), mensaje });
    for (const r of tocadas) {
      if (base[r] === undefined) delete wt.indice[r];
      else wt.indice[r] = base[r];
      this.volcar(wt, r, base[r]);
    }
    for (const r of nuevas) this.volcar(wt, r, undefined);
    out.push(`Directorio de trabajo y estado de índice guardados: ${mensaje}`);
    return undefined;
  },

  tag(args, out) {
    const wt = this.exigirArbol();
    const { etiquetas } = wt.repo;
    const o = analizar(args, { a: 'anotada', annotate: 'anotada', m: 'mensaje=', message: 'mensaje=', d: 'borrar', delete: 'borrar', l: 'listar', list: 'listar', s: 'firmada', f: 'forzar', force: 'forzar', n: 'detalle', sort: 'x=' }, 'tag');
    if (o.borrar) {
      for (const t of o.resto) {
        if (!etiquetas[t]) throw new Fallo(`error: tag '${t}' no encontrado.`);
        out.push(`Etiqueta '${t}' eliminada (era ${this.corto(etiquetas[t].id)})`);
        delete etiquetas[t];
      }
      return undefined;
    }
    const [nombre, donde] = o.resto;
    if (!nombre || o.listar) {
      const re = nombre ? Texto.patron(nombre) : /./;
      for (const t of Object.keys(etiquetas).sort((a, b) => a.localeCompare(b, 'es', { numeric: true })))
        if (re.test(t)) out.push(o.detalle ? `${t.padEnd(16)}${etiquetas[t].mensaje || this.asunto(etiquetas[t].id)}` : t);
      return undefined;
    }
    if (etiquetas[nombre] && !o.forzar) throw new Fallo(`fatal: el tag '${nombre}' ya existe`, 128);
    const id = this.exigirRevision(wt, donde || 'HEAD');
    const guardar = (mensaje) => void (etiquetas[nombre] = { id, mensaje, autor: this.identidad().autor });
    if (o.mensaje) return guardar(o.mensaje.join('\n\n'));
    if (o.anotada || o.firmada) return this.pedirMensaje('', guardar, 'TAG_EDITMSG');
    return guardar(null);
  },

  reset(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { soft: 'suave', mixed: 'mixto', hard: 'duro', q: 'x', keep: 'x' }, 'reset');
    const modo = o.suave ? 'soft' : o.duro ? 'hard' : 'mixed';
    let [primero, ...rutas] = o.resto;
    if (primero && !this.resolver(wt, primero) && (this.archivos.has(this.abs(primero)) || this.esCarpeta(this.abs(primero)) || wt.indice[primero] !== undefined)) {
      rutas = o.resto;
      primero = 'HEAD';
    }
    if (o.tras) rutas = [...rutas, ...o.tras];
    if (rutas.length) {
      if (o.suave || o.duro) throw new Fallo(`fatal: No se puede hacer un reset --${modo} con rutas.`, 128);
      const origen = this.arbolDe(this.resolver(wt, primero || 'HEAD'));
      const candidatas = [...new Set([...Object.keys(origen), ...Object.keys(wt.indice)])];
      for (const r of rutas.flatMap((s) => this.seleccionar(wt, s, candidatas))) {
        if (origen[r] === undefined) delete wt.indice[r];
        else wt.indice[r] = origen[r];
      }
      return undefined;
    }
    if (!this.cabeza(wt) && !primero) return void (wt.indice = {});
    const id = this.exigirRevision(wt, primero || 'HEAD');
    if (modo === 'soft' && wt.conflictos.size) throw new Fallo('fatal: No se puede hacer un reset --soft en medio de una fusión.', 128);
    wt.origHead = this.cabeza(wt);
    if (modo === 'hard') this.restaurarTodo(wt, this.arbolDe(id));
    else if (modo === 'mixed') {
      wt.indice = { ...this.arbolDe(id) };
      wt.conflictos.clear();
    }
    if (modo !== 'soft' && wt.operacion && wt.operacion.tipo !== 'rebase') wt.operacion = null;
    if (id !== this.cabeza(wt) || modo === 'hard') this.moverHead(wt, id, `reset: moving to ${primero || 'HEAD'}`);
    if (modo === 'hard') out.push(`HEAD está ahora en ${this.corto(id)} ${this.asunto(id)}`);
    if (modo === 'mixed') {
      const { cambios } = this.estado(wt);
      if (cambios.length) out.push('Cambios fuera del área de staging tras el reset:', ...cambios.map((c) => `${c.tipo}\t${c.ruta}`));
    }
    return undefined;
  },

  reflog(args, out) {
    const wt = this.exigirArbol();
    wt.reflog.forEach((r, i) => out.push(`${Color.amarillo(this.corto(r.id))}${i === 0 ? this.decoracion(wt, r.id) : ''} HEAD@{${i}}: ${r.motivo}`));
  },

  bisect(args, out) {
    const wt = this.exigirArbol();
    const [sub, ...resto] = args;
    const b = wt.bisect;
    if (sub === 'start') {
      this.exigirSinOperacion(wt, 'empezar una bisección');
      if (this.sucio(wt)) throw new Fallo('error: tienes cambios sin confirmar; haz commit o stash antes de empezar.');
      wt.bisect = { inicio: { ...wt.head }, malo: null, buenos: [], saltados: [], hallado: null, diario: ['git bisect start'] };
      if (resto[0]) wt.bisect.malo = this.exigirRevision(wt, resto[0]);
      wt.bisect.buenos.push(...resto.slice(1).map((r) => this.exigirRevision(wt, r)));
      return this.siguienteBiseccion(wt, out);
    }
    if (!b) throw new Fallo('Necesitas comenzar con "git bisect start"');
    if (['bad', 'new', 'good', 'old', 'skip'].includes(sub)) {
      const id = this.exigirRevision(wt, resto[0] || 'HEAD');
      if (sub === 'bad' || sub === 'new') b.malo = id;
      else if (sub === 'skip') b.saltados.push(id);
      else b.buenos.push(id);
      b.diario.push(`git bisect ${sub} ${id}`);
      return this.siguienteBiseccion(wt, out);
    }
    if (sub === 'log') return void out.push(...b.diario);
    if (sub === 'reset') {
      this.restaurarTodo(wt, this.arbolDe(this.cabeza(wt)));
      wt.bisect = null;
      if (b.inicio.rama) this.cambiarARama(wt, b.inicio.rama, out);
      else this.desacoplar(wt, b.inicio.id, out, true);
      return undefined;
    }
    if (sub === 'run') {
      if (!resto.length) throw new Fallo('fatal: indica qué comando ejecutar, por ejemplo: git bisect run npm test');
      if (!b.malo || !b.buenos.length) throw new Fallo('fatal: antes marca un commit malo y uno bueno con "git bisect bad" y "git bisect good"');
      for (let vueltas = 0; !b.hallado && vueltas < 50; vueltas++) {
        out.push(Color.tenue(`ejecutando '${resto.join(' ')}'`));
        const r = this.correr((s) => this.orden({ args: resto, redir: null }, s));
        out.push(...r.salida);
        if (r.codigo === 127) throw new Fallo('');
        if (r.codigo) b.malo = this.cabeza(wt);
        else b.buenos.push(this.cabeza(wt));
        b.diario.push(`git bisect ${r.codigo ? 'bad' : 'good'} ${this.cabeza(wt)}`);
        this.siguienteBiseccion(wt, out);
      }
      return void out.push('la ejecución de la bisección ha terminado con éxito');
    }
    throw new Fallo('uso: git bisect [start|bad|good|skip|run|log|reset]', 129);
  },

  blame(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { L: 'lineas=', w: 'x' }, 'blame');
    const spec = o.resto[o.resto.length - 1] || (o.tras || [])[0];
    if (!spec) throw new Fallo('uso: git blame <archivo>', 129);
    const ruta = this.abs(spec).slice(wt.raiz.length + 1);
    const cabeza = this.exigirRevision(wt, o.resto.length > 1 ? o.resto[0] : 'HEAD');
    if (this.arbolDe(cabeza)[ruta] === undefined) throw new Fallo(`fatal: no existe la ruta '${spec}' en HEAD`, 128);
    const autoria = [];
    // Cada línea se atribuye al commit más antiguo que ya la contenía.
    const visitar = (id, activas) => {
      const c = this.commit(id);
      const lineas = Texto.lineas(c.arbol[ruta]);
      let pendientes = activas;
      for (const p of c.padres) {
        const enPadre = this.arbolDe(p)[ruta];
        if (enPadre === undefined) continue;
        const heredadas = new Map();
        for (const [ip, ia] of Texto.comunes(Texto.lineas(enPadre), lineas)) if (pendientes.has(ia)) heredadas.set(ip, pendientes.get(ia));
        const finales = new Set(heredadas.values());
        pendientes = new Map([...pendientes].filter(([, f]) => !finales.has(f)));
        if (heredadas.size) visitar(p, heredadas);
      }
      for (const final of pendientes.values()) autoria[final] = id;
    };
    const lineas = Texto.lineas(this.arbolDe(cabeza)[ruta]);
    visitar(cabeza, new Map(lineas.map((_, i) => [i, i])));
    const [desde, hasta] = o.lineas ? o.lineas[0].split(',').map(Number) : [1, lineas.length];
    const ancho = Math.max(...autoria.map((id) => this.commit(id).autor.length));
    lineas.forEach((l, i) => {
      if (i + 1 < desde || i + 1 > (hasta || desde)) return;
      const c = this.commit(autoria[i]);
      out.push(`${Color.amarillo(this.corto(c.id))} (${c.autor.padEnd(ancho)} ${this.fecha(c.fecha, true)} ${String(i + 1).padStart(2)}) ${l}`);
    });
  },

  clone(args, out) {
    const o = analizar(args, { depth: 'profundidad=', 'recurse-submodules': 'submodulos', recursive: 'submodulos', b: 'rama=', branch: 'rama=' }, 'clone');
    const [url, carpeta] = o.resto;
    if (!url) throw new Fallo('fatal: Debes especificar un repositorio para clonar.', 128);
    const nombre = carpeta || url.replace(/\.git$/, '').split(/[/:]/).pop();
    const raiz = this.abs(nombre);
    if (this.esCarpeta(raiz) && this.listar(raiz).length) throw new Fallo(`fatal: la ruta de destino '${nombre}' ya existe y no es un directorio vacío.`, 128);
    out.push(`Clonando en '${nombre}'...`);
    const wt = this.clonar(url, raiz, out);
    const n = wt.repo.remotas ? this.ancestros(...Object.values(wt.repo.remotas)).size * 3 : 0;
    if (n) out.push(`remote: Enumerando objetos: ${n}, listo.`, `Recibiendo objetos: 100% (${n}/${n}), listo.`);
    if (o.rama) this.seguirRemota(wt, o.rama[0], []);
    const subs = this.submodulos(wt);
    if (subs.length && o.submodulos) this.iniciarSubmodulos(wt, out);
  },

  remote(args, out) {
    const wt = this.exigirArbol();
    const { repo } = wt;
    const detalle = args.includes('-v') || args.includes('--verbose');
    const [sub, nombre, valor] = args.filter((a) => !a.startsWith('-'));
    const exigir = (n) => {
      if (!repo.remotos[n]) throw new Fallo(`error: No existe el remoto '${n}'`, 2);
    };
    if (!sub) {
      for (const [n, url] of Object.entries(repo.remotos)) {
        if (detalle) out.push(`${n}\t${url} (fetch)`, `${n}\t${url} (push)`);
        else out.push(n);
      }
      return undefined;
    }
    if (sub === 'add') {
      if (!valor) throw new Fallo('uso: git remote add <nombre> <url>', 129);
      if (repo.remotos[nombre]) throw new Fallo(`error: el remoto ${nombre} ya existe.`, 3);
      repo.remotos[nombre] = valor;
      if (!this.remotos.has(valor) && /^(https:\/\/|git@)(github|gitlab)\.com[/:].+\/.+/.test(valor)) {
        this.crearRemoto(valor);
        out.push(Color.tenue('(simulador) Se ha creado un repositorio vacío en esa dirección, como si lo hubieras hecho desde la web.'));
      }
      return undefined;
    }
    if (sub === 'remove' || sub === 'rm') {
      exigir(nombre);
      delete repo.remotos[nombre];
      for (const r of Object.keys(repo.remotas)) if (r.startsWith(nombre + '/')) delete repo.remotas[r];
      for (const [r, u] of Object.entries(repo.seguimiento)) if (u.startsWith(nombre + '/')) delete repo.seguimiento[r];
      return undefined;
    }
    if (sub === 'rename') {
      exigir(nombre);
      if (!valor) throw new Fallo('uso: git remote rename <viejo> <nuevo>', 129);
      const cambiar = (r) => (r.startsWith(nombre + '/') ? valor + r.slice(nombre.length) : r);
      repo.remotos = Object.fromEntries(Object.entries(repo.remotos).map(([n, u]) => [n === nombre ? valor : n, u]));
      repo.remotas = Object.fromEntries(Object.entries(repo.remotas).map(([n, id]) => [cambiar(n), id]));
      repo.seguimiento = Object.fromEntries(Object.entries(repo.seguimiento).map(([r, u]) => [r, cambiar(u)]));
      return undefined;
    }
    if (sub === 'set-url') {
      exigir(nombre);
      repo.remotos[nombre] = valor;
      if (!this.remotos.has(valor)) this.crearRemoto(valor);
      return undefined;
    }
    if (sub === 'get-url') {
      exigir(nombre);
      return void out.push(repo.remotos[nombre]);
    }
    if (sub === 'show') {
      const remoto = this.exigirRemoto(wt, nombre || 'origin');
      out.push(`* remoto ${nombre || 'origin'}`, `  URL: ${remoto.url}`, `  Rama HEAD: ${remoto.principal}`, '  Ramas remotas:', ...Object.keys(remoto.ramas).map((r) => `    ${r}`));
      return undefined;
    }
    if (sub === 'prune') return void this.traer(wt, nombre || 'origin', { podar: true }, out);
    throw new Fallo(`error: subcomando desconocido: ${sub}`, 129);
  },

  fetch(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { all: 'todos', p: 'podar', prune: 'podar', tags: 'x', t: 'x' }, 'fetch');
    const remotos = o.todos ? Object.keys(wt.repo.remotos) : [o.resto[0] || 'origin'];
    for (const r of remotos) this.traer(wt, r, { podar: o.podar || this.configurado('fetch.prune') === 'true' }, out);
  },

  pull(args, out) {
    const wt = this.exigirArbol();
    const o = analizar(args, { rebase: 'rebase=?', r: 'rebase', 'no-rebase': 'fusionar', 'ff-only': 'soloff', ff: 'x', 'no-edit': 'x', p: 'podar', prune: 'podar' }, 'pull');
    this.exigirSinOperacion(wt, 'hacer pull');
    const rama = wt.head.rama;
    let [remoto, ramaRemota] = o.resto;
    if (!ramaRemota) {
      const sigue = wt.repo.seguimiento[rama];
      if (!sigue || (remoto && !sigue.startsWith(remoto + '/')))
        throw new Fallo(
          `No hay información de rastreo para la rama actual.\nPor favor, especifica con qué rama quieres fusionar.\n\n    git pull <remoto> <rama>\n\nO conecta tu rama con la remota:\n\n    git branch --set-upstream-to=origin/${rama} ${rama}`
        );
      [remoto, ramaRemota] = [sigue.slice(0, sigue.indexOf('/')), sigue.slice(sigue.indexOf('/') + 1)];
    }
    this.traer(wt, remoto, { podar: o.podar }, out);
    const ref = `${remoto}/${ramaRemota}`;
    const id = wt.repo.remotas[ref];
    if (!id) throw new Fallo(`fatal: no se pudo encontrar la referencia remota ${ramaRemota}`, 128);
    const actual = this.cabeza(wt);
    const preferencia = this.configurado('pull.rebase', wt);
    const conRebase = o.rebase !== undefined ? o.rebase !== 'false' : !o.fusionar && preferencia === 'true';
    const divergen = actual && !this.esAncestro(actual, id) && !this.esAncestro(id, actual);
    if (divergen && !conRebase && !o.fusionar && !o.soloff && preferencia === undefined)
      throw new Fallo(
        [
          Color.amarillo('ayuda: Tienes ramas divergentes y necesitas especificar cómo reconciliarlas.'),
          Color.amarillo('ayuda: Puedes hacerlo solo esta vez:'),
          Color.amarillo('ayuda:   git pull --no-rebase   # crea un commit de fusión'),
          Color.amarillo('ayuda:   git pull --rebase      # reaplica tus commits encima'),
          Color.amarillo('ayuda: O fijarlo para siempre con "git config --global pull.rebase true" (o false).'),
          'fatal: Necesitas especificar cómo reconciliar las ramas divergentes.',
        ].join('\n'),
        128
      );
    if (conRebase && divergen) return this.rebasar(wt, { sobre: id, desde: id, nombre: ref }, out);
    return this.fusionar(wt, id, ref, { soloff: o.soloff, mensaje: `Merge branch '${ramaRemota}' of ${wt.repo.remotos[remoto].replace(/\.git$/, '')}` }, out);
  },

  push(args, out) {
    const wt = this.exigirArbol();
    const { repo } = wt;
    const o = analizar(
      args,
      { u: 'seguir', 'set-upstream': 'seguir', f: 'forzar', force: 'forzar', 'force-with-lease': 'prudente=?', 'force-if-includes': 'x', tags: 'etiquetas', 'follow-tags': 'x', all: 'todas', d: 'borrar', delete: 'borrar', o: 'opcion=', 'push-option': 'opcion=', 'no-verify': 'x', n: 'simular', 'dry-run': 'simular' },
      'push'
    );
    const rama = wt.head.rama;
    const sigue = repo.seguimiento[rama];
    const [nombre = sigue ? sigue.slice(0, sigue.indexOf('/')) : 'origin', ...refs] = o.resto;
    const remoto = this.exigirRemoto(wt, nombre);
    const envios = [];
    const nuevoEnvio = (origen, destino) => {
      if (repo.etiquetas[origen] && !repo.ramas[origen]) return envios.push({ id: repo.etiquetas[origen].id, destino, etiqueta: origen });
      const id = this.resolver(wt, origen);
      if (!id) throw new Fallo(`error: src refspec ${origen} no concuerda con ninguno\nerror: falló el push de algunas referencias a '${remoto.url}'\nayuda: comprueba el nombre de la rama y que tenga al menos un commit`);
      return envios.push({ id, destino, local: repo.ramas[origen] ? origen : rama });
    };
    if (o.todas) Object.keys(repo.ramas).forEach((r) => nuevoEnvio(r, r));
    if (o.etiquetas) Object.keys(repo.etiquetas).forEach((t) => remoto.etiquetas[t] || nuevoEnvio(t, t));
    for (const r of refs) {
      if (o.borrar) envios.push({ borrar: true, destino: r });
      else if (r.startsWith(':')) envios.push({ borrar: true, destino: r.slice(1) });
      else if (r.includes(':')) nuevoEnvio(r.split(':')[0], r.split(':')[1]);
      else nuevoEnvio(r, r === 'HEAD' ? rama : r);
    }
    if (!refs.length && !o.todas && !o.etiquetas) {
      if (!rama) throw new Fallo('fatal: No estás en una rama actualmente.\nPara publicar este historial: git push origin HEAD:<nombre-de-rama>', 128);
      if (!sigue && !o.seguir) {
        if (this.configurado('push.autosetupremote', wt) !== 'true')
          throw new Fallo(`fatal: La rama actual ${rama} no tiene una rama upstream.\nPara publicarla y dejarla conectada, usa\n\n    git push --set-upstream ${nombre} ${rama}\n`, 128);
        o.seguir = true;
      }
      nuevoEnvio(rama, sigue ? sigue.slice(sigue.indexOf('/') + 1) : rama);
    }
    const lineas = [];
    const extra = [];
    let rechazos = 0;
    const rechazar = (destino, motivo, ...ayuda) => {
      rechazos++;
      lineas.push(` ${Color.rojo('! [rechazado]')}        ${destino} -> ${destino} (${motivo})`);
      extra.push(...ayuda);
    };
    let subidos = 0;
    for (const e of envios) {
      if (e.borrar) {
        if (!remoto.ramas[e.destino] && !remoto.etiquetas[e.destino]) throw new Fallo(`error: no se puede eliminar '${e.destino}': la referencia remota no existe\nerror: falló el push de algunas referencias a '${remoto.url}'`);
        if (e.destino === remoto.principal || remoto.protegidas.has(e.destino)) {
          rechazar(e.destino, 'rama protegida');
          continue;
        }
        delete remoto.ramas[e.destino];
        delete remoto.etiquetas[e.destino];
        delete repo.remotas[`${nombre}/${e.destino}`];
        lineas.push(` - [eliminado]         ${e.destino}`);
        continue;
      }
      if (e.etiqueta) {
        if (!remoto.etiquetas[e.etiqueta]) lineas.push(` * [nuevo tag]         ${e.etiqueta} -> ${e.etiqueta}`);
        remoto.etiquetas[e.etiqueta] = { ...repo.etiquetas[e.etiqueta] };
        continue;
      }
      const previo = remoto.ramas[e.destino];
      const vista = repo.remotas[`${nombre}/${e.destino}`];
      if (previo === e.id) {
        if (o.seguir) this.conectar(repo, e.local, `${nombre}/${e.destino}`, extra);
        repo.remotas[`${nombre}/${e.destino}`] = e.id;
        continue;
      }
      if (remoto.protegidas.has(e.destino)) {
        rechazar(
          e.destino,
          'rama protegida',
          remoto.tipo === 'gitlab'
            ? `remote: GitLab: No tienes permiso para hacer push directo a ramas protegidas de este proyecto.`
            : `remote: error: GH006: La actualización de la rama protegida refs/heads/${e.destino} ha fallado.\nremote: - Los cambios deben hacerse a través de un pull request.`
        );
        continue;
      }
      const nuevos = this.rango([e.id], Object.values(remoto.ramas));
      const conSecreto = remoto.bloqueaSecretos && nuevos.find((id) => Object.values(this.arbolDe(id)).some((t) => /ghp_\w+/.test(t)));
      if (conSecreto) {
        const archivo = Object.entries(this.arbolDe(conSecreto)).find(([, t]) => /ghp_\w+/.test(t))[0];
        rechazar(
          e.destino,
          'push declined due to repository rule violations',
          `remote: error: GH013: Se han incumplido las reglas del repositorio para refs/heads/${e.destino}.\nremote:\nremote: - PROTECCIÓN DE PUSH\nremote:   El push no puede contener secretos\nremote:\nremote:     —— GitHub Personal Access Token ————————————\nremote:      ubicación:\nremote:        - commit: ${this.corto(conSecreto)}\nremote:          archivo: ${archivo}`
        );
        continue;
      }
      const avance = !previo || this.esAncestro(previo, e.id);
      if (!avance && o.prudente && !o.forzar && vista !== previo) {
        rechazar(e.destino, 'stale info', Color.amarillo('ayuda: Alguien ha subido commits que aún no has visto. Ejecuta "git fetch", revísalos y decide.'));
        continue;
      }
      if (!avance && !o.forzar && !o.prudente) {
        const conocido = vista === previo;
        rechazar(
          e.destino,
          conocido ? 'non-fast-forward' : 'fetch first',
          Color.amarillo(
            conocido
              ? 'ayuda: La punta de tu rama actual está detrás de la remota o ha reescrito su historia.\nayuda: Integra los cambios con "git pull", o usa "git push --force-with-lease" si la reescritura es intencionada.'
              : 'ayuda: El remoto contiene trabajo que no tienes localmente; otra persona ha subido commits a la misma rama.\nayuda: Integra primero esos cambios, por ejemplo con "git pull --rebase", y repite el push.'
          )
        );
        continue;
      }
      if (o.simular) {
        lineas.push(`   (simulado) ${e.destino} -> ${e.destino}`);
        continue;
      }
      if (!Object.keys(remoto.ramas).length) remoto.principal = e.destino;
      subidos += nuevos.length;
      remoto.ramas[e.destino] = e.id;
      repo.remotas[`${nombre}/${e.destino}`] = e.id;
      if (!previo) lineas.push(` * [nueva rama]        ${e.destino} -> ${e.destino}`);
      else if (avance) lineas.push(`   ${this.corto(previo)}..${this.corto(e.id)}  ${e.destino} -> ${e.destino}`);
      else lineas.push(` + ${this.corto(previo)}...${this.corto(e.id)} ${e.destino} -> ${e.destino} (actualización forzada)`);
      this.avisarPlataforma(remoto, e.destino, !previo, (o.opcion || []), out);
      if (o.seguir) this.conectar(repo, e.local, `${nombre}/${e.destino}`, extra);
    }
    if (subidos) out.unshift(Color.tenue(`Escribiendo objetos: 100% (${subidos * 3}/${subidos * 3}), listo.`));
    if (subidos && rama && this.archivosLfs(wt).length) out.push(`Subiendo objetos LFS: 100% (${this.archivosLfs(wt).length}/${this.archivosLfs(wt).length}), listo.`);
    if (!lineas.length) out.push('Todo está actualizado', ...extra);
    else out.push(...(rechazos ? [] : [`A ${remoto.url}`]), ...(rechazos ? extra.filter((l) => l.startsWith('remote:')) : []), ...(rechazos ? [`A ${remoto.url}`] : []), ...lineas, ...extra.filter((l) => !(rechazos && l.startsWith('remote:'))));
    if (rechazos) {
      out.push(Color.rojo(`error: falló el push de algunas referencias a '${remoto.url}'`));
      return { codigo: 1 };
    }
    return undefined;
  },

  submodule(args, out) {
    const wt = this.exigirArbol();
    const [sub = 'status', ...resto] = args;
    if (sub === 'add') {
      const [url, ruta = (url || '').replace(/\.git$/, '').split('/').pop()] = resto.filter((a) => !a.startsWith('-'));
      if (!url) throw new Fallo('uso: git submodule add <url> [<ruta>]', 129);
      const raiz = this.abs(ruta);
      const rel = raiz.slice(wt.raiz.length + 1);
      if (this.esCarpeta(raiz)) throw new Fallo(`fatal: '${ruta}' ya existe`, 128);
      out.push(`Clonando en '${this.mostrar(raiz)}'...`);
      const interno = this.clonar(url, raiz, out);
      const previo = this.trabajo(wt)['.gitmodules'] || '';
      const texto = `${previo}[submodule "${rel}"]\n\tpath = ${rel}\n\turl = ${interno.repo.remotos.origin}\n`;
      this.volcar(wt, '.gitmodules', texto);
      wt.indice['.gitmodules'] = texto;
      wt.indice[rel] = `Subproject commit ${this.cabeza(interno)}\n`;
      return undefined;
    }
    if (sub === 'status') {
      for (const s of this.submodulos(wt)) {
        const interno = this.arboles.get(`${wt.raiz}/${s.ruta}`);
        const anotado = (wt.indice[s.ruta] || '').replace('Subproject commit ', '').trim();
        const id = interno ? this.cabeza(interno) : anotado;
        out.push(`${!interno ? '-' : id !== anotado ? '+' : ' '}${id} ${s.ruta}${interno ? ` (heads/${interno.head.rama || this.corto(id)})` : ''}`);
      }
      return undefined;
    }
    if (sub === 'init' || sub === 'update') {
      if (sub === 'update' && resto.includes('--remote')) {
        for (const s of this.submodulos(wt)) {
          const interno = this.arboles.get(`${wt.raiz}/${s.ruta}`);
          if (!interno) continue;
          const remoto = this.traer(interno, 'origin', {}, out);
          this.desacoplar(interno, remoto.ramas[remoto.principal], [], true);
          out.push(`Ruta de submódulo '${s.ruta}': check out realizado a '${this.cabeza(interno)}'`);
        }
        return undefined;
      }
      if (sub === 'init' || resto.includes('--init')) this.iniciarSubmodulos(wt, out, sub === 'init');
      return undefined;
    }
    throw new Fallo(`error: subcomando desconocido: ${sub}\nayuda: mira "git help submodule"`, 129);
  },

  worktree(args, out) {
    const wt = this.exigirArbol();
    const { repo } = wt;
    const [sub, ...resto] = args;
    if (sub === 'list') {
      for (const w of this.arboles.values())
        if (w.repo === repo) out.push(`${this.mostrar(w.raiz).padEnd(26)} ${this.cabeza(w) ? this.corto(this.cabeza(w)) : '0000000'} ${w.head.rama ? `[${w.head.rama}]` : '(HEAD desacoplada)'}`);
      return undefined;
    }
    if (sub === 'add') {
      const o = analizar(resto, { b: 'crear=', B: 'crear=', d: 'suelta', detach: 'suelta', f: 'x' }, 'worktree');
      const [ruta, base] = o.resto;
      if (!ruta) throw new Fallo('uso: git worktree add <ruta> [<rama>]', 129);
      const raiz = this.abs(ruta);
      if (this.esCarpeta(raiz) && this.listar(raiz).length) throw new Fallo(`fatal: '${ruta}' ya existe`, 128);
      let rama = o.crear ? o.crear[0] : base || raiz.split('/').pop();
      const nueva = Boolean(o.crear) || (!base && !repo.ramas[rama]);
      if (nueva) this.crearRama(wt, rama, o.crear ? base : undefined);
      else if (!repo.ramas[rama]) {
        if (repo.remotas[`origin/${rama}`]) this.crearRama(wt, rama, `origin/${rama}`);
        else this.exigirRevision(wt, rama);
      }
      const ocupada = [...this.arboles.values()].find((w) => w.repo === repo && w.head.rama === rama);
      if (ocupada) throw new Fallo(`fatal: '${rama}' ya está en uso por el árbol de trabajo en '${this.mostrar(ocupada.raiz)}'`, 128);
      const id = this.exigirRevision(wt, rama);
      if (!repo.ramas[rama]) rama = null;
      out.push(`Preparando árbol de trabajo (${nueva ? `nueva rama '${rama}'` : rama ? `revisando '${rama}'` : `HEAD desacoplada ${this.corto(id)}`})`);
      const otro = this.crearArbol(raiz, repo, rama ? { rama } : { id });
      for (const [r, c] of Object.entries(this.arbolDe(id))) {
        otro.indice[r] = c;
        this.volcar(otro, r, c);
      }
      otro.reflog.unshift({ id, previo: null, motivo: 'worktree: add' });
      return void out.push(`HEAD está ahora en ${this.corto(id)} ${this.asunto(id)}`);
    }
    if (sub === 'remove') {
      const ruta = resto.find((a) => !a.startsWith('-'));
      const otro = ruta && this.arboles.get(this.abs(ruta));
      if (!otro || otro.repo !== repo) throw new Fallo(`fatal: '${ruta}' no es un árbol de trabajo`, 128);
      if (otro.raiz === repo.principal) throw new Fallo(`fatal: '${ruta}' es el árbol de trabajo principal`, 128);
      const e = this.estado(otro);
      if ((this.sucio(otro) || e.nuevos.length) && !resto.includes('--force') && !resto.includes('-f'))
        throw new Fallo(`fatal: '${ruta}' contiene archivos modificados o sin seguimiento, usa --force para borrarlo`, 128);
      if (this.cwd === otro.raiz || this.cwd.startsWith(otro.raiz + '/')) this.cwd = repo.principal;
      return void this.borrarCarpeta(otro.raiz);
    }
    if (sub === 'prune') return undefined;
    throw new Fallo('uso: git worktree [add|list|remove|prune]', 129);
  },

  lfs(args, out) {
    const [sub, ...resto] = args;
    if (sub === 'install') {
      this.configGlobal['filter.lfs.required'] = 'true';
      return void out.push('Git LFS inicializado.');
    }
    const wt = this.exigirArbol();
    const atributos = this.trabajo(wt)['.gitattributes'] || '';
    if (sub === 'track') {
      if (!resto.length) return void out.push('Patrones con seguimiento', ...[...atributos.matchAll(/^(\S+) filter=lfs/gm)].map((m) => `    ${m[1]} (.gitattributes)`));
      let texto = atributos;
      for (const p of resto) {
        if (texto.includes(`${p} filter=lfs`)) out.push(`"${p}" ya tiene seguimiento`);
        else {
          texto += `${p} filter=lfs diff=lfs merge=lfs -text\n`;
          out.push(`Siguiendo "${p}"`);
        }
      }
      this.volcar(wt, '.gitattributes', texto);
      return undefined;
    }
    if (sub === 'untrack') {
      this.volcar(wt, '.gitattributes', Texto.lineas(atributos).filter((l) => !resto.some((p) => l.startsWith(p + ' '))).map((l) => l + '\n').join(''));
      return void out.push(...resto.map((p) => `Dejando de seguir "${p}"`));
    }
    if (sub === 'ls-files' || sub === 'status') return void out.push(...this.archivosLfs(wt).map((r) => `${hashFalso(wt.indice[r]).slice(0, 10)} * ${r}`));
    throw new Fallo('uso: git lfs [install|track|untrack|ls-files]', 129);
  },

  'verify-commit'(args, out) {
    const wt = this.exigirArbol();
    const c = this.commit(this.exigirRevision(wt, args[0] || 'HEAD'));
    if (!c.firma) throw new Fallo(`error: el commit ${this.corto(c.id)} no está firmado`);
    out.push(`Firma ${c.firma.toUpperCase()} correcta de "${c.autor} <${c.email}>"`);
  },
};

/* ---------- Apoyos de los subcomandos anteriores ---------- */
Object.assign(Simulador.prototype, {
  crearYCambiar(wt, nombre, desde, forzar, out) {
    this.exigirSinOperacion(wt, 'cambiar de rama');
    // En un repositorio sin commits, la rama "nace" cuando se hace el primero.
    if (!this.cabeza(wt) && !desde) {
      wt.head = { rama: nombre };
      return void out.push(`Cambiado a nueva rama '${nombre}'`);
    }
    if (desde) {
      const id = this.exigirRevision(wt, desde);
      const destino = this.arbolDe(id);
      this.protegerCambios(wt, this.rutasDistintas(this.arbolDe(this.cabeza(wt)), destino), 'checkout');
    }
    this.crearRama(wt, nombre, desde, { forzar });
    this.cambiarARama(wt, nombre, []);
    out.push(`Cambiado a nueva rama '${nombre}'`);
    return undefined;
  },

  /** `git switch rama` cuando la rama solo existe en el remoto. */
  seguirRemota(wt, rama, out) {
    const remota = Object.keys(wt.repo.remotas).find((r) => r.slice(r.indexOf('/') + 1) === rama);
    if (!remota) return false;
    this.crearRama(wt, rama, remota);
    this.cambiarARama(wt, rama, []);
    out.push(`rama '${rama}' configurada para rastrear '${remota}'.`, `Cambiado a nueva rama '${rama}'`);
    return true;
  },

  /** checkout --ours / --theirs: quedarse con un lado completo del conflicto. */
  elegirLado(wt, rutas, nuestro, out) {
    const op = wt.operacion;
    for (const ruta of rutas) {
      const r = this.abs(ruta).slice(wt.raiz.length + 1);
      if (!wt.conflictos.has(r) || !op) throw new Fallo(`error: la ruta '${ruta}' no está en conflicto`);
      const otro = op.tipo === 'merge' ? op.otro : op.actual.id || op.actual;
      this.volcar(wt, r, this.arbolDe(nuestro ? this.cabeza(wt) : otro)[r]);
    }
    out.push(`${plural(rutas.length, 'ruta actualizada', 'rutas actualizadas')} desde ${nuestro ? 'tu lado (ours)' : 'el otro lado (theirs)'}`);
  },

  siguienteBiseccion(wt, out) {
    const b = wt.bisect;
    if (!b.malo || !b.buenos.length)
      return void out.push(
        !b.malo && !b.buenos.length
          ? 'estado: esperando por los commits buenos y malos'
          : b.malo
            ? 'estado: esperando por commit(s) bueno(s), commit malo conocido'
            : 'estado: esperando por el commit malo, commit(s) bueno(s) conocido(s)'
      );
    const candidatos = this.rango([b.malo], b.buenos).filter((id) => !b.saltados.includes(id));
    if (candidatos.length <= 1) {
      b.hallado = b.malo;
      out.push(Color.negrita(`${b.malo} es el primer commit malo`), ...this.cabeceraCommit(wt, b.malo));
      return undefined;
    }
    const resto = candidatos.slice(1);
    const elegido = resto[Math.floor(resto.length / 2)];
    const faltan = Math.floor(resto.length / 2);
    const pasos = Math.max(0, Math.round(Math.log2(resto.length)));
    this.cambiarContenido(wt, this.arbolDe(elegido), 'bisect');
    wt.reflog.unshift({ id: elegido, previo: this.cabeza(wt), motivo: `checkout: moving to ${this.corto(elegido)}` });
    wt.head = { id: elegido };
    out.push(
      `Biseccionando: ${faltan === 1 ? 'falta 1 revisión' : `faltan ${faltan} revisiones`} por probar después de esto (aproximadamente ${plural(pasos, 'paso', 'pasos')})`,
      `[${this.corto(elegido)}] ${this.asunto(elegido)}`
    );
    return undefined;
  },

  conectar(repo, local, remota, out) {
    if (!local) return;
    repo.seguimiento[local] = remota;
    out.push(`rama '${local}' configurada para rastrear '${remota}'.`);
  },

  /** Mensajes que GitHub y GitLab devuelven al subir una rama. */
  avisarPlataforma(remoto, rama, esNueva, opciones, out) {
    if (rama === remoto.principal) return;
    const web = remoto.url.replace(/\.git$/, '').replace(/^git@([^:]+):/, 'https://$1/');
    if (remoto.tipo === 'gitlab') {
      if (opciones.some((x) => x.startsWith('merge_request.create'))) {
        const opcion = (n) => (opciones.find((x) => x.startsWith(`merge_request.${n}=`)) || '').split('=').slice(1).join('=');
        const destino = opcion('target') || remoto.principal;
        remoto.mrs.push({ rama, destino, titulo: opcion('title') || this.asunto(remoto.ramas[rama]) });
        out.push('remote:', `remote: Merge request creado para ${rama}:`, `remote:   ${web}/-/merge_requests/${remoto.mrs.length}`, 'remote:');
      } else if (esNueva) out.push('remote:', `remote: Para crear un merge request de ${rama}, visita:`, `remote:   ${web}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${encodeURIComponent(rama)}`, 'remote:');
    } else {
      if (opciones.length) out.push(Color.amarillo('remote: aviso: GitHub no admite las opciones de push de GitLab; se ignoran.'));
      if (esNueva) out.push('remote:', `remote: Crea un pull request para '${rama}' en GitHub visitando:`, `remote:   ${web}/pull/new/${rama}`, 'remote:');
    }
  },

  /** Archivos del índice cubiertos por algún patrón de Git LFS. */
  archivosLfs(wt) {
    const patrones = [...(wt.indice['.gitattributes'] || '').matchAll(/^(\S+) filter=lfs/gm)].map((m) => Texto.patron(m[1]));
    return Object.keys(wt.indice).filter((r) => patrones.some((p) => p.test(r)));
  },

  iniciarSubmodulos(wt, out, soloRegistrar = false) {
    for (const s of this.submodulos(wt)) {
      out.push(`Submódulo '${s.ruta}' (${s.url}) registrado para la ruta '${s.ruta}'`);
      const raiz = `${wt.raiz}/${s.ruta}`;
      if (soloRegistrar || this.arboles.has(raiz)) continue;
      const interno = this.clonar(s.url, raiz, out);
      const anotado = (wt.indice[s.ruta] || '').replace('Subproject commit ', '').trim();
      if (anotado && anotado !== this.cabeza(interno)) this.desacoplar(interno, anotado, [], true);
      out.push(`Ruta de submódulo '${s.ruta}': check out realizado a '${anotado || this.cabeza(interno)}'`);
    }
  },
});

/* ---------- Autocompletado con Tab ---------- */
/**
 * Calcula cómo completar la última palabra de la línea.
 * Devuelve {linea, opciones}: la línea ampliada con el prefijo común y, si hay
 * varias posibilidades, la lista para mostrarla.
 */
function completar(sim, linea) {
  const segmento = linea.split(/&&|;/).pop().replace(/^\s+/, '');
  const palabras = segmento.split(/\s+/);
  const actual = palabras.pop();
  const wt = sim.arbolActual();
  const ramas = wt ? [...Object.keys(wt.repo.ramas), ...Object.keys(wt.repo.remotas), ...Object.keys(wt.repo.etiquetas)] : [];
  const barra = actual.lastIndexOf('/');
  const carpeta = barra >= 0 ? actual.slice(0, barra + 1) : '';
  const rutas = () =>
    sim
      .listar(sim.abs(carpeta || '.'))
      .filter((e) => e.nombre !== '.git' && (!e.nombre.startsWith('.') || actual.slice(barra + 1).startsWith('.')))
      .map((e) => carpeta + e.nombre + (e.carpeta ? '/' : ''));
  let posibles;
  if (!palabras.length) posibles = ['git', ...Object.keys(Simulador.ordenes)];
  else if (palabras[0] === 'git') {
    const sub = palabras[1];
    if (palabras.length === 1) posibles = Object.keys(AYUDA_GIT);
    else if (actual.startsWith('-') && AYUDA_GIT[sub]) posibles = [...new Set(AYUDA_GIT[sub][1].join(' ').match(/--?[a-z][\w-]*=?/g) || [])];
    else if (['switch', 'checkout', 'merge', 'rebase', 'branch', 'cherry-pick', 'log', 'show', 'reset', 'push', 'pull', 'worktree', 'revert', 'fetch', 'diff', 'tag'].includes(sub)) {
      const remotos = ['push', 'pull', 'fetch'].includes(sub) && wt && palabras.filter((p) => !p.startsWith('-')).length === 2 ? Object.keys(wt.repo.remotos) : null;
      posibles = remotos || [...ramas, ...(['checkout', 'diff', 'reset', 'log'].includes(sub) ? rutas() : [])];
    } else if (sub === 'help') posibles = Object.keys(AYUDA_GIT);
    else if (['stash', 'bisect', 'remote', 'submodule', 'lfs'].includes(sub) && palabras.length === 2)
      posibles = { stash: ['push', 'pop', 'apply', 'list', 'show', 'drop', 'clear'], bisect: ['start', 'bad', 'good', 'run', 'skip', 'log', 'reset'], remote: ['add', 'remove', 'rename', 'set-url', 'show'], submodule: ['add', 'status', 'update', 'init'], lfs: ['install', 'track', 'ls-files'] }[sub];
    else posibles = rutas();
  } else posibles = rutas();
  const encajan = [...new Set(posibles)].filter((p) => p.startsWith(actual));
  if (!encajan.length) return { linea, opciones: [] };
  let comun = encajan[0];
  for (const e of encajan) while (!e.startsWith(comun)) comun = comun.slice(0, -1);
  const base = linea.slice(0, linea.length - actual.length);
  const cierre = encajan.length === 1 && !/[/=]$/.test(comun) ? ' ' : '';
  return { linea: base + comun + cierre, opciones: encajan.length > 1 && comun === actual ? encajan : [] };
}

/* ==========================================================================
   5. RETOS
   ==========================================================================
   Cada reto declara:
     id, modulo, titulo   identificación (el id se guarda en localStorage)
     texto                enunciado en HTML
     preparar(s)          deja el simulador en la situación de partida
     objetivos            [{texto, ok(s), fijo}]; con `fijo`, una vez cumplido no se pierde
     pistas               ayudas progresivas, en HTML
     solucion             órdenes que lo resuelven; se enseñan tras la última pista
     visual               en lugar de consola, abre un simulador de plataforma (sección 8)
   ========================================================================== */
const Retos = (() => {
  /* ---------- Ayudas para preparar escenarios ---------- */

  /** Guarda una serie de commits: [mensaje, {archivo: contenido | null}]. */
  const guardar = (s, ...commits) => {
    for (const [mensaje, archivos] of commits) {
      for (const [ruta, contenido] of Object.entries(archivos)) {
        if (contenido === null) s.archivos.delete(s.abs(ruta));
        else s.escribir(ruta, contenido);
      }
      s.preparar('git add -A', `git commit -m "${mensaje}"`);
    }
  };

  /** Crea ~/proyecto con historial y entra en él. */
  const proyecto = (s, ...commits) => {
    s.preparar('mkdir proyecto', 'cd proyecto', 'git init');
    guardar(s, ...commits);
  };

  const GITHUB = 'https://github.com/equipo/tienda.git';
  const GITLAB = 'https://gitlab.com/equipo/tienda.git';

  /** Proyecto ya conectado y sincronizado con un remoto. */
  const conRemoto = (s, url, { protegidas = [], bloqueaSecretos = false }, ...commits) => {
    proyecto(s, ...commits);
    const remoto = s.crearRemoto(url, { bloqueaSecretos });
    s.preparar(`git remote add origin ${url}`, 'git push -u origin main');
    remoto.protegidas = new Set(protegidas); // la protección se activa tras la primera subida
  };

  /* ---------- Ayudas para comprobar objetivos ---------- */
  const arbol = (s, carpeta = 'proyecto') => s.arboles.get(`${HOGAR}/${carpeta}`);
  const repo = (s) => (arbol(s) ? arbol(s).repo : null);
  const punta = (s, rama) => (repo(s) && repo(s).ramas[rama] ? s.commit(repo(s).ramas[rama]) : null);
  const cabeza = (s) => {
    const id = arbol(s) && s.cabeza(arbol(s));
    return id ? s.commit(id) : null;
  };
  const enRama = (s, rama) => Boolean(arbol(s)) && arbol(s).head.rama === rama;
  const historia = (s, rama) => (punta(s, rama) ? s.rango([repo(s).ramas[rama]]).map((id) => s.commit(id)) : []);
  const disco = (s) => (arbol(s) ? s.trabajo(arbol(s)) : {});
  const limpio = (s) => Boolean(arbol(s)) && !s.sucio(arbol(s)) && !arbol(s).operacion;
  const contiene = (s, rama, id) => Boolean(punta(s, rama)) && s.esAncestro(id, repo(s).ramas[rama]);
  const porAsunto = (s, texto) => [...s.objetos.values()].find((c) => c.mensaje.startsWith(texto));
  const sinMarcadores = (t) => t !== undefined && !/^(<{7}|={7}|>{7})/m.test(t);
  /** ¿Se ha usado `git show` (u otra orden) con una revisión que resuelve al commit dado? */
  const haMostrado = (s, id) =>
    s.usos.some((u) => {
      const m = u.codigo === 0 && u.texto.match(/^git show (?:--\S+ )*([^\s-]\S*)/);
      return m && s.resolver(arbol(s), m[1]) === id;
    });

  const CONVENCIONAL = /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([\w-]+\))?!?: \S/;

  const lista = [
    /* ===================== Módulo 1 · Fundamentos ===================== */
    {
      id: 'm1-explorar',
      modulo: 1,
      titulo: 'Reconoce el terreno',
      texto: 'Estás en un proyecto que ya usa Git. Averigua qué hay, qué opina Git de cada archivo y prepara <code>notas.txt</code> para el próximo commit. Fíjate en el diagrama: verás cómo el archivo cambia de zona.',
      preparar(s) {
        proyecto(s, ['docs: README inicial', { 'README.md': '# Mi proyecto\n' }]);
        s.escribir('notas.txt', 'Ideas para la próxima versión\n');
      },
      objetivos: [
        { texto: 'Lista todos los archivos, incluida la carpeta oculta .git', ok: (s) => s.uso(/^ls .*-\w*a/i), fijo: true },
        { texto: 'Pregunta a Git por el estado del proyecto', ok: (s) => s.uso(/^git (status|st)\b/), fijo: true },
        { texto: 'Lleva notas.txt al staging', ok: (s) => arbol(s).indice['notas.txt'] !== undefined },
      ],
      pistas: ['<code>ls -a</code> muestra también los nombres que empiezan por punto.', '<code>git status</code> te dice en rojo qué falta por preparar y, justo debajo, qué orden usar.'],
      solucion: ['ls -a', 'git status', 'git add notas.txt'],
    },
    {
      id: 'm1-primer-commit',
      modulo: 1,
      titulo: 'Tu primer commit',
      texto: 'La carpeta <code>~/proyecto</code> está vacía. Inicializa el repositorio, crea un archivo, añádelo al staging y haz tu primer commit con el mensaje <code>feat: inicio</code>.',
      preparar(s) {
        s.preparar('mkdir proyecto', 'cd proyecto');
      },
      objetivos: [
        { texto: 'Inicializa el repositorio', ok: (s) => Boolean(arbol(s)) },
        { texto: 'Crea un archivo y añádelo al staging', ok: (s) => Boolean(arbol(s)) && Object.keys(arbol(s).indice).length > 0 },
        { texto: 'Haz un commit con el mensaje «feat: inicio»', ok: (s) => Boolean(cabeza(s)) && cabeza(s).mensaje === 'feat: inicio' },
      ],
      pistas: ['Son cuatro órdenes: una para crear el repositorio, otra para crear el archivo (<code>touch</code>) y dos más de Git.', 'El mensaje va entre comillas: <code>git commit -m "feat: inicio"</code>. Si te equivocas, corrígelo con <code>git commit --amend -m "…"</code>.'],
      solucion: ['git init', 'touch index.html', 'git add index.html', 'git commit -m "feat: inicio"'],
    },
    {
      id: 'm1-head',
      modulo: 1,
      titulo: '¿Qué es HEAD?',
      texto: 'HEAD no tiene misterio: es un archivo de texto que apunta a la rama actual. Compruébalo leyéndolo, y después mira a qué commit lleva esa rama.',
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Hola</h1>\n' }], ['feat: estilos', { 'estilos.css': 'h1 { color: teal }\n' }], ['fix: título', { 'index.html': '<h1>Hola, mundo</h1>\n' }]);
      },
      objetivos: [
        { texto: 'Lee el contenido de .git/HEAD', ok: (s) => s.uso(/^cat (.*\/)?\.git\/HEAD$|^cat HEAD$/), fijo: true },
        { texto: 'Recorre el historial con git log', ok: (s) => s.uso(/^git log/), fijo: true },
        { texto: 'Muestra el commit anterior al actual (HEAD~1)', ok: (s) => haMostrado(s, porAsunto(s, 'feat: estilos').id), fijo: true },
      ],
      pistas: ['<code>cat</code> sirve para leer cualquier archivo, también los que hay dentro de <code>.git</code>.', '<code>git show HEAD~1</code> enseña el commit que está un paso por detrás.'],
      solucion: ['cat .git/HEAD', 'git log --oneline', 'git show HEAD~1'],
    },

    /* ===================== Módulo 2 · Git esencial ===================== */
    {
      id: 'm2-config',
      modulo: 2,
      titulo: 'Preséntate a Git',
      texto: 'En este equipo nadie ha configurado Git. Intenta hacer un commit, lee el error y configura tu nombre y tu correo para poder terminarlo.',
      preparar(s) {
        proyecto(s);
        s.configGlobal = { 'init.defaultbranch': 'main' };
        s.escribir('README.md', '# Agenda\n');
        s.preparar('git add README.md');
      },
      objetivos: [
        { texto: 'Configura user.name', ok: (s) => Boolean(s.configurado('user.name', arbol(s))) },
        { texto: 'Configura user.email con una dirección válida', ok: (s) => /.+@.+\..+/.test(s.configurado('user.email', arbol(s)) || '') },
        { texto: 'Haz el commit pendiente', ok: (s) => Boolean(cabeza(s)) },
      ],
      pistas: ['El propio mensaje de error de <code>git commit</code> incluye las dos órdenes que necesitas.', 'Con <code>--global</code> la configuración vale para todos tus repositorios; sin él, solo para este.'],
      solucion: ['git config --global user.name "Ada Lovelace"', 'git config --global user.email "ada@ejemplo.com"', 'git commit -m "docs: añade README"'],
    },
    {
      id: 'm2-add',
      modulo: 2,
      titulo: 'Un commit con solo lo necesario',
      texto: 'Has tocado tres archivos, pero <code>borrador.txt</code> aún no está listo. Haz un commit que incluya <code>index.html</code> y <code>estilos.css</code>, y deja fuera el borrador.',
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
        s.escribir('index.html', '<link rel="stylesheet" href="estilos.css">\n<h1>Tienda</h1>\n');
        s.escribir('estilos.css', 'body { font-family: sans-serif }\n');
        s.escribir('borrador.txt', 'Texto a medias…\n');
      },
      objetivos: [
        { texto: 'Consulta el estado antes de preparar nada', ok: (s) => s.uso(/^git status/), fijo: true },
        { texto: 'El último commit incluye index.html y estilos.css', ok: (s) => cabeza(s).arbol['estilos.css'] !== undefined && /link/.test(cabeza(s).arbol['index.html'] || '') },
        { texto: 'borrador.txt sigue en tu carpeta, sin seguimiento', ok: (s) => disco(s)['borrador.txt'] !== undefined && arbol(s).indice['borrador.txt'] === undefined && cabeza(s).orden > 1 },
      ],
      pistas: ['<code>git add</code> admite varios archivos separados por espacios.', 'Evita <code>git add .</code> esta vez: también prepararía el borrador. Si ya lo has hecho, sácalo con <code>git restore --staged borrador.txt</code>.'],
      solucion: ['git status', 'git add index.html estilos.css', 'git commit -m "feat: aplica estilos a la portada"'],
    },
    {
      id: 'm2-gitignore',
      modulo: 2,
      titulo: 'Lo que nunca debe subir',
      texto: 'Hay una carpeta <code>node_modules/</code> enorme y un <code>.env</code> con contraseñas. Crea un <code>.gitignore</code> que excluya ambos y después haz un commit con todo lo demás.',
      preparar(s) {
        s.preparar('mkdir proyecto', 'cd proyecto', 'git init');
        s.escribir('app.js', "console.log('Hola');\n");
        s.escribir('package.json', '{ "name": "tienda" }\n');
        s.escribir('.env', 'DB_PASSWORD=supersecreta\n');
        s.escribir('node_modules/express/index.js', '// 50 000 líneas\n');
      },
      objetivos: [
        { texto: '.gitignore excluye node_modules y .env', ok: (s) => Texto.ignorada('.env', disco(s)['.gitignore']) && Texto.ignorada('node_modules/express/index.js', disco(s)['.gitignore']) },
        { texto: 'El commit incluye app.js y el propio .gitignore', ok: (s) => Boolean(cabeza(s)) && ['app.js', '.gitignore'].every((r) => cabeza(s).arbol[r] !== undefined) },
        { texto: 'El commit no incluye ni .env ni node_modules', ok: (s) => Boolean(cabeza(s)) && !Object.keys(cabeza(s).arbol).some((r) => r === '.env' || r.startsWith('node_modules')) },
      ],
      pistas: ['Crea el archivo con <code>nano .gitignore</code>, o con <code>echo "node_modules/" &gt; .gitignore</code> y luego <code>echo ".env" &gt;&gt; .gitignore</code>.', 'Comprueba con <code>git status</code> que los archivos ignorados ya no aparecen antes de usar <code>git add .</code>'],
      solucion: ['echo "node_modules/" > .gitignore', 'echo ".env" >> .gitignore', 'git status', 'git add .', 'git commit -m "chore: proyecto inicial"'],
    },
    {
      id: 'm2-diff',
      modulo: 2,
      titulo: 'Revisa antes de guardar',
      texto: 'Alguien ha tocado <code>precio.js</code>. Mira qué ha cambiado, prepáralo, revisa lo que está en staging y solo entonces haz el commit.',
      preparar(s) {
        proyecto(s, ['feat: cálculo de precio', { 'precio.js': 'const IVA = 0.18;\n\nfunction total(base) {\n  return base + base * IVA;\n}\n' }]);
        s.escribir('precio.js', 'const IVA = 0.21;\n\nfunction total(base) {\n  return base + base * IVA;\n}\n');
      },
      objetivos: [
        { texto: 'Mira los cambios sin preparar con git diff', ok: (s) => s.uso(/^git diff(?!.*(--staged|--cached))/), fijo: true },
        { texto: 'Mira los cambios preparados con git diff --staged', ok: (s) => s.usos.some((u, i) => /^git diff.*(--staged|--cached)/.test(u.texto) && s.usos.slice(0, i).some((p) => /^git add/.test(p.texto) && p.codigo === 0)), fijo: true },
        { texto: 'Haz el commit', ok: (s) => /0\.21/.test(cabeza(s).arbol['precio.js']) },
      ],
      pistas: ['<code>git diff</code> compara tu carpeta con el staging. Después de <code>git add</code> ya no muestra nada: por eso existe <code>--staged</code>.', 'El orden es: <code>git diff</code>, <code>git add precio.js</code>, <code>git diff --staged</code>, <code>git commit</code>.'],
      solucion: ['git diff', 'git add precio.js', 'git diff --staged', 'git commit -m "fix: actualiza el IVA al 21 %"'],
    },
    {
      id: 'm2-restore',
      modulo: 2,
      titulo: 'Deshaz sin miedo',
      texto: 'Dos despistes: has estropeado <code>app.js</code> (sin prepararlo) y has añadido al staging <code>claves.txt</code>, que no debía ir. Recupera el primero y saca el segundo del staging sin borrarlo de tu carpeta.',
      preparar(s) {
        proyecto(s, ['feat: arranque', { 'app.js': "const app = crearApp();\napp.listen(3000);\n" }]);
        s.escribir('app.js', 'asdfghjkl\n');
        s.escribir('claves.txt', 'admin / 1234\n');
        s.preparar('git add claves.txt');
      },
      objetivos: [
        { texto: 'app.js vuelve a su última versión guardada', ok: (s) => /listen\(3000\)/.test(disco(s)['app.js'] || '') },
        { texto: 'claves.txt ya no está en staging', ok: (s) => arbol(s).indice['claves.txt'] === undefined && cabeza(s).arbol['claves.txt'] === undefined },
        { texto: 'claves.txt sigue existiendo en tu carpeta', ok: (s) => disco(s)['claves.txt'] !== undefined && arbol(s).indice['claves.txt'] === undefined },
      ],
      pistas: ['<code>git status</code> sugiere la orden exacta para cada caso.', '<code>git restore archivo</code> descarta cambios del disco. Con <code>--staged</code> solo lo saca del staging.'],
      solucion: ['git status', 'git restore app.js', 'git restore --staged claves.txt'],
    },
    {
      id: 'm2-rm',
      modulo: 2,
      titulo: 'Deja de seguir un archivo',
      texto: '<code>.env</code> se coló en un commit antiguo y, aunque ya figura en <code>.gitignore</code>, Git lo sigue vigilando. Haz que deje de seguirlo, pero consérvalo en tu disco. Aprovecha para borrar del todo <code>viejo.js</code> y guarda ambas cosas en un commit.',
      preparar(s) {
        proyecto(
          s,
          ['feat: api', { 'api.js': 'export const url = process.env.URL;\n', '.env': 'URL=http://localhost\n', 'viejo.js': '// ya no se usa\n' }],
          ['chore: ignora .env', { '.gitignore': '.env\n' }]
        );
      },
      objetivos: [
        { texto: '.env ya no está en el último commit', ok: (s) => cabeza(s).arbol['.env'] === undefined },
        { texto: '.env sigue en tu carpeta', ok: (s) => disco(s)['.env'] !== undefined && cabeza(s).arbol['.env'] === undefined },
        { texto: 'viejo.js ha desaparecido del commit y del disco', ok: (s) => cabeza(s).arbol['viejo.js'] === undefined && disco(s)['viejo.js'] === undefined },
      ],
      pistas: ['<code>.gitignore</code> no afecta a lo que ya tiene seguimiento: primero hay que sacarlo con <code>git rm --cached</code>.', 'Atención: el archivo seguirá en los commits antiguos. Si contenía claves reales, cámbialas.'],
      solucion: ['git rm --cached .env', 'git rm viejo.js', 'git commit -m "chore: deja de seguir .env y elimina código muerto"'],
    },
    {
      id: 'm2-log',
      modulo: 2,
      titulo: 'Detective del historial',
      texto: '¿En qué commit se creó <code>login.js</code>? Encuéntralo en el historial y muestra sus cambios completos.',
      preparar(s) {
        proyecto(
          s,
          ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }],
          ['style: colores nuevos', { 'estilos.css': 'h1 { color: navy }\n' }],
          ['feat: acceso de usuarios', { 'login.js': "export function entrar(usuario) {\n  return usuario.activo;\n}\n" }],
          ['fix: enlace roto', { 'index.html': '<h1>Tienda</h1>\n<a href="/ofertas">Ofertas</a>\n' }],
          ['docs: instrucciones', { 'README.md': '# Tienda\n' }]
        );
      },
      objetivos: [
        { texto: 'Consulta el historial', ok: (s) => s.uso(/^git log/), fijo: true },
        { texto: 'Muestra con git show el commit que creó login.js', ok: (s) => haMostrado(s, porAsunto(s, 'feat: acceso de usuarios').id), fijo: true },
      ],
      pistas: ['<code>git log --oneline --stat</code> enseña qué archivos toca cada commit; <code>git log -- login.js</code> filtra solo los de ese archivo.', 'Copia el hash corto (7 caracteres) y úsalo en <code>git show</code>. También puedes hacer clic en un commit del diagrama para escribir su hash en la consola.'],
      solucion: ['git log --oneline -- login.js', 'git show HEAD~2'],
    },

    /* ===================== Módulo 3 · Ramas y fusión ===================== */
    {
      id: 'm3-rama',
      modulo: 3,
      titulo: 'Tu primera rama',
      texto: 'Crea la rama <code>feature/saludo</code>, cámbiate a ella y haz un commit allí. La rama <code>main</code> no debe moverse.',
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }], ['docs: README', { 'README.md': '# Tienda\n' }]);
      },
      objetivos: [
        { texto: 'Existe la rama feature/saludo y estás en ella', ok: (s) => enRama(s, 'feature/saludo') },
        { texto: 'La rama tiene un commit que main no tiene', ok: (s) => Boolean(punta(s, 'feature/saludo')) && s.rango([repo(s).ramas['feature/saludo']], [repo(s).ramas.main]).length > 0 },
        { texto: 'main sigue donde estaba', ok: (s) => punta(s, 'main').mensaje === 'docs: README' && Boolean(punta(s, 'feature/saludo')) },
      ],
      pistas: ['<code>git switch -c nombre</code> crea la rama y te cambia a ella en un paso.', 'Para tener algo que guardar: <code>echo "Hola" &gt; saludo.txt</code>, luego <code>git add</code> y <code>git commit</code>.'],
      solucion: ['git switch -c feature/saludo', 'echo "Hola" > saludo.txt', 'git add saludo.txt', 'git commit -m "feat: añade saludo"'],
    },
    {
      id: 'm3-ff',
      modulo: 3,
      titulo: 'Fusión fast-forward',
      texto: '<code>feature/menu</code> está terminada y <code>main</code> no ha cambiado desde que se creó. Fusiónala en <code>main</code> y borra la rama. Observa que no aparece ningún commit nuevo: la etiqueta de <code>main</code> solo avanza.',
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
        s.preparar('git switch -c feature/menu');
        guardar(s, ['feat: menú', { 'menu.html': '<nav>Inicio</nav>\n' }], ['feat: enlaces del menú', { 'menu.html': '<nav>Inicio Ofertas</nav>\n' }]);
      },
      objetivos: [
        { texto: 'Cámbiate a main', ok: (s) => enRama(s, 'main') },
        { texto: 'main contiene los commits del menú, sin commit de fusión', ok: (s) => punta(s, 'main').mensaje === 'feat: enlaces del menú' },
        { texto: 'Borra la rama feature/menu', ok: (s) => !punta(s, 'feature/menu') },
      ],
      pistas: ['La fusión se hace siempre desde la rama que recibe los cambios. Primero cámbiate a <code>main</code>.', '<code>git merge feature/menu</code> y después <code>git branch -d feature/menu</code>.'],
      solucion: ['git switch main', 'git merge feature/menu', 'git branch -d feature/menu'],
    },
    {
      id: 'm3-tres-bandas',
      modulo: 3,
      titulo: 'Fusión a tres bandas',
      texto: 'Mientras trabajabas en <code>feature/perfil</code>, <code>main</code> también avanzó. Fusiona la rama y mira el historial en forma de grafo: verás un commit con dos padres.',
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
        s.preparar('git switch -c feature/perfil');
        guardar(s, ['feat: página de perfil', { 'perfil.html': '<h1>Perfil</h1>\n' }]);
        s.preparar('git switch main');
        guardar(s, ['fix: título de la portada', { 'index.html': '<h1>Tienda online</h1>\n' }]);
      },
      objetivos: [
        { texto: 'Fusiona feature/perfil en main', ok: (s) => contiene(s, 'main', porAsunto(s, 'feat: página de perfil').id) },
        { texto: 'La punta de main es un commit de fusión', ok: (s) => punta(s, 'main').padres.length === 2 },
        { texto: 'Muestra el historial como grafo', ok: (s) => s.uso(/^git log.*--graph/), fijo: true },
      ],
      pistas: ['Ya estás en <code>main</code>: basta con <code>git merge</code> y el nombre de la rama.', '<code>git log --oneline --graph --all</code> dibuja las ramas con caracteres.'],
      solucion: ['git merge feature/perfil', 'git log --oneline --graph --all'],
    },
    {
      id: 'm3-conflicto',
      modulo: 3,
      titulo: 'Resuelve un conflicto',
      texto: 'Dos ramas han cambiado la misma línea de <code>titulo.txt</code>. Fusiona <code>feature/titulo</code> en <code>main</code>, decide qué texto se queda, elimina los marcadores y termina la fusión.',
      preparar(s) {
        proyecto(s, ['feat: textos', { 'titulo.txt': 'Bienvenida\nTienda de libros\nHorario: 9 a 14 h\n' }]);
        s.preparar('git switch -c feature/titulo');
        guardar(s, ['feat: título más cercano', { 'titulo.txt': 'Bienvenida\nTu librería de barrio\nHorario: 9 a 14 h\n' }]);
        s.preparar('git switch main');
        guardar(s, ['feat: título con ciudad', { 'titulo.txt': 'Bienvenida\nTienda de libros en Sevilla\nHorario: 9 a 14 h\n' }]);
      },
      objetivos: [
        { texto: 'Inicia la fusión', ok: (s) => s.intento(/^git merge (?!--)/), fijo: true },
        { texto: 'titulo.txt no contiene marcadores de conflicto', ok: (s) => s.intento(/^git merge/) && sinMarcadores(disco(s)['titulo.txt']) },
        { texto: 'Termina la fusión con un commit', ok: (s) => punta(s, 'main').padres.length === 2 && sinMarcadores(punta(s, 'main').arbol['titulo.txt']) },
      ],
      pistas: ['Tras el <code>git merge</code>, abre el archivo con <code>nano titulo.txt</code>. Entre <code>&lt;&lt;&lt;&lt;&lt;&lt;&lt; HEAD</code> y <code>=======</code> está tu versión; después, la otra.', 'Deja solo el texto que quieras, guarda, y luego <code>git add titulo.txt</code> y <code>git commit</code>. Si te lías, <code>git merge --abort</code> vuelve al principio.'],
      solucion: ['git merge feature/titulo', { orden: 'nano titulo.txt', editor: [(t) => t.replace(/<{7}[^]*>{7}.*\n/, 'Tu librería de barrio en Sevilla\n')], nota: 'deja una sola versión y borra los tres marcadores' }, 'git add titulo.txt', 'git commit -m "merge: unifica el título"'],
    },
    {
      id: 'm3-rebase',
      modulo: 3,
      titulo: 'Historial lineal con rebase',
      texto: 'Tu rama <code>feature/buscador</code> salió de un <code>main</code> que ya es antiguo. Reaplícala sobre el <code>main</code> actual y después fusiónala: esta vez será un fast-forward limpio.',
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
        s.preparar('git switch -c feature/buscador');
        guardar(s, ['feat: caja de búsqueda', { 'buscador.js': 'export const buscar = () => [];\n' }], ['feat: resultados', { 'resultados.html': '<ul></ul>\n' }]);
        s.preparar('git switch main');
        guardar(s, ['fix: accesibilidad', { 'index.html': '<h1 lang="es">Tienda</h1>\n' }]);
        s.preparar('git switch feature/buscador');
      },
      objetivos: [
        { texto: 'feature/buscador parte del último commit de main', ok: (s) => limpio(s) && (historia(s, 'feature/buscador').length === 4 || historia(s, 'main').length === 4) },
        { texto: 'main incluye la rama sin commit de fusión', ok: (s) => historia(s, 'main').length === 4 && historia(s, 'main').every((c) => c.padres.length < 2) },
      ],
      pistas: ['Estando en <code>feature/buscador</code>, ejecuta <code>git rebase main</code>. Compara los hashes antes y después: son commits nuevos.', 'Luego <code>git switch main</code> y <code>git merge feature/buscador</code>.'],
      solucion: ['git rebase main', 'git switch main', 'git merge feature/buscador'],
    },
    {
      id: 'm3-rebase-i',
      modulo: 3,
      titulo: 'Limpia tu rama antes de compartirla',
      texto: 'Tu rama tiene cuatro commits, pero dos son ruido (<code>wip</code> y <code>arreglo typo</code>). Usa un rebase interactivo para dejar solo dos commits con mensajes que se entiendan, sin perder código.',
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
        s.preparar('git switch -c feature/contacto');
        guardar(
          s,
          ['feat: formulario de contacto', { 'contacto.html': '<form></form>\n' }],
          ['wip', { 'contacto.html': '<form>\n  <input name="corero">\n</form>\n' }],
          ['arreglo typo', { 'contacto.html': '<form>\n  <input name="correo">\n</form>\n' }],
          ['feat: validación del correo', { 'validar.js': "export const valido = (c) => c.includes('@');\n" }]
        );
      },
      objetivos: [
        { texto: 'La rama tiene exactamente dos commits sobre main', ok: (s) => Boolean(punta(s, 'feature/contacto')) && limpio(s) && s.rango([repo(s).ramas['feature/contacto']], [repo(s).ramas.main]).length === 2 },
        { texto: 'Ningún commit se titula «wip» ni «arreglo typo»', ok: (s) => limpio(s) && !historia(s, 'feature/contacto').some((c) => /^(wip|arreglo typo)/.test(c.mensaje)) },
        { texto: 'El código final es el mismo', ok: (s) => limpio(s) && historia(s, 'feature/contacto').length < 5 && /correo/.test(disco(s)['contacto.html'] || '') && disco(s)['validar.js'] !== undefined },
      ],
      pistas: ['<code>git rebase -i HEAD~4</code> abre un editor con la lista de commits, del más antiguo al más nuevo.', 'Cambia <code>pick</code> por <code>fixup</code> en las líneas de <code>wip</code> y <code>arreglo typo</code>: se unirán al commit anterior y su mensaje se descarta.'],
      solucion: [{ orden: 'git rebase -i HEAD~4', editor: [(t) => t.replace(/^pick (\w+ (?:wip|arreglo typo))/gm, 'fixup $1')], nota: 'cambia pick por fixup en «wip» y «arreglo typo»' }],
    },
    {
      id: 'm3-cherry',
      modulo: 3,
      titulo: 'Solo ese commit',
      texto: 'En <code>develop</code> hay un arreglo urgente mezclado con trabajo sin terminar. Copia a <code>main</code> únicamente el commit <code>fix: redondeo del total</code>.',
      preparar(s) {
        proyecto(s, ['feat: carrito', { 'carrito.js': 'export const total = (p) => p * 1.21;\n' }]);
        s.preparar('git switch -c develop');
        guardar(
          s,
          ['feat: cupones a medias', { 'cupones.js': '// TODO\n' }],
          ['fix: redondeo del total', { 'carrito.js': 'export const total = (p) => Math.round(p * 121) / 100;\n' }],
          ['feat: envíos a medias', { 'envios.js': '// TODO\n' }]
        );
        s.preparar('git switch main');
      },
      objetivos: [
        { texto: 'main contiene el arreglo del redondeo', ok: (s) => /Math\.round/.test(punta(s, 'main').arbol['carrito.js']) },
        { texto: 'main no contiene el trabajo sin terminar', ok: (s) => punta(s, 'main').arbol['cupones.js'] === undefined && punta(s, 'main').arbol['envios.js'] === undefined && historia(s, 'main').length === 2 },
      ],
      pistas: ['Busca el hash con <code>git log --oneline develop</code>.', 'Desde <code>main</code>: <code>git cherry-pick</code> y el hash. También vale <code>develop~1</code>, el penúltimo commit de la rama.'],
      solucion: ['git log --oneline develop', 'git cherry-pick develop~1'],
    },
    {
      id: 'm3-stash',
      modulo: 3,
      titulo: 'Interrupción urgente',
      texto: 'Estás a mitad de un cambio en <code>feature/pago</code> y te piden corregir <code>precio.txt</code> en <code>main</code> ahora mismo. Aparca tu trabajo, haz el arreglo en <code>main</code> con un commit y vuelve para recuperarlo.',
      preparar(s) {
        proyecto(s, ['feat: precios', { 'precio.txt': '100\n', 'pago.js': '// vacío\n' }]);
        s.preparar('git switch -c feature/pago');
        guardar(s, ['feat: pasarela', { 'pago.js': 'export const pagar = () => {};\n' }]);
        s.escribir('pago.js', 'export const pagar = (importe) => {\n  // a medias\n};\n');
      },
      objetivos: [
        { texto: 'Aparca tus cambios con git stash', ok: (s) => s.uso(/^git stash( push| save| -|$)/), fijo: true },
        { texto: 'main tiene un commit nuevo que cambia precio.txt', ok: (s) => punta(s, 'main').arbol['precio.txt'] !== '100\n' },
        { texto: 'De vuelta en feature/pago, recupera tus cambios', ok: (s) => s.uso(/^git stash( push| save| -|$)/) && enRama(s, 'feature/pago') && /a medias/.test(disco(s)['pago.js']) && repo(s).stash.length === 0 },
      ],
      pistas: ['Si intentas cambiar de rama sin más, Git se niega para no pisar tus cambios. <code>git stash</code> los guarda aparte.', 'Al volver a la rama, <code>git stash pop</code> los devuelve y vacía la pila.'],
      solucion: ['git stash push -m "pago a medias"', 'git switch main', 'echo "95" > precio.txt', 'git commit -am "fix: precio correcto"', 'git switch feature/pago', 'git stash pop'],
    },
    {
      id: 'm3-tag',
      modulo: 3,
      titulo: 'Marca una versión',
      texto: 'Publica la versión actual con un tag anotado <code>v1.0.0</code>. Además, etiqueta como <code>v0.9.0</code> el commit antiguo cuyo mensaje es <code>chore: versión beta</code>.',
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }], ['chore: versión beta', { 'version.txt': '0.9.0\n' }], ['fix: enlaces', { 'index.html': '<h1>Tienda</h1>\n<a href="/">Inicio</a>\n' }], ['chore: versión estable', { 'version.txt': '1.0.0\n' }]);
      },
      objetivos: [
        { texto: 'v1.0.0 es un tag anotado sobre el último commit', ok: (s) => { const t = repo(s).etiquetas['v1.0.0']; return Boolean(t && t.mensaje) && t.id === cabeza(s).id; } },
        { texto: 'v0.9.0 apunta al commit de la beta', ok: (s) => { const t = repo(s).etiquetas['v0.9.0']; return Boolean(t) && t.id === porAsunto(s, 'chore: versión beta').id; } },
      ],
      pistas: ['Un tag anotado lleva <code>-a</code> y un mensaje: <code>git tag -a v1.0.0 -m "Primera versión estable"</code>.', 'Para etiquetar un commit antiguo, añade su hash al final: <code>git tag v0.9.0 HEAD~2</code>.'],
      solucion: ['git tag -a v1.0.0 -m "Primera versión estable"', 'git tag v0.9.0 HEAD~2', 'git tag'],
    },

    /* ===================== Módulo 4 · Historial y rescate ===================== */
    {
      id: 'm4-soft',
      modulo: 4,
      titulo: 'Junta tres commits en uno',
      texto: 'Has hecho tres commits minúsculos seguidos y aún no los has compartido. Retrocede tres pasos conservando los cambios en staging y guárdalos en un único commit.',
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }], ['pie 1', { 'pie.html': '<footer>\n' }], ['pie 2', { 'pie.html': '<footer>\n  © Tienda\n' }], ['pie 3', { 'pie.html': '<footer>\n  © Tienda\n</footer>\n' }]);
      },
      objetivos: [
        { texto: 'Usa git reset --soft', ok: (s) => s.uso(/^git reset --soft/), fijo: true },
        { texto: 'main tiene solo dos commits', ok: (s) => historia(s, 'main').length === 2 },
        { texto: 'El último commit contiene el pie completo', ok: (s) => historia(s, 'main').length === 2 && /<\/footer>/.test(cabeza(s).arbol['pie.html'] || '') },
      ],
      pistas: ['<code>--soft</code> solo mueve la rama: staging y carpeta quedan intactos.', '<code>git reset --soft HEAD~3</code> y después un <code>git commit</code> normal.'],
      solucion: ['git reset --soft HEAD~3', 'git commit -m "feat: pie de página"'],
    },
    {
      id: 'm4-mixed',
      modulo: 4,
      titulo: 'Divide un commit',
      texto: 'El último commit mezcla dos cosas sin relación: <code>login.js</code> y <code>LICENSE</code>. Deshazlo sin perder los archivos y crea dos commits, uno para cada uno.',
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }], ['cosas', { 'login.js': 'export const entrar = () => true;\n', LICENSE: 'MIT\n' }]);
      },
      objetivos: [
        { texto: 'El commit «cosas» ya no está en main', ok: (s) => !historia(s, 'main').some((c) => c.mensaje === 'cosas') },
        {
          texto: 'login.js y LICENSE llegan en commits distintos',
          ok: (s) => {
            const nuevos = historia(s, 'main').slice(0, -1);
            const toca = (c) => s.rutasDistintas(s.arbolDe(c.padres[0]), c.arbol);
            return nuevos.length === 2 && nuevos.every((c) => toca(c).length === 1) && ['login.js', 'LICENSE'].every((r) => cabeza(s).arbol[r] !== undefined);
          },
        },
      ],
      pistas: ['<code>git reset HEAD~1</code> (modo <code>--mixed</code>, el de por defecto) deshace el commit y vacía el staging, pero no toca tus archivos.', 'Después, dos veces: <code>git add</code> de un solo archivo y <code>git commit</code>.'],
      solucion: ['git reset HEAD~1', 'git add login.js', 'git commit -m "feat: acceso de usuarios"', 'git add LICENSE', 'git commit -m "docs: añade licencia MIT"'],
    },
    {
      id: 'm4-reflog',
      modulo: 4,
      titulo: 'Recupera lo irrecuperable',
      texto: 'Pánico: acabas de ejecutar <code>git reset --hard HEAD~2</code> y han desaparecido dos commits. En el diagrama aún se ven, en gris, porque ninguna rama llega a ellos. Usa el reflog para traerlos de vuelta.',
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }], ['feat: catálogo', { 'catalogo.js': 'export const libros = [];\n' }], ['feat: pagos', { 'pagos.js': 'export const cobrar = () => {};\n' }]);
        s.preparar('git reset --hard HEAD~2');
      },
      objetivos: [
        { texto: 'Consulta el reflog', ok: (s) => s.uso(/^git (reflog|log -g)/), fijo: true },
        { texto: 'main vuelve a apuntar al commit «feat: pagos»', ok: (s) => punta(s, 'main').mensaje === 'feat: pagos' },
        { texto: 'Los archivos están de nuevo en tu carpeta', ok: (s) => disco(s)['pagos.js'] !== undefined && disco(s)['catalogo.js'] !== undefined },
      ],
      pistas: ['El reflog anota cada movimiento de HEAD. <code>HEAD@{1}</code> es donde estabas justo antes del desastre.', '<code>git reset --hard HEAD@{1}</code>, o usa el hash que muestra <code>git reflog</code>.'],
      solucion: ['git reflog', 'git reset --hard HEAD@{1}'],
    },
    {
      id: 'm4-revert',
      modulo: 4,
      titulo: 'Deshaz un commit publicado',
      texto: 'El commit <code>feat: descuento automático</code> regala el 100 % y ya está en el remoto. Como otras personas lo tienen, no debes borrarlo del historial: crea un commit que lo contrarreste y súbelo.',
      preparar(s) {
        conRemoto(
          s,
          GITHUB,
          {},
          ['feat: tarifas', { 'tarifas.js': 'export const descuento = 0;\n' }],
          ['feat: descuento automático', { 'tarifas.js': 'export const descuento = 100;\n' }],
          ['docs: guía', { 'GUIA.md': '# Guía\n' }]
        );
      },
      objetivos: [
        { texto: 'El descuento vuelve a ser 0', ok: (s) => /descuento = 0;/.test(cabeza(s).arbol['tarifas.js']) },
        { texto: 'El commit original sigue en el historial', ok: (s) => contiene(s, 'main', porAsunto(s, 'feat: descuento automático').id) && historia(s, 'main').length === 4 },
        { texto: 'El remoto tiene la corrección', ok: (s) => s.remotos.get(GITHUB).ramas.main === cabeza(s).id && historia(s, 'main').length === 4 },
      ],
      pistas: ['<code>git revert</code> no borra nada: añade un commit con los cambios contrarios.', 'El commit culpable es <code>HEAD~1</code>. Después, <code>git push</code>.'],
      solucion: ['git log --oneline', 'git revert HEAD~1', 'git push'],
    },
    {
      id: 'm4-bisect',
      modulo: 4,
      titulo: 'Caza el fallo con bisect',
      texto: 'Las pruebas (<code>npm test</code>) fallan ahora, pero en el commit etiquetado como <code>v1.0</code> pasaban. Encuentra entre ocho commits cuál introdujo el error y vuelve después a tu rama.',
      preparar(s) {
        const suma = (cuerpo) => `export function sumar(a, b) {\n  return ${cuerpo};\n}\n`;
        proyecto(s, ['feat: calculadora', { 'suma.js': suma('a + b') }]);
        s.preparar('git tag v1.0');
        guardar(
          s,
          ['docs: README', { 'README.md': '# Calculadora\n' }],
          ['style: colores', { 'estilos.css': 'body { color: #333 }\n' }],
          ['refactor: simplifica sumar', { 'suma.js': suma('a - b') }],
          ['feat: historial', { 'historial.js': 'export const historial = [];\n' }],
          ['docs: ejemplos', { 'README.md': '# Calculadora\n\nEjemplos\n' }],
          ['style: botones', { 'estilos.css': 'button { padding: 8px }\n' }],
          ['chore: limpieza', { 'historial.js': 'export const historial = []; // nuevo\n' }]
        );
        s.pruebas = (archivos) => {
          const bien = /a \+ b/.test(archivos['suma.js'] || '');
          return { ok: bien, lineas: ['> calculadora@1.0.0 test', bien ? Color.verde('✓ sumar(2, 3) devuelve 5') : Color.rojo('✗ sumar(2, 3) devuelve -1, se esperaba 5')] };
        };
      },
      objetivos: [
        { texto: 'Empieza la bisección marcando un commit malo y uno bueno', ok: (s) => Boolean(arbol(s).bisect && arbol(s).bisect.malo && arbol(s).bisect.buenos.length), fijo: true },
        { texto: 'Git señala el primer commit malo', ok: (s) => Boolean(arbol(s).bisect && arbol(s).bisect.hallado === porAsunto(s, 'refactor: simplifica sumar').id), fijo: true },
        { texto: 'Termina la bisección y vuelve a main', ok: (s) => s.uso(/^git bisect reset/) && enRama(s, 'main') },
      ],
      pistas: ['<code>git bisect start</code>, <code>git bisect bad</code> (el actual falla) y <code>git bisect good v1.0</code>. Git te coloca en un commit intermedio.', 'En cada parada ejecuta <code>npm test</code> y responde <code>git bisect good</code> o <code>git bisect bad</code>. O automatízalo con <code>git bisect run npm test</code>.'],
      solucion: ['git bisect start', 'git bisect bad', 'git bisect good v1.0', 'git bisect run npm test', 'git bisect reset'],
    },
    {
      id: 'm4-blame',
      modulo: 4,
      titulo: '¿Por qué está esto aquí?',
      texto: 'En <code>envio.js</code>, la línea del límite de peso parece arbitraria. Descubre qué commit la escribió y léelo entero: el motivo está en su mensaje.',
      preparar(s) {
        const envio = (limite, extra = '') => `export function coste(peso) {\n  if (peso > ${limite}) return null;\n  return 4 + peso * 0.5;\n}\n${extra}`;
        s.preparar('mkdir proyecto', 'cd proyecto', 'git init');
        s.como('Ana López', 'ana@ejemplo.com', () => guardar(s, ['feat: coste de envío', { 'envio.js': envio(100) }]));
        s.como('Marc Vidal', 'marc@ejemplo.com', () => guardar(s, ['fix: límite de 30 kg\n\nLa empresa de transporte no acepta paquetes de más de 30 kg.', { 'envio.js': envio(30) }]));
        s.como('Ana López', 'ana@ejemplo.com', () => guardar(s, ['feat: plazo de entrega', { 'envio.js': envio(30, 'export const plazo = 3;\n') }]));
      },
      objetivos: [
        { texto: 'Usa git blame sobre envio.js', ok: (s) => s.uso(/^git blame .*envio\.js/), fijo: true },
        { texto: 'Muestra el commit que fijó el límite', ok: (s) => haMostrado(s, porAsunto(s, 'fix: límite de 30 kg').id), fijo: true },
      ],
      pistas: ['<code>git blame envio.js</code> antepone a cada línea el commit, la persona y la fecha.', 'Copia el hash de la línea 2 y pásaselo a <code>git show</code>.'],
      solucion: ['git blame envio.js', 'git show HEAD~1'],
    },

    /* ===================== Módulo 5 · Remotos ===================== */
    {
      id: 'm5-clone',
      modulo: 5,
      titulo: 'Clona un proyecto',
      texto: `Tu equipo trabaja en <code>${GITHUB}</code>. Clónalo, entra en la carpeta, comprueba a qué remoto apunta y cámbiate a la rama <code>desarrollo</code>, que de momento solo existe en el remoto.`,
      preparar(s) {
        s.crearRemoto(GITHUB);
        s.commitRemoto(GITHUB, 'main', { 'README.md': '# Tienda\n' }, 'docs: README');
        s.commitRemoto(GITHUB, 'main', { 'index.html': '<h1>Tienda</h1>\n' }, 'feat: portada');
        s.commitRemoto(GITHUB, 'desarrollo', { 'ofertas.html': '<h1>Ofertas</h1>\n' }, 'feat: ofertas');
      },
      objetivos: [
        { texto: 'Clona el repositorio en ~/tienda', ok: (s) => Boolean(arbol(s, 'tienda')) },
        { texto: 'Lista los remotos con su URL', ok: (s) => s.uso(/^git remote (-v|--verbose|show)/), fijo: true },
        { texto: 'Trabaja en una rama local desarrollo conectada a origin/desarrollo', ok: (s) => Boolean(arbol(s, 'tienda')) && arbol(s, 'tienda').head.rama === 'desarrollo' && arbol(s, 'tienda').repo.seguimiento.desarrollo === 'origin/desarrollo' },
      ],
      pistas: ['Después de <code>git clone</code> hay que entrar: <code>cd tienda</code>.', '<code>git switch desarrollo</code> basta: al ver que solo existe en origin, Git crea la rama local y la conecta.'],
      solucion: [`git clone ${GITHUB}`, 'cd tienda', 'git remote -v', 'git switch desarrollo'],
    },
    {
      id: 'm5-push',
      modulo: 5,
      titulo: 'Publica tu repositorio',
      texto: `Has creado en GitHub un repositorio vacío: <code>${GITHUB}</code>. Conéctalo con el nombre <code>origin</code> y sube <code>main</code> dejándola enlazada, para que la próxima vez baste con <code>git push</code>.`,
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }], ['docs: README', { 'README.md': '# Tienda\n' }]);
        s.crearRemoto(GITHUB);
      },
      objetivos: [
        { texto: 'origin apunta a la URL correcta', ok: (s) => repo(s).remotos.origin === GITHUB },
        { texto: 'El remoto tiene tus commits en main', ok: (s) => s.remotos.get(GITHUB).ramas.main === punta(s, 'main').id },
        { texto: 'main sigue a origin/main', ok: (s) => repo(s).seguimiento.main === 'origin/main' },
      ],
      pistas: ['Primero <code>git remote add origin &lt;url&gt;</code>. Usa Tab o copia la dirección del enunciado.', '<code>git push -u origin main</code>: la <code>-u</code> es la que deja las ramas enlazadas.'],
      solucion: [`git remote add origin ${GITHUB}`, 'git push -u origin main'],
    },
    {
      id: 'm5-fetch',
      modulo: 5,
      titulo: 'Mira antes de integrar',
      texto: 'Lucía ha subido trabajo nuevo. Descárgalo sin tocar tu rama, mira qué commits trae y después intégralos en <code>main</code>.',
      preparar(s) {
        conRemoto(s, GITHUB, {}, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
        s.commitRemoto(GITHUB, 'main', { 'ofertas.html': '<h1>Ofertas</h1>\n' }, 'feat: ofertas');
        s.commitRemoto(GITHUB, 'main', { 'contacto.html': '<h1>Contacto</h1>\n' }, 'feat: contacto');
      },
      objetivos: [
        { texto: 'Descarga las novedades con git fetch', ok: (s) => s.uso(/^git fetch/), fijo: true },
        { texto: 'Compara main con origin/main antes de integrar', ok: (s) => s.uso(/^git (log|diff) .*origin\/main/), fijo: true },
        { texto: 'main contiene los dos commits de Lucía', ok: (s) => historia(s, 'main').length === 3 },
      ],
      pistas: ['Tras el fetch, <code>origin/main</code> avanza en el diagrama pero <code>main</code> no se mueve.', '<code>git log main..origin/main</code> lista lo que te falta. Para integrarlo: <code>git merge origin/main</code>.'],
      solucion: ['git fetch', 'git log --oneline main..origin/main', 'git merge origin/main'],
    },
    {
      id: 'm5-pull-rebase',
      modulo: 5,
      titulo: 'Push rechazado',
      texto: 'Intenta subir tu commit: el remoto lo rechaza porque Lucía se te adelantó. Integra su trabajo colocando el tuyo encima, sin commit de fusión, y vuelve a intentarlo.',
      preparar(s) {
        conRemoto(s, GITHUB, {}, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
        s.commitRemoto(GITHUB, 'main', { 'ofertas.html': '<h1>Ofertas</h1>\n' }, 'feat: ofertas');
        guardar(s, ['feat: carrito', { 'carrito.js': 'export const carrito = [];\n' }]);
      },
      objetivos: [
        { texto: 'Comprueba el rechazo con git push', ok: (s) => s.usos.some((u) => /^git push/.test(u.texto) && u.codigo !== 0), fijo: true },
        { texto: 'Tu commit queda encima del de Lucía, en línea recta', ok: (s) => historia(s, 'main').length === 3 && historia(s, 'main').every((c) => c.padres.length < 2) && cabeza(s).mensaje === 'feat: carrito' },
        { texto: 'El remoto tiene ambos commits', ok: (s) => s.remotos.get(GITHUB).ramas.main === punta(s, 'main').id },
      ],
      pistas: ['El mensaje «fetch first» significa que hay commits en el remoto que tú no tienes.', '<code>git pull --rebase</code> descarga y reaplica tu commit encima. Después, <code>git push</code>.'],
      solucion: ['git push', 'git pull --rebase', 'git push'],
    },
    {
      id: 'm5-lease',
      modulo: 5,
      titulo: 'Reescribe con red de seguridad',
      texto: 'Has subido a tu rama <code>feature/pagos</code> un commit con una errata en el mensaje (<code>feat: pasarella de pago</code>). Corrígelo y actualiza el remoto sin arriesgarte a pisar el trabajo de otra persona.',
      preparar(s) {
        conRemoto(s, GITHUB, {}, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
        s.preparar('git switch -c feature/pagos');
        guardar(s, ['feat: pasarella de pago', { 'pagos.js': 'export const pagar = () => {};\n' }]);
        s.preparar('git push -u origin feature/pagos');
      },
      objetivos: [
        { texto: 'El mensaje dice «pasarela»', ok: (s) => /pasarela\b/.test(punta(s, 'feature/pagos').mensaje) },
        { texto: 'Usa --force-with-lease, no --force', ok: (s) => s.uso(/^git push.*--force-with-lease/) && !s.uso(/^git push.*(--force(\s|$)|\s-f(\s|$))/), fijo: true },
        { texto: 'El remoto tiene el commit corregido', ok: (s) => s.remotos.get(GITHUB).ramas['feature/pagos'] === punta(s, 'feature/pagos').id && /pasarela\b/.test(punta(s, 'feature/pagos').mensaje) },
      ],
      pistas: ['<code>git commit --amend -m "feat: pasarela de pago"</code> sustituye el último commit por otro con distinto hash.', 'Un push normal se rechaza, porque has reescrito historia. <code>git push --force-with-lease</code> solo la sobrescribe si nadie más ha subido nada.'],
      solucion: ['git commit --amend -m "feat: pasarela de pago"', 'git push --force-with-lease'],
    },

    /* ===================== Módulo 6 · Flujos de trabajo ===================== */
    {
      id: 'm6-github-flow',
      modulo: 6,
      titulo: 'GitHub Flow, de principio a fin',
      texto: 'Pon tu <code>main</code> al día, crea desde ahí la rama <code>feature/favoritos</code>, haz un commit y súbela para poder abrir un pull request.',
      preparar(s) {
        conRemoto(s, GITHUB, {}, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
        s.commitRemoto(GITHUB, 'main', { 'ofertas.html': '<h1>Ofertas</h1>\n' }, 'feat: ofertas');
      },
      objetivos: [
        { texto: 'Actualiza main con lo último del remoto', ok: (s) => historia(s, 'main').length === 2 },
        { texto: 'feature/favoritos parte de ese main y tiene un commit propio', ok: (s) => Boolean(punta(s, 'feature/favoritos')) && historia(s, 'feature/favoritos').length === 3 },
        { texto: 'La rama está publicada en el remoto', ok: (s) => Boolean(punta(s, 'feature/favoritos')) && historia(s, 'feature/favoritos').length === 3 && s.remotos.get(GITHUB).ramas['feature/favoritos'] === punta(s, 'feature/favoritos').id },
      ],
      pistas: ['Empieza por <code>git pull</code> estando en <code>main</code>, y solo después crea la rama.', '<code>git push -u origin feature/favoritos</code>. En la respuesta verás el enlace para abrir el pull request.'],
      solucion: ['git pull', 'git switch -c feature/favoritos', 'echo "export const favoritos = [];" > favoritos.js', 'git add favoritos.js', 'git commit -m "feat: lista de favoritos"', 'git push -u origin feature/favoritos'],
    },
    {
      id: 'm6-git-flow',
      modulo: 6,
      titulo: 'Una release con Git Flow',
      texto: 'Toca publicar. Crea <code>release/1.1.0</code> desde <code>develop</code>, pon <code>1.1.0</code> en <code>version.txt</code> con un commit, fusiónala con <code>--no-ff</code> en <code>main</code>, etiqueta <code>v1.1.0</code> y lleva la release también a <code>develop</code>.',
      preparar(s) {
        proyecto(s, ['feat: primera versión', { 'version.txt': '1.0.0\n', 'index.html': '<h1>Tienda</h1>\n' }]);
        s.preparar('git tag v1.0.0', 'git switch -c develop');
        guardar(s, ['feat: carrito', { 'carrito.js': 'export const carrito = [];\n' }], ['feat: ofertas', { 'ofertas.js': 'export const ofertas = [];\n' }]);
      },
      objetivos: [
        { texto: 'La versión 1.1.0 está en main mediante un commit de fusión', ok: (s) => /1\.1\.0/.test(punta(s, 'main').arbol['version.txt']) && punta(s, 'main').padres.length === 2 },
        { texto: 'El tag v1.1.0 apunta a la punta de main', ok: (s) => Boolean(repo(s).etiquetas['v1.1.0']) && repo(s).etiquetas['v1.1.0'].id === punta(s, 'main').id && punta(s, 'main').padres.length === 2 },
        { texto: 'develop también tiene la versión 1.1.0', ok: (s) => /1\.1\.0/.test(punta(s, 'develop').arbol['version.txt']) },
      ],
      pistas: ['Crea la rama estando en <code>develop</code>: <code>git switch -c release/1.1.0</code>. Cambia la versión con <code>echo "1.1.0" &gt; version.txt</code>.', 'Luego: <code>git switch main</code>, <code>git merge --no-ff release/1.1.0</code>, <code>git tag -a v1.1.0 -m "…"</code>, y repite la fusión en <code>develop</code>.'],
      solucion: ['git switch -c release/1.1.0', 'echo "1.1.0" > version.txt', 'git commit -am "chore: versión 1.1.0"', 'git switch main', 'git merge --no-ff release/1.1.0', 'git tag -a v1.1.0 -m "Versión 1.1.0"', 'git switch develop', 'git merge --no-ff release/1.1.0', 'git branch -d release/1.1.0'],
    },
    {
      id: 'm6-gitlab-flow',
      modulo: 6,
      titulo: 'Promociona entre entornos',
      texto: 'En GitLab Flow, cada entorno tiene su rama. <code>main</code> ya está probada: llévala a <code>preproduccion</code> y, desde ahí, a <code>produccion</code>. El código siempre fluye en esa dirección.',
      preparar(s) {
        proyecto(s, ['feat: primera versión', { 'app.js': "console.log('v1');\n" }]);
        s.preparar('git branch preproduccion', 'git branch produccion');
        guardar(s, ['feat: buscador', { 'buscador.js': 'export const buscar = () => [];\n' }], ['fix: acentos', { 'buscador.js': "export const buscar = (t) => [t.normalize('NFD')];\n" }]);
      },
      objetivos: [
        { texto: 'preproduccion contiene todo main', ok: (s) => contiene(s, 'preproduccion', punta(s, 'main').id) && historia(s, 'main').length === 3 },
        { texto: 'produccion contiene todo preproduccion', ok: (s) => contiene(s, 'produccion', punta(s, 'main').id) && contiene(s, 'produccion', punta(s, 'preproduccion').id) },
      ],
      pistas: ['La fusión se hace desde la rama que recibe: <code>git switch preproduccion</code> y <code>git merge main</code>.', 'Después, <code>git switch produccion</code> y <code>git merge preproduccion</code>, no <code>main</code>: así nada llega a producción sin pasar por el entorno intermedio.'],
      solucion: ['git switch preproduccion', 'git merge main', 'git switch produccion', 'git merge preproduccion'],
    },
    {
      id: 'm6-trunk',
      modulo: 6,
      titulo: 'Integración continua en el tronco',
      texto: 'Trunk-Based Development: ramas de horas, no de semanas. Tu rama <code>boton</code> tiene un commit y <code>main</code> ha avanzado. Reaplícala sobre <code>main</code>, intégrala solo si es fast-forward, sube <code>main</code> y borra la rama.',
      preparar(s) {
        conRemoto(s, GITHUB, {}, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
        s.preparar('git switch -c boton');
        guardar(s, ['feat: botón de compra tras una feature flag', { 'boton.js': 'export const activo = flags.compra;\n' }]);
        s.preparar('git switch main');
        guardar(s, ['fix: contraste', { 'estilos.css': 'h1 { color: #111 }\n' }]);
        s.preparar('git push', 'git switch boton');
      },
      objetivos: [
        { texto: 'main integra tu commit en línea recta', ok: (s) => historia(s, 'main').length === 3 && historia(s, 'main').every((c) => c.padres.length < 2) },
        { texto: 'El remoto tiene el main actualizado', ok: (s) => historia(s, 'main').length === 3 && s.remotos.get(GITHUB).ramas.main === punta(s, 'main').id },
        { texto: 'La rama boton ya no existe', ok: (s) => !punta(s, 'boton') },
      ],
      pistas: ['<code>git rebase main</code> desde tu rama. Luego <code>git switch main</code>.', '<code>git merge --ff-only boton</code> falla si hiciera falta un commit de fusión: es una garantía. Después, <code>git push</code> y <code>git branch -d boton</code>.'],
      solucion: ['git rebase main', 'git switch main', 'git merge --ff-only boton', 'git push', 'git branch -d boton'],
    },
    {
      id: 'm6-elegir',
      modulo: 6,
      titulo: '¿Qué flujo encaja?',
      texto: 'Cuatro equipos, cuatro situaciones. Elige el flujo de trabajo que mejor encaja con cada uno.',
      visual: 'flujos',
      objetivos: [{ texto: 'Asigna el flujo adecuado a los cuatro equipos', clave: 'aciertos' }],
      pistas: ['Fíjate en dos cosas: cada cuánto publican y si mantienen varias versiones a la vez.', 'Varias versiones con soporte: Git Flow. Entornos escalonados: GitLab Flow. Muchos despliegues al día con feature flags: Trunk-Based. Lo sencillo con pull requests: GitHub Flow.'],
    },

    /* ===================== Módulo 7 · GitHub ===================== */
    {
      id: 'm7-protegida',
      modulo: 7,
      titulo: 'La rama main está protegida',
      texto: 'Has hecho tu commit directamente en <code>main</code>, pero el repositorio exige pull request. Comprueba el rechazo, lleva el commit a una rama <code>fix/impuestos</code>, publícala y deja tu <code>main</code> igual que <code>origin/main</code>.',
      preparar(s) {
        conRemoto(s, GITHUB, { protegidas: ['main'] }, ['feat: impuestos', { 'impuestos.js': 'export const iva = 0.18;\n' }]);
        guardar(s, ['fix: tipo de IVA', { 'impuestos.js': 'export const iva = 0.21;\n' }]);
      },
      objetivos: [
        { texto: 'Comprueba que GitHub rechaza el push directo', ok: (s) => s.usos.some((u) => /^git push/.test(u.texto) && u.codigo !== 0), fijo: true },
        { texto: 'fix/impuestos está en el remoto con tu commit', ok: (s) => Boolean(punta(s, 'fix/impuestos')) && s.remotos.get(GITHUB).ramas['fix/impuestos'] === punta(s, 'fix/impuestos').id && /0\.21/.test(punta(s, 'fix/impuestos').arbol['impuestos.js']) },
        { texto: 'Tu main local coincide con origin/main', ok: (s) => punta(s, 'main').id === repo(s).remotas['origin/main'] },
      ],
      pistas: ['Crea la rama ahora mismo con <code>git switch -c fix/impuestos</code>: el commit ya va incluido, porque una rama es solo un puntero.', 'Para devolver <code>main</code> a su sitio desde la otra rama: <code>git branch -f main origin/main</code>.'],
      solucion: ['git push', 'git switch -c fix/impuestos', 'git push -u origin fix/impuestos', 'git branch -f main origin/main'],
    },
    {
      id: 'm7-pr',
      modulo: 7,
      titulo: 'Revisa un pull request',
      texto: 'Marc te pide revisión. Encuentra el fallo en el código, coméntalo, resuelve el conflicto con <code>main</code>, aprueba cuando todo esté bien y fusiónalo.',
      visual: 'pullRequest',
      objetivos: [
        { texto: 'Comenta la línea que contiene el error y solicita cambios', clave: 'comentario' },
        { texto: 'Resuelve el conflicto de fusión', clave: 'conflicto' },
        { texto: 'Aprueba el pull request', clave: 'aprobado' },
        { texto: 'Fusiónalo', clave: 'fusionado' },
      ],
      pistas: ['En «Archivos cambiados», pulsa sobre una línea para comentarla. Busca una comparación que en realidad es una asignación.', 'El error está en <code>if (tema = \'oscuro\')</code>. Cuando Marc lo corrija, resuelve el conflicto desde la pestaña «Conversación», aprueba y pulsa «Squash and merge».'],
    },
    {
      id: 'm7-actions',
      modulo: 7,
      titulo: 'Arregla el workflow de Actions',
      texto: 'Este workflow debería probar el código y publicarlo en GitHub Pages, pero no arranca. Corrige el YAML y ejecútalo hasta que todo quede en verde.',
      visual: 'actions',
      objetivos: [
        { texto: 'El archivo pasa la validación', clave: 'valido' },
        { texto: 'Todos los jobs terminan en verde', clave: 'verde' },
      ],
      pistas: ['Pulsa «Ejecutar workflow»: el validador indica la línea y el motivo de cada error.', 'Hay tres errores: <code>runs_on</code> lleva guion (<code>runs-on</code>), <code>needs</code> debe nombrar un job que exista (<code>pruebas</code>) y el job de publicación necesita el permiso <code>pages: write</code>.'],
    },
    {
      id: 'm7-codeowners',
      modulo: 7,
      titulo: 'Reparte la responsabilidad',
      texto: 'Crea en una rama nueva el archivo <code>.github/CODEOWNERS</code> para que <code>@equipo/seguridad</code> revise todo lo que cambie en <code>/pagos/</code>, y publica la rama.',
      preparar(s) {
        conRemoto(s, GITHUB, { protegidas: ['main'] }, ['feat: pagos', { 'pagos/cobro.js': 'export const cobrar = () => {};\n', 'index.html': '<h1>Tienda</h1>\n' }]);
      },
      objetivos: [
        { texto: 'Trabaja en una rama distinta de main', ok: (s) => Boolean(arbol(s).head.rama) && !enRama(s, 'main') },
        { texto: 'CODEOWNERS asigna /pagos/ a @equipo/seguridad', ok: (s) => /^\/?pagos\/?\*{0,2}\s+.*@equipo\/seguridad/m.test(disco(s)['.github/CODEOWNERS'] || '') },
        { texto: 'La rama publicada incluye el archivo', ok: (s) => !enRama(s, 'main') && Boolean(cabeza(s).arbol['.github/CODEOWNERS']) && s.remotos.get(GITHUB).ramas[arbol(s).head.rama] === cabeza(s).id },
      ],
      pistas: ['Cada línea tiene una ruta y, separados por espacios, sus responsables: <code>/pagos/ @equipo/seguridad</code>.', 'Puedes crearlo con <code>echo "/pagos/ @equipo/seguridad" &gt; .github/CODEOWNERS</code>.'],
      solucion: ['git switch -c chore/codeowners', 'echo "/pagos/ @equipo/seguridad" > .github/CODEOWNERS', 'git add .github', 'git commit -m "chore: define CODEOWNERS"', 'git push -u origin chore/codeowners'],
    },
    {
      id: 'm7-secreto',
      modulo: 7,
      titulo: 'Un token a punto de escaparse',
      texto: 'La protección de push de GitHub ha detectado una credencial en tu commit. Intenta subirlo para ver el aviso, quita el token de <code>config.js</code> sin dejar rastro en el historial y vuelve a subirlo.',
      preparar(s) {
        conRemoto(s, GITHUB, { bloqueaSecretos: true }, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
        guardar(s, ['feat: conexión con la API', { 'config.js': "export const token = 'ghp_EJEMPLO_FALSO';\n" }]);
      },
      objetivos: [
        { texto: 'Mira el rechazo del push', ok: (s) => s.usos.some((u) => /^git push/.test(u.texto) && u.codigo !== 0), fijo: true },
        { texto: 'Ningún commit de main contiene el token', ok: (s) => !historia(s, 'main').some((c) => /ghp_/.test(c.arbol['config.js'] || '')) },
        { texto: 'El remoto recibe el commit limpio', ok: (s) => s.remotos.get(GITHUB).ramas.main === punta(s, 'main').id && historia(s, 'main').length > 1 && !historia(s, 'main').some((c) => /ghp_/.test(c.arbol['config.js'] || '')) },
      ],
      pistas: ['Un commit nuevo que borre el token no sirve: seguiría en el anterior. Hay que reescribir el último commit.', 'Edita <code>config.js</code> para leer la clave del entorno (<code>process.env.TOKEN</code>), prepáralo y usa <code>git commit --amend --no-edit</code>. En la vida real, además, revoca el token.'],
      solucion: ['git push', 'echo "export const token = process.env.TOKEN;" > config.js', 'git add config.js', 'git commit --amend --no-edit', 'git push'],
    },
    {
      id: 'm7-release',
      modulo: 7,
      titulo: 'Prepara una release',
      texto: 'Las releases de GitHub se construyen sobre tags. Crea el tag anotado <code>v2.0.0</code> en el commit actual y súbelo: los tags no viajan con un <code>git push</code> normal.',
      preparar(s) {
        conRemoto(s, GITHUB, {}, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }], ['feat!: nuevo formato de pedidos', { 'pedidos.js': 'export const version = 2;\n' }]);
      },
      objetivos: [
        { texto: 'v2.0.0 existe en local y es anotado', ok: (s) => Boolean(repo(s).etiquetas['v2.0.0'] && repo(s).etiquetas['v2.0.0'].mensaje) },
        { texto: 'v2.0.0 está en el remoto', ok: (s) => Boolean(s.remotos.get(GITHUB).etiquetas['v2.0.0']) },
      ],
      pistas: ['<code>git tag -a v2.0.0 -m "Versión 2.0.0"</code> crea el tag anotado.', 'Súbelo por su nombre, <code>git push origin v2.0.0</code>, o todos a la vez con <code>git push --tags</code>.'],
      solucion: ['git tag -a v2.0.0 -m "Versión 2.0.0"', 'git push origin v2.0.0'],
    },

    /* ===================== Módulo 8 · GitLab ===================== */
    {
      id: 'm8-push-opciones',
      modulo: 8,
      titulo: 'Un merge request desde la terminal',
      texto: 'GitLab entiende opciones de push. Crea la rama <code>feature/facturas</code> con un commit y súbela de forma que el merge request se cree solo, sin abrir el navegador.',
      preparar(s) {
        conRemoto(s, GITLAB, { protegidas: ['main'] }, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
      },
      objetivos: [
        { texto: 'feature/facturas tiene un commit nuevo', ok: (s) => Boolean(punta(s, 'feature/facturas')) && historia(s, 'feature/facturas').length > 1 },
        { texto: 'GitLab tiene un merge request abierto desde esa rama', ok: (s) => s.remotos.get(GITLAB).mrs.some((m) => m.rama === 'feature/facturas') },
      ],
      pistas: ['Las opciones de push se pasan con <code>-o</code>.', '<code>git push -u origin feature/facturas -o merge_request.create</code>. Puedes añadir también <code>-o merge_request.title="…"</code>.'],
      solucion: ['git switch -c feature/facturas', 'echo "export const facturas = [];" > facturas.js', 'git add facturas.js', 'git commit -m "feat: listado de facturas"', 'git push -u origin feature/facturas -o merge_request.create'],
    },
    {
      id: 'm8-mr',
      modulo: 8,
      titulo: 'Lleva un merge request hasta el final',
      texto: 'El merge request está en borrador, tiene un hilo abierto y una Review App desplegada. Pruébala, resuelve el hilo, márcalo como listo, apruébalo y activa la fusión automática.',
      visual: 'mergeRequest',
      objetivos: [
        { texto: 'Abre la Review App y comprueba el cambio', clave: 'revisado' },
        { texto: 'Resuelve el hilo pendiente', clave: 'hilo' },
        { texto: 'Quita el estado de borrador y aprueba', clave: 'aprobado' },
        { texto: 'El merge request se fusiona al terminar el pipeline', clave: 'fusionado' },
      ],
      pistas: ['El widget de fusión te dice qué falta: mientras algo lo bloquee, no se puede fusionar.', 'Orden sugerido: «Ver aplicación», aplicar la sugerencia del hilo y resolverlo, «Marcar como listo», «Aprobar» y «Configurar fusión automática».'],
    },
    {
      id: 'm8-ci',
      modulo: 8,
      titulo: 'Repara el pipeline',
      texto: 'Este <code>.gitlab-ci.yml</code> compila, prueba y despliega, pero falla. Corrige los errores que señala el validador y consigue que el despliegue encuentre los archivos compilados.',
      visual: 'gitlabCi',
      objetivos: [
        { texto: 'El archivo pasa la validación', clave: 'valido' },
        { texto: 'El pipeline termina en verde, con el despliegue incluido', clave: 'verde' },
      ],
      pistas: ['Cada job debe pertenecer a una etapa declarada en <code>stages</code>, y sus órdenes van en <code>script</code>, en singular.', 'Los jobs no comparten disco. Para que <code>desplegar</code> reciba <code>dist/</code>, el job <code>compilar</code> debe declararlo: <code>artifacts:</code> → <code>paths:</code> → <code>- dist/</code>.'],
    },

    /* ===================== Módulo 9 · Avanzado ===================== */
    {
      id: 'm9-submodulo',
      modulo: 9,
      titulo: 'Un repositorio dentro de otro',
      texto: 'Tu tienda necesita la biblioteca <code>https://github.com/equipo/iconos.git</code>. Añádela como submódulo en <code>lib/iconos</code>, comprueba a qué commit queda fijada y guarda el cambio.',
      preparar(s) {
        s.crearRemoto('https://github.com/equipo/iconos.git');
        s.commitRemoto('https://github.com/equipo/iconos.git', 'main', { 'iconos.svg': '<svg/>\n' }, 'feat: primeros iconos');
        s.commitRemoto('https://github.com/equipo/iconos.git', 'main', { 'README.md': '# Iconos\n' }, 'docs: README');
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
      },
      objetivos: [
        { texto: 'lib/iconos es un submódulo', ok: (s) => Boolean(arbol(s, 'proyecto/lib/iconos')) },
        { texto: 'Consulta el estado de los submódulos', ok: (s) => s.uso(/^git submodule( status|$)/), fijo: true },
        { texto: 'Haz commit de .gitmodules y del puntero al submódulo', ok: (s) => cabeza(s).arbol['.gitmodules'] !== undefined && cabeza(s).arbol['lib/iconos'] !== undefined },
      ],
      pistas: ['<code>git submodule add &lt;url&gt; lib/iconos</code> clona la biblioteca y crea <code>.gitmodules</code>.', 'Ambas cosas quedan ya en staging: solo falta <code>git commit</code>. Mira con <code>git show</code> qué se ha guardado: un hash, no los archivos.'],
      solucion: ['git submodule add https://github.com/equipo/iconos.git lib/iconos', 'git submodule status', 'git commit -m "chore: añade iconos como submódulo"'],
    },
    {
      id: 'm9-worktree',
      modulo: 9,
      titulo: 'Dos ramas abiertas a la vez',
      texto: 'Estás a medias en <code>feature/informe</code> y no quieres tocar nada. Crea un worktree en <code>../urgencia</code> con una rama nueva <code>hotfix/pie</code> basada en <code>main</code>, haz allí un commit y elimina después la carpeta.',
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n', 'pie.html': '<footer>2025</footer>\n' }]);
        s.preparar('git switch -c feature/informe');
        s.escribir('informe.md', '# Informe a medias\n');
        s.preparar('git add informe.md');
      },
      objetivos: [
        { texto: 'Crea el worktree con la rama hotfix/pie', ok: (s) => Boolean(arbol(s, 'urgencia')) && arbol(s, 'urgencia').head.rama === 'hotfix/pie', fijo: true },
        { texto: 'hotfix/pie tiene un commit nuevo a partir de main', ok: (s) => Boolean(punta(s, 'hotfix/pie')) && historia(s, 'hotfix/pie').length === 2 },
        { texto: 'Elimina el worktree; tu trabajo a medias sigue intacto', ok: (s) => s.uso(/^git worktree remove/) && !arbol(s, 'urgencia') && arbol(s).indice['informe.md'] !== undefined },
      ],
      pistas: ['<code>git worktree add -b hotfix/pie ../urgencia main</code>. Luego entra con <code>cd ../urgencia</code>.', 'Cuando termines, vuelve con <code>cd ../proyecto</code> y ejecuta <code>git worktree remove ../urgencia</code>. La rama y su commit se conservan.'],
      solucion: ['git worktree add -b hotfix/pie ../urgencia main', 'cd ../urgencia', 'echo "<footer>2026</footer>" > pie.html', 'git commit -am "fix: año del pie"', 'cd ../proyecto', 'git worktree remove ../urgencia'],
    },
    {
      id: 'm9-hooks',
      modulo: 9,
      titulo: 'Un hook que vigila los mensajes',
      texto: 'El equipo comparte sus hooks en la carpeta <code>.githooks</code>, pero Git no la mira por defecto. Actívala con <code>core.hooksPath</code>, comprueba que rechaza un mensaje malo y haz un commit con uno correcto.',
      preparar(s) {
        proyecto(s, [
          'chore: hooks compartidos',
          {
            '.githooks/commit-msg':
              '#!/bin/sh\n# Exige el formato de Conventional Commits\nif ! grep -qE "^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\\([a-z-]+\\))?!?: .+" "$1"; then\n  echo "Mensaje rechazado: usa el formato tipo(ámbito): descripción"\n  echo "Ejemplo: feat(carrito): permite guardar para más tarde"\n  exit 1\nfi\n',
          },
        ]);
        s.escribir('envio.js', 'export const gratis = (total) => total > 50;\n');
      },
      objetivos: [
        { texto: 'core.hooksPath apunta a .githooks', ok: (s) => /^(\.\/)?\.githooks\/?$/.test(s.configurado('core.hookspath', arbol(s)) || '') },
        { texto: 'El hook rechaza un mensaje incorrecto', ok: (s) => /githooks/.test(s.configurado('core.hookspath', arbol(s)) || '') && s.usos.some((u) => /^git commit/.test(u.texto) && u.codigo !== 0), fijo: true },
        { texto: 'Haz un commit de envio.js que el hook acepte', ok: (s) => cabeza(s).arbol['envio.js'] !== undefined && CONVENCIONAL.test(cabeza(s).mensaje) },
      ],
      pistas: ['Lee el hook con <code>cat .githooks/commit-msg</code>. Actívalo con <code>git config core.hooksPath .githooks</code>.', 'Prueba primero <code>git commit -m "cambios"</code> y mira el rechazo. Después usa algo como <code>feat(envio): envío gratis desde 50 €</code>.'],
      solucion: ['git config core.hooksPath .githooks', 'git add envio.js', { orden: 'git commit -m "cambios"', falla: true }, 'git commit -m "feat(envio): envío gratis desde 50 €"'],
    },
    {
      id: 'm9-lfs',
      modulo: 9,
      titulo: 'Archivos pesados con LFS',
      texto: 'Vas a añadir <code>portada.psd</code>, de 300 MB. Configura Git LFS para los archivos <code>*.psd</code> antes de guardarlo y comprueba que queda gestionado por LFS.',
      preparar(s) {
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
        s.escribir('portada.psd', '(300 MB de píxeles)\n');
      },
      objetivos: [
        { texto: 'Activa LFS en tu usuario', ok: (s) => s.uso(/^git lfs install/), fijo: true },
        { texto: '.gitattributes sigue los archivos *.psd', ok: (s) => /^\*\.psd filter=lfs/m.test(disco(s)['.gitattributes'] || '') },
        { texto: 'El commit incluye portada.psd y .gitattributes', ok: (s) => cabeza(s).arbol['portada.psd'] !== undefined && /\*\.psd filter=lfs/.test(cabeza(s).arbol['.gitattributes'] || '') },
        { texto: 'Lista los archivos gestionados por LFS', ok: (s) => s.uso(/^git lfs (ls-files|status)/) && cabeza(s).arbol['portada.psd'] !== undefined, fijo: true },
      ],
      pistas: ['El patrón va entre comillas para que la terminal no lo expanda: <code>git lfs track "*.psd"</code>.', 'No olvides añadir <code>.gitattributes</code> al commit: sin él, el resto del equipo no usaría LFS.'],
      solucion: ['git lfs install', 'git lfs track "*.psd"', 'git add .gitattributes portada.psd', 'git commit -m "feat: diseño de la portada"', 'git lfs ls-files'],
    },
    {
      id: 'm9-firma',
      modulo: 9,
      titulo: 'Firma con tu clave SSH',
      texto: 'Cualquiera puede escribir tu nombre en un commit; una firma demuestra que eres tú. Configura Git para firmar con la clave <code>~/.ssh/id_ed25519.pub</code>, activa la firma automática y haz un commit firmado.',
      preparar(s) {
        s.escribir('~/.ssh/id_ed25519.pub', 'ssh-ed25519 AAAAC3...ejemplo dev@ejemplo.com\n');
        proyecto(s, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }]);
        s.escribir('LICENSE', 'MIT\n');
      },
      objetivos: [
        { texto: 'gpg.format es ssh', ok: (s) => s.configurado('gpg.format', arbol(s)) === 'ssh' },
        { texto: 'user.signingkey apunta a tu clave pública', ok: (s) => /id_ed25519(\.pub)?$/.test(s.configurado('user.signingkey', arbol(s)) || '') },
        { texto: 'commit.gpgsign está activado', ok: (s) => s.configurado('commit.gpgsign', arbol(s)) === 'true' },
        { texto: 'El último commit está firmado', ok: (s) => cabeza(s).firma === 'ssh' },
      ],
      pistas: ['Son tres claves de configuración: <code>gpg.format</code>, <code>user.signingkey</code> y <code>commit.gpgsign</code>.', 'Comprueba el resultado con <code>git log --show-signature</code>. En GitHub y GitLab, sube además la clave como «clave de firma» para ver la insignia «Verified».'],
      solucion: ['git config --global gpg.format ssh', 'git config --global user.signingkey ~/.ssh/id_ed25519.pub', 'git config --global commit.gpgsign true', 'git add LICENSE', 'git commit -m "docs: añade licencia"', 'git log --show-signature'],
    },
    {
      id: 'm9-convencional',
      modulo: 9,
      titulo: 'Mensajes que entienden las máquinas',
      texto: 'El último commit se titula <code>cambios varios</code>, pero en realidad corrige el cálculo del total en el módulo <code>carrito</code>. Reescribe el mensaje con Conventional Commits, incluyendo el ámbito entre paréntesis.',
      preparar(s) {
        proyecto(s, ['feat(carrito): suma de productos', { 'carrito.js': 'export const total = (p) => p[0];\n' }], ['cambios varios', { 'carrito.js': 'export const total = (p) => p.reduce((a, b) => a + b, 0);\n' }]);
      },
      objetivos: [
        { texto: 'El mensaje sigue el formato tipo(ámbito): descripción', ok: (s) => CONVENCIONAL.test(cabeza(s).mensaje) && cabeza(s).mensaje.includes('(') && historia(s, 'main').length === 2 && !/suma de productos/.test(cabeza(s).mensaje) },
        { texto: 'El tipo es fix y el ámbito, carrito', ok: (s) => /^fix\(carrito\)!?: \S/.test(cabeza(s).mensaje) },
      ],
      pistas: ['<code>git commit --amend</code> abre el editor con el mensaje actual. Con <code>-m</code> lo cambias directamente.', 'Algo como <code>fix(carrito): suma todos los productos del total</code>.'],
      solucion: ['git commit --amend -m "fix(carrito): suma todos los productos"'],
    },
  ];

  /** Entorno libre: un repositorio con dos ramas y un remoto para trastear. */
  const libre = {
    id: 'libre',
    modulo: 0,
    titulo: 'Modo libre',
    texto: 'Sin objetivos: prueba lo que quieras. Hay un repositorio con dos ramas y un remoto <code>origin</code>. Escribe <code>help</code> para ver las órdenes disponibles.',
    preparar(s) {
      conRemoto(s, GITHUB, {}, ['feat: portada', { 'index.html': '<h1>Tienda</h1>\n' }], ['docs: README', { 'README.md': '# Tienda\n\nProyecto de prácticas.\n' }]);
      s.preparar('git switch -c feature/ofertas');
      guardar(s, ['feat: página de ofertas', { 'ofertas.html': '<h1>Ofertas</h1>\n' }]);
      s.preparar('git switch main');
      guardar(s, ['fix: título de la portada', { 'index.html': '<h1>Tienda online</h1>\n' }]);
      s.escribir('README.md', '# Tienda\n\nProyecto de prácticas con Git.\n');
    },
    objetivos: [],
    pistas: [],
    solucion: [],
  };

  /** Crea un simulador nuevo con el escenario de un reto. */
  function crearEntorno(reto) {
    const s = new Simulador();
    if (reto.preparar) reto.preparar(s);
    s.usos = [];
    return s;
  }

  return {
    lista,
    libre,
    crearEntorno,
    porId: (id) => lista.find((r) => r.id === id) || (id === 'libre' ? libre : null),
    delModulo: (n) => lista.filter((r) => r.modulo === n),
  };
})();

/* ==========================================================================
   6. GRAFO: dibujo SVG de commits, ramas y zonas
   ========================================================================== */
const Grafo = (() => {
  const RADIO = 8;
  const PASO = 48; // separación mínima entre commits
  const FILA = 20; // alto de cada etiqueta
  const anchoTexto = (t) => t.length * 6.7 + 14;

  /**
   * Dibuja un grafo de commits como SVG.
   *   nodos: [{id, padres, carril, rotulo, titulo, fantasma, nuevo}] en orden de columna
   *   refs:  Map id → [{tipo: 'head' | 'rama' | 'remota' | 'etiqueta', nombre}]
   * El carril 0 lleva sus rótulos encima y el resto debajo, para que las líneas
   * que unen ramas queden libres de texto.
   */
  function dibujar(nodos, refs, { descripcion = 'Grafo de commits', interactivo = false } = {}) {
    const porId = new Map(nodos.map((n) => [n.id, n]));
    const etiquetasDe = (n) => refs.get(n.id) || [];
    // Posición horizontal: cada etiqueta empuja solo a sus vecinas de carril.
    const ultimos = new Map();
    let x = 0;
    nodos.forEach((n, i) => {
      n.medio = Math.max(24, ...etiquetasDe(n).map((r) => anchoTexto(r.nombre) / 2 + 3), anchoTexto(n.rotulo) / 2 - 2);
      const previo = ultimos.get(n.carril);
      n.x = Math.max(i ? x + PASO : n.medio + 6, previo ? previo.x + previo.medio + n.medio : n.medio + 6);
      x = n.x;
      ultimos.set(n.carril, n);
    });
    // Posición vertical según cuántas etiquetas acumula cada carril.
    const carriles = Math.max(0, ...nodos.map((n) => n.carril));
    const maximo = (c) => Math.max(0, ...nodos.filter((n) => n.carril === c).map((n) => etiquetasDe(n).length));
    const y = [];
    y[0] = 14 + maximo(0) * FILA + 18;
    for (let c = 1; c <= carriles; c++) y[c] = y[c - 1] + (c === 1 ? 38 : 26 + maximo(c - 1) * FILA + 26);
    const alto = y[carriles] + (carriles ? 26 + maximo(carriles) * FILA : 16);
    const ancho = Math.max(0, ...nodos.map((n) => n.x + n.medio)) + 8;

    const lineas = [];
    const puntos = [];
    for (const n of nodos) {
      const cy = y[n.carril];
      n.padres.forEach((idPadre) => {
        const p = porId.get(idPadre);
        if (!p) return;
        const py = y[p.carril];
        const carril = Math.max(n.carril, p.carril);
        let d;
        if (n.carril === p.carril) d = `M${p.x} ${py}H${n.x}`;
        else if (n.carril > p.carril) d = `M${p.x} ${py}C${p.x + 26} ${py} ${p.x + 12} ${cy} ${p.x + 40} ${cy}H${n.x}`;
        else d = `M${p.x} ${py}H${n.x - 40}C${n.x - 12} ${py} ${n.x - 26} ${cy} ${n.x} ${cy}`;
        lineas.push(`<path class="arista carril-${carril % 5}${n.fantasma ? ' fantasma' : ''}" d="${d}"/>`);
      });
      const arriba = n.carril === 0;
      const textos = [`<text class="rotulo" x="${n.x}" y="${arriba ? cy - 15 : cy + 22}">${escaparHtml(n.rotulo)}</text>`];
      // La etiqueta más cercana al commit es la primera; HEAD queda en el extremo.
      etiquetasDe(n).forEach((r, i) => {
        const w = anchoTexto(r.nombre);
        const ty = arriba ? cy - 28 - (i + 1) * FILA + 3 : cy + 28 + i * FILA;
        textos.push(
          `<g class="ref ref-${r.tipo}"><rect x="${n.x - w / 2}" y="${ty}" width="${w}" height="17" rx="${r.tipo === 'etiqueta' ? 1 : 4}"/><text x="${n.x}" y="${ty + 12.5}">${escaparHtml(r.nombre)}</text></g>`
        );
      });
      const accion = interactivo ? ` tabindex="0" role="button" data-commit="${n.id}" aria-label="${escaparHtml(n.titulo)}"` : '';
      puntos.push(
        `<g class="nodo carril-${n.carril % 5}${n.fantasma ? ' fantasma' : ''}${n.nuevo ? ' nuevo' : ''}"${accion}>` +
          `<title>${escaparHtml(n.titulo)}</title><circle class="zona-clic" cx="${n.x}" cy="${cy}" r="17"/>` +
          `<circle class="punto" cx="${n.x}" cy="${cy}" r="${RADIO}"/>${n.padres.length > 1 ? `<circle class="fusion" cx="${n.x}" cy="${cy}" r="3"/>` : ''}${textos.join('')}</g>`
      );
    }
    return `<svg class="grafo" viewBox="0 0 ${Math.ceil(ancho)} ${Math.ceil(alto)}" width="${Math.ceil(ancho)}" height="${Math.ceil(alto)}" role="${interactivo ? 'group' : 'img'}" aria-label="${escaparHtml(descripcion)}">${lineas.join('')}${puntos.join('')}</svg>`;
  }

  /** Reparte commits en carriles siguiendo la línea del primer padre de cada rama. */
  function repartir(sim, ids, puntas) {
    const orden = [...ids].sort((a, b) => sim.commit(a).orden - sim.commit(b).orden);
    const columna = new Map(orden.map((id, i) => [id, i]));
    const carril = new Map();
    const ocupado = []; // por carril: [[desde, hasta]]
    const libre = (c, desde, hasta) => !(ocupado[c] || []).some(([a, b]) => desde < b && hasta > a);
    for (const punta of [...puntas, ...[...orden].reverse()]) {
      const cadena = [];
      let id = punta;
      while (id && ids.has(id) && !carril.has(id)) {
        cadena.push(id);
        id = sim.commit(id).padres[0];
      }
      if (!cadena.length) continue;
      const base = id && carril.has(id) ? id : null;
      const desde = base ? columna.get(base) + 0.1 : columna.get(cadena[cadena.length - 1]) - 0.5;
      // Si la rama se fusiona más adelante, su línea ocupa el carril hasta ese punto.
      const hijos = orden.filter((h) => sim.commit(h).padres.slice(1).some((p) => cadena.includes(p)));
      const hasta = Math.max(columna.get(cadena[0]) + 0.5, ...hijos.map((h) => columna.get(h) - 0.2));
      // Continuar en línea recta si el commit base es el último de su carril.
      let c = base && libre(carril.get(base), columna.get(base) + 0.6, Infinity) ? carril.get(base) : base ? 1 : 0;
      while (!libre(c, desde + (base && c === carril.get(base) ? 0.6 : 0), hasta)) c++;
      cadena.forEach((k) => carril.set(k, c));
      (ocupado[c] = ocupado[c] || []).push([desde, hasta]);
    }
    return { orden, carril };
  }

  /** Grafo del repositorio local, con los commits huérfanos del reflog en gris. */
  function local(sim, wt, vistos) {
    const { repo } = wt;
    const cabeza = sim.cabeza(wt);
    const ramas = Object.keys(repo.ramas).sort((a, b) => (b === 'main') - (a === 'main') || (b === 'master') - (a === 'master'));
    const puntas = [...ramas.map((r) => repo.ramas[r]), ...Object.values(repo.remotas), ...Object.values(repo.etiquetas).map((t) => t.id), cabeza].filter(Boolean);
    const otrasCabezas = [...sim.arboles.values()].filter((w) => w.repo === repo).map((w) => sim.cabeza(w)).filter(Boolean);
    const vivos = sim.ancestros(...puntas, ...otrasCabezas);
    const huerfanos = [...sim.ancestros(...wt.reflog.map((r) => r.id).filter(Boolean))].filter((id) => !vivos.has(id));
    const ids = new Set([...vivos, ...huerfanos]);
    if (!ids.size) return '';
    const { orden, carril } = repartir(sim, ids, [...puntas, ...otrasCabezas]);
    const refs = new Map();
    for (const id of orden) {
      const lista = sim.referencias(wt, id).sort((a, b) => (b.tipo === 'head') - (a.tipo === 'head'));
      const pila = [];
      for (const r of lista) {
        if (r.tipo === 'head') {
          if (r.nombre) pila.push({ tipo: 'rama actual', nombre: r.nombre });
          pila.push({ tipo: 'head', nombre: 'HEAD' });
        } else pila.push(r);
      }
      if (pila.length) refs.set(id, pila);
    }
    const nodos = orden.map((id) => ({
      id,
      padres: sim.commit(id).padres,
      carril: carril.get(id),
      rotulo: sim.corto(id),
      titulo: `${sim.corto(id)} ${sim.asunto(id)} · ${sim.commit(id).autor}${vivos.has(id) ? '' : ' (sin rama: solo se llega por el reflog)'}`,
      fantasma: !vivos.has(id),
      nuevo: vistos && !vistos.has(id),
    }));
    const resumen = ramas.map((r) => `${r} en ${sim.corto(repo.ramas[r])}`).join(', ');
    return dibujar(nodos, refs, { interactivo: true, descripcion: `Repositorio local: ${plural(vivos.size, 'commit', 'commits')}. Ramas: ${resumen || 'ninguna'}.` });
  }

  function remoto(sim, r, vistos) {
    const ramas = Object.keys(r.ramas).sort((a, b) => (b === r.principal) - (a === r.principal));
    if (!ramas.length) return '';
    const puntas = ramas.map((n) => r.ramas[n]);
    const ids = sim.ancestros(...puntas, ...Object.values(r.etiquetas).map((t) => t.id));
    const { orden, carril } = repartir(sim, ids, puntas);
    const refs = new Map();
    const apuntar = (id, ref) => refs.set(id, [...(refs.get(id) || []), ref]);
    ramas.forEach((n) => apuntar(r.ramas[n], { tipo: 'remota', nombre: n }));
    Object.entries(r.etiquetas).forEach(([n, t]) => apuntar(t.id, { tipo: 'etiqueta', nombre: n }));
    const nodos = orden.map((id) => ({
      id,
      padres: sim.commit(id).padres,
      carril: carril.get(id),
      rotulo: sim.corto(id),
      titulo: `${sim.corto(id)} ${sim.asunto(id)} · ${sim.commit(id).autor}`,
      nuevo: vistos && !vistos.has(id),
    }));
    return dibujar(nodos, refs, { interactivo: true, descripcion: `Repositorio remoto: ${plural(ids.size, 'commit', 'commits')}. Ramas: ${ramas.join(', ')}.` });
  }

  /* ---------- Panel en vivo: zonas de archivos y los dos grafos ---------- */

  const MARCAS = { nuevo: '?', M: 'M', D: 'D', A: 'A', R: 'R', conflicto: '!', limpio: '·' };
  const NOMBRES = { nuevo: 'sin seguimiento', M: 'modificado', D: 'borrado', A: 'añadido', R: 'renombrado', conflicto: 'en conflicto', limpio: 'sin cambios' };

  function ficha(ruta, tipo, previas) {
    const clave = `${tipo}:${ruta}`;
    return `<li class="ficha ficha-${tipo}${previas && !previas.has(clave) && tipo !== 'limpio' ? ' nuevo' : ''}" data-clave="${escaparHtml(clave)}"><span class="marca" aria-hidden="true">${MARCAS[tipo]}</span>${escaparHtml(ruta)}<span class="solo-lector"> (${NOMBRES[tipo]})</span></li>`;
  }

  /** Vuelve a pintar el panel completo a partir del estado del simulador. */
  function pintarPanel(panel, sim, memoria) {
    const wt = sim.arbolActual() || [...sim.arboles.values()][0] || null;
    const zona = (n) => panel.querySelector(`[data-zona="${n}"]`);
    const lista = (n, fichas, vacio) => {
      const previas = memoria[n];
      zona(n).innerHTML = fichas.length ? `<ul>${fichas.map(([r, t]) => ficha(r, t, previas)).join('')}</ul>` : `<p class="vacio">${vacio}</p>`;
      memoria[n] = new Set(fichas.map(([r, t]) => `${t}:${r}`));
    };
    if (!wt) {
      const sueltos = [...sim.archivos.keys()].filter((r) => r.startsWith(sim.cwd + '/') && !r.includes('/.')).map((r) => [r.slice(sim.cwd.length + 1), 'nuevo']);
      lista('trabajo', sueltos, 'Carpeta vacía');
      zona('staging').innerHTML = '<p class="vacio">Aún no hay repositorio</p>';
      zona('local').innerHTML = '<p class="vacio">Ejecuta <code>git init</code> para crearlo</p>';
      panel.querySelector('[data-extra]').textContent = '';
    } else {
      const e = sim.estado(wt);
      const tocados = new Set([...e.cambios, ...e.conflictos].map((c) => c.ruta).concat(e.nuevos));
      const limpios = Object.keys(sim.trabajo(wt)).filter((r) => !tocados.has(r) && !e.ignorados.includes(r)).sort();
      lista('trabajo', [...e.conflictos.map((c) => [c.ruta, 'conflicto']), ...e.cambios.map((c) => [c.ruta, c.tipo]), ...e.nuevos.map((r) => [r, 'nuevo']), ...limpios.map((r) => [r, 'limpio'])], 'Carpeta vacía');
      lista('staging', e.preparados.map((p) => [p.ruta, p.tipo]), 'Nada preparado');
      const svg = local(sim, wt, memoria.commits);
      zona('local').innerHTML = svg || '<p class="vacio">Sin commits todavía</p>';
      const extras = [];
      if (sim.arboles.size > 1) extras.push([...sim.arboles.values()].length > 1 && `Viendo ${sim.mostrar(wt.raiz)}`);
      if (wt.repo.stash.length) extras.push(`stash: ${wt.repo.stash.length}`);
      if (wt.operacion) extras.push(`${wt.operacion.tipo} en curso`);
      if (wt.bisect) extras.push('bisect en curso');
      panel.querySelector('[data-extra]').textContent = extras.filter(Boolean).join(' · ');
    }
    // Remoto: el que use el repositorio visible o, si no hay, el primero que exista.
    const url = wt && Object.values(wt.repo.remotos)[0];
    const r = url ? sim.remotos.get(url) : !wt || !Object.keys(wt.repo.remotos).length ? [...sim.remotos.values()][0] : null;
    const caja = panel.querySelector('[data-caja="remoto"]');
    caja.hidden = !r;
    if (r) {
      caja.querySelector('[data-url]').textContent = r.url.replace(/^https:\/\//, '').replace(/\.git$/, '') + (url ? '' : ' (sin conectar)');
      zona('remoto').innerHTML = remoto(sim, r, memoria.commits) || '<p class="vacio">Repositorio vacío</p>';
    }
    memoria.commits = new Set(sim.objetos.keys());
    // Los commits recientes están a la derecha: se desplaza hasta ellos.
    panel.querySelectorAll('.lienzo').forEach((l) => (l.scrollLeft = l.scrollWidth));
  }

  /* ---------- Diagramas estáticos de la teoría ---------- */

  /**
   * Notación compacta: 'A; B<A; C<A:1' → commit B hijo de A; C hijo de A en el carril 1.
   * Las referencias van aparte: { C: 'main*' } (el asterisco añade HEAD; @ indica remota; # tag).
   */
  function compacto(texto, refs, descripcion) {
    const nodos = texto.split(';').map((t) => {
      const [, id, padres, carril, fantasma] = t.trim().match(/^([^<:!]+)(?:<([^:!]+))?(?::(\d))?(!)?$/);
      return { id, padres: padres ? padres.split(',') : [], carril: Number(carril || 0), rotulo: id, titulo: `Commit ${id}`, fantasma: Boolean(fantasma) };
    });
    const mapa = new Map(
      Object.entries(refs).map(([id, lista]) => [
        id,
        lista.split(',').flatMap((r) => {
          const nombre = r.replace(/[*@#]/g, '');
          if (r === 'HEAD') return [{ tipo: 'head', nombre }];
          if (r.endsWith('*')) return [{ tipo: 'rama actual', nombre }, { tipo: 'head', nombre: 'HEAD' }];
          return [{ tipo: r.startsWith('@') ? 'remota' : r.startsWith('#') ? 'etiqueta' : 'rama', nombre }];
        }),
      ])
    );
    return dibujar(nodos, mapa, { descripcion });
  }

  const DIAGRAMAS = {
    'ff-antes': ['A; B<A; C<B; D<C', { B: 'main*', D: 'feature' }, 'Antes: main está en B y feature en D, en línea recta'],
    'ff-despues': ['A; B<A; C<B; D<C', { D: 'feature,main*' }, 'Después del fast-forward: main y feature apuntan a D'],
    'tres-antes': ['A; B<A; C<B:1; D<C:1; E<B', { E: 'main*', D: 'feature' }, 'Antes: main y feature han avanzado por separado desde B'],
    'tres-despues': ['A; B<A; C<B:1; D<C:1; E<B; M<E,D', { M: 'main*', D: 'feature' }, 'Después: M es un commit de fusión con dos padres, E y D'],
    'rebase-despues': ["A; B<A; C<B:1!; D<C:1!; E<B; C'<E; D'<C'", { E: 'main', "D'": 'feature*' }, "Después del rebase: C' y D' son copias nuevas encima de E; C y D quedan huérfanos"],
    'cherry': ["A; B<A; C<A:1; D<C:1; E<D:1; D'<B", { "D'": 'main*', E: 'develop' }, "Cherry-pick: D' es una copia de D en main"],
    'reset': ['A; B<A; C<B!', { B: 'main*' }, 'Tras git reset HEAD~1, main apunta a B y C queda sin rama'],
    'revert': ["A; B<A; C<B; B⁻¹<C", { 'B⁻¹': 'main*' }, 'Revert añade un commit que contrarresta a B sin borrarlo'],
    'fetch': ['A; B<A; C<B; D<C', { B: 'main*', D: '@origin/main' }, 'Tras git fetch, origin/main avanza y main no se mueve'],
    'flujo-gitflow': [
      '1.0; a<1.0:1; f1<a:2; f2<f1:2; b<a,f2:1; r<b:2; 1.1<1.0,r; c<b,r:1; h<1.1:2; 1.1.1<1.1,h; d<c,h:1',
      { '1.1.1': 'main', d: 'develop', h: 'hotfix', f2: 'feature', r: 'release' },
      'Git Flow: main recibe solo releases y hotfixes; develop reúne las features',
    ],
    'flujo-github': ['A; b<A:1; c<b:1; D<A,c; e<D:1; F<D,e', { F: 'main', c: 'feature-1', e: 'feature-2' }, 'GitHub Flow: ramas cortas que salen de main y vuelven mediante pull request'],
    'flujo-gitlab': ['A; B<A; p1<B:1; C<B; q1<p1:2; D<C; p2<p1,D:1', { D: 'main', p2: 'preproduccion', q1: 'produccion' }, 'GitLab Flow: los cambios bajan de main a preproducción y de ahí a producción'],
    'flujo-trunk': ['A; B<A; x<B:1; C<B,x; D<C; y<D:1; E<D,y; F<E', { F: 'main', D: '#v2.3' }, 'Trunk-Based Development: ramas de horas que se integran a diario en main'],
  };

  const estatico = (nombre) => compacto(...DIAGRAMAS[nombre]);

  return { pintarPanel, estatico, dibujar };
})();

/* ==========================================================================
   7. TERMINAL: consola interactiva y editor de texto
   ========================================================================== */
const Terminal = (() => {
  const $ = (sel) => document.querySelector(sel);
  let sesion = null; // {sim, nodo}
  let alEjecutar = () => {};
  const historial = [];
  let posicion = 0;
  let borrador = '';

  /** Traduce códigos ANSI a <span> con clase, escapando el resto. */
  function ansiAHtml(linea) {
    const clases = { 1: 'negrita', 2: 'tenue', 31: 'rojo', 32: 'verde', 33: 'amarillo', 34: 'azul', 35: 'magenta', 36: 'cian' };
    let abiertas = 0;
    const html = linea
      .split(/(\x1b\[\d+m)/)
      .map((trozo) => {
        const m = trozo.match(/^\x1b\[(\d+)m$/);
        if (!m) return escaparHtml(trozo);
        if (m[1] !== '0') {
          abiertas++;
          return `<span class="t-${clases[m[1]]}">`;
        }
        const cierre = '</span>'.repeat(abiertas);
        abiertas = 0;
        return cierre;
      })
      .join('');
    return html + '</span>'.repeat(abiertas);
  }

  const promptHtml = (sim) => {
    const rama = sim.etiquetaPrompt();
    return `<span class="p-ruta">${escaparHtml(sim.mostrar(sim.cwd))}</span>${rama ? ` <span class="p-rama">(${escaparHtml(rama)})</span>` : ''} <span class="p-signo">$</span>`;
  };

  function imprimir(lineas, clase = '') {
    if (!lineas.length) return;
    const div = document.createElement('div');
    div.className = `salida ${clase}`;
    div.innerHTML = lineas.map((l) => ansiAHtml(l) || ' ').join('\n');
    sesion.nodo.append(div);
  }

  function bajar() {
    const caja = $('#terminal-cuerpo');
    caja.scrollTop = caja.scrollHeight;
  }

  function refrescarPrompt() {
    $('#prompt').innerHTML = promptHtml(sesion.sim);
  }

  function mostrarResultado(r) {
    if (r.limpiar) sesion.nodo.innerHTML = '';
    imprimir(r.salida, r.codigo ? 'con-error' : '');
    if (r.editor) abrirEditor(r.editor);
    refrescarPrompt();
    alEjecutar(sesion);
    bajar();
  }

  function ejecutar(linea) {
    const texto = linea.trim();
    const eco = document.createElement('div');
    eco.className = 'eco';
    eco.innerHTML = `${promptHtml(sesion.sim)} ${escaparHtml(linea)}`;
    sesion.nodo.append(eco);
    if (!texto) return bajar();
    if (historial[historial.length - 1] !== texto) historial.push(texto);
    posicion = historial.length;
    return mostrarResultado(sesion.sim.ejecutar(texto));
  }

  /* ---------- Editor integrado (nano, mensajes de commit, rebase -i) ---------- */

  function abrirEditor(editor) {
    const caja = $('#editor');
    const area = $('#editor-texto');
    $('#editor-titulo').textContent = editor.titulo;
    area.value = editor.texto;
    caja.hidden = false;
    $('#terminal-cuerpo').inert = true;
    area.focus();
    area.setSelectionRange(0, 0);
    area.scrollTop = 0;
    const cerrar = () => {
      caja.hidden = true;
      $('#terminal-cuerpo').inert = false;
      $('#orden').focus({ preventScroll: true });
    };
    $('#editor-guardar').onclick = () => {
      cerrar();
      mostrarResultado(editor.guardar(area.value));
    };
    $('#editor-cancelar').onclick = () => {
      cerrar();
      // Cancelar un archivo no lo toca; cancelar un mensaje equivale a dejarlo vacío.
      if (editor.archivo) mostrarResultado({ salida: [Color.tenue('Cerrado sin guardar')], codigo: 0 });
      else mostrarResultado(editor.guardar(''));
    };
  }

  function cerrarEditor() {
    $('#editor').hidden = true;
    $('#terminal-cuerpo').inert = false;
  }

  /* ---------- Teclado ---------- */

  const escribirEntrada = (texto) => {
    const entrada = $('#orden');
    entrada.value = texto;
    entrada.setSelectionRange(texto.length, texto.length);
  };

  function moverHistorial(paso) {
    if (posicion === historial.length) borrador = $('#orden').value;
    posicion = Math.min(historial.length, Math.max(0, posicion + paso));
    escribirEntrada(posicion === historial.length ? borrador : historial[posicion]);
  }

  function autocompletar() {
    const entrada = $('#orden');
    const { linea, opciones } = completar(sesion.sim, entrada.value);
    escribirEntrada(linea);
    if (opciones.length) {
      const eco = document.createElement('div');
      eco.className = 'eco';
      eco.innerHTML = `${promptHtml(sesion.sim)} ${escaparHtml(linea)}`;
      sesion.nodo.append(eco);
      imprimir([opciones.join('  ')]);
      bajar();
    }
  }

  function teclear(e) {
    const entrada = e.target;
    if (e.key === 'Enter') {
      e.preventDefault();
      const linea = entrada.value;
      entrada.value = '';
      ejecutar(linea);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moverHistorial(-1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      moverHistorial(1);
    } else if (e.key === 'Tab' && !e.shiftKey && entrada.value.trim()) {
      // Con la línea vacía, Tab mantiene su función normal: pasar al siguiente control.
      e.preventDefault();
      autocompletar();
    } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      sesion.nodo.innerHTML = '';
    } else if (e.ctrlKey && e.key.toLowerCase() === 'c' && entrada.selectionStart === entrada.selectionEnd) {
      e.preventDefault();
      const eco = document.createElement('div');
      eco.className = 'eco';
      eco.innerHTML = `${promptHtml(sesion.sim)} ${escaparHtml(entrada.value)}^C`;
      sesion.nodo.append(eco);
      entrada.value = '';
      bajar();
    }
  }

  function iniciar(callback) {
    alEjecutar = callback;
    $('#orden').addEventListener('keydown', teclear);
    // Pulsar en cualquier hueco de la consola lleva el cursor a la línea de órdenes.
    $('#terminal-cuerpo').addEventListener('click', () => {
      if (!String(window.getSelection())) $('#orden').focus({ preventScroll: true });
    });
    $('#teclas').addEventListener('click', (e) => {
      const tecla = e.target.closest('button')?.dataset.tecla;
      if (!tecla) return;
      if (tecla === 'tab') autocompletar();
      if (tecla === 'arriba') moverHistorial(-1);
      if (tecla === 'abajo') moverHistorial(1);
      $('#orden').focus();
    });
    $('#editor-texto').addEventListener('keydown', (e) => {
      if (e.key === 'Escape') $('#editor-cancelar').click();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        $('#editor-guardar').click();
      }
    });
  }

  /** Conecta la consola con la sesión de un reto (o la crea si es nueva). */
  function conectar(nueva) {
    cerrarEditor();
    sesion = nueva;
    if (!sesion.nodo) {
      sesion.nodo = document.createElement('div');
      imprimir([Color.tenue('Consola simulada: nada de lo que escribas sale de tu navegador. Escribe "help" para ver las órdenes.')]);
    }
    $('#salida').replaceChildren(sesion.nodo);
    $('#orden').value = '';
    refrescarPrompt();
    bajar();
  }

  /** Inserta texto en la línea de órdenes, respetando lo ya escrito. */
  function insertar(texto) {
    const entrada = $('#orden');
    const previo = entrada.value;
    escribirEntrada(previo + (previo && !previo.endsWith(' ') ? ' ' : '') + texto);
    entrada.focus({ preventScroll: true });
  }

  return { iniciar, conectar, insertar, ansiAHtml };
})();

/* ==========================================================================
   8. SIMULADORES VISUALES DE PLATAFORMA
   ==========================================================================
   Cada simulador es una función (contenedor, cumplir) que pinta su interfaz y
   llama a cumplir('clave') cuando se alcanza un objetivo del reto.
   ========================================================================== */

/* ---------- Lector de YAML (subconjunto suficiente para CI/CD) ---------- */
const Yaml = (() => {
  class ErrorYaml extends Error {
    constructor(linea, mensaje) {
      super(mensaje);
      this.linea = linea;
    }
  }

  /** Devuelve {valor, lineaDe(objeto, clave)} o lanza ErrorYaml con la línea del fallo. */
  function leer(texto) {
    const lugar = new WeakMap();
    const lineas = [];
    texto.split('\n').forEach((bruta, i) => {
      if (/^\s*\t/.test(bruta)) throw new ErrorYaml(i + 1, 'YAML no admite tabuladores para sangrar: usa espacios.');
      const limpia = bruta.replace(/(^|\s)#.*$/, '').trimEnd();
      if (limpia.trim()) lineas.push({ n: i + 1, sangria: limpia.length - limpia.trimStart().length, texto: limpia.trim() });
    });
    let i = 0;
    const CLAVE = /^("[^"]*"|'[^']*'|[^\s:#\-[{][^:]*?|-[^\s:][^:]*?)\s*:(?:\s+(.*))?$/;

    const escalar = (t) => {
      if (/^\[.*\]$/.test(t)) return t.slice(1, -1).split(',').map((x) => escalar(x.trim())).filter((x) => x !== '');
      if (/^(["']).*\1$/.test(t)) return t.slice(1, -1);
      if (/^\[/.test(t)) throw new ErrorYaml(lineas[i - 1].n, 'Falta cerrar el corchete ].');
      return t;
    };

    const bloque = () => (/^-(\s|$)/.test(lineas[i].texto) ? lista(lineas[i].sangria) : mapa(lineas[i].sangria));

    function mapa(sangria) {
      const obj = {};
      lugar.set(obj, {});
      while (i < lineas.length && lineas[i].sangria === sangria && !/^-(\s|$)/.test(lineas[i].texto)) {
        const l = lineas[i];
        const m = l.texto.match(CLAVE);
        if (!m) throw new ErrorYaml(l.n, `Se esperaba «clave: valor» y hay «${l.texto}». ¿Falta el espacio después de los dos puntos?`);
        const clave = m[1].replace(/^["']|["']$/g, '');
        if (Object.hasOwn(obj, clave)) throw new ErrorYaml(l.n, `La clave «${clave}» está repetida.`);
        lugar.get(obj)[clave] = l.n;
        i++;
        const resto = m[2];
        const siguiente = lineas[i];
        if (resto === undefined || resto === '') {
          if (siguiente && siguiente.sangria > sangria) obj[clave] = bloque();
          else if (siguiente && siguiente.sangria === sangria && /^-(\s|$)/.test(siguiente.texto)) obj[clave] = lista(sangria);
          else obj[clave] = null;
        } else if (/^[|>][+-]?$/.test(resto)) {
          const trozos = [];
          while (i < lineas.length && lineas[i].sangria > sangria) trozos.push(lineas[i++].texto);
          obj[clave] = trozos.join('\n');
        } else obj[clave] = escalar(resto);
      }
      if (i < lineas.length && lineas[i].sangria > sangria) throw new ErrorYaml(lineas[i].n, 'Sangría inesperada: esta línea está más a la derecha que sus hermanas.');
      return obj;
    }

    function lista(sangria) {
      const res = [];
      while (i < lineas.length && lineas[i].sangria === sangria && /^-(\s|$)/.test(lineas[i].texto)) {
        const l = lineas[i];
        const contenido = l.texto.slice(1).trimStart();
        if (!contenido) {
          i++;
          res.push(i < lineas.length && lineas[i].sangria > sangria ? bloque() : null);
        } else if (CLAVE.test(contenido)) {
          // «- clave: valor» abre un mapa cuya sangría es la de la clave.
          lineas[i] = { n: l.n, sangria: sangria + l.texto.length - contenido.length, texto: contenido };
          res.push(mapa(lineas[i].sangria));
        } else {
          i++;
          res.push(escalar(contenido));
        }
      }
      if (i < lineas.length && lineas[i].sangria > sangria) throw new ErrorYaml(lineas[i].n, 'Sangría inesperada dentro de la lista.');
      return res;
    }

    if (!lineas.length) throw new ErrorYaml(1, 'El archivo está vacío.');
    const valor = bloque();
    if (i < lineas.length) throw new ErrorYaml(lineas[i].n, 'La sangría de esta línea no coincide con ningún nivel anterior.');
    return { valor, lineaDe: (obj, clave) => (lugar.get(obj) || {})[clave] || 1 };
  }

  return { leer, ErrorYaml };
})();

/* ---------- Reglas de cada plataforma ---------- */
const ReglasCi = {
  /** Validador de GitHub Actions. Devuelve {errores, jobs}. */
  github(texto) {
    const { valor, lineaDe } = Yaml.leer(texto);
    const errores = [];
    const error = (linea, mensaje) => errores.push({ linea, mensaje });
    const conocidas = ['name', 'runs-on', 'needs', 'if', 'steps', 'permissions', 'environment', 'env', 'strategy', 'timeout-minutes', 'concurrency', 'outputs', 'container', 'services', 'defaults', 'uses', 'with', 'secrets', 'continue-on-error'];
    if (!valor.on) error(1, 'Falta «on»: el workflow no sabe cuándo ejecutarse.');
    if (!valor.jobs || typeof valor.jobs !== 'object') {
      error(1, 'Falta el bloque «jobs».');
      return { errores, jobs: [] };
    }
    const jobs = Object.entries(valor.jobs).map(([id, j]) => {
      const linea = lineaDe(valor.jobs, id);
      const job = j || {};
      for (const k of Object.keys(job))
        if (!conocidas.includes(k)) {
          const parecida = conocidas.find((c) => distancia(c, k) <= 2);
          error(lineaDe(job, k), `Clave inesperada «${k}» en el job «${id}».${parecida ? ` ¿Querías decir «${parecida}»?` : ''}`);
        }
      if (!job['runs-on'] && !job.uses) error(linea, `El job «${id}» no indica «runs-on»: no se sabe en qué máquina ejecutarlo.`);
      const necesita = [].concat(job.needs || []);
      necesita.forEach((n) => Object.hasOwn(valor.jobs, n) || error(lineaDe(job, 'needs'), `El job «${id}» depende de «${n}», que no existe. Jobs disponibles: ${Object.keys(valor.jobs).join(', ')}.`));
      if (!Array.isArray(job.steps) && !job.uses) error(linea, `El job «${id}» no tiene «steps».`);
      const pasos = Array.isArray(job.steps) ? job.steps : [];
      pasos.forEach((p) => (p && (p.uses || p.run)) || error(linea, `En «${id}» hay un paso sin «uses» ni «run».`));
      return { id, necesita, pasos, permisos: job.permissions || valor.permissions || {} };
    });
    return { errores, jobs };
  },

  /** Fallo en ejecución de un job de GitHub Actions, o null si va bien. */
  ejecutarGithub(job) {
    const publica = job.pasos.some((p) => p && /actions\/deploy-pages/.test(p.uses || ''));
    if (!publica) return null;
    const faltan = ['pages', 'id-token'].filter((p) => job.permisos !== 'write-all' && job.permisos[p] !== 'write');
    return faltan.length ? `Error: el GITHUB_TOKEN no tiene el permiso «${faltan[0]}: write» que necesita actions/deploy-pages.` : null;
  },

  /** Validador de GitLab CI/CD. */
  gitlab(texto) {
    const { valor, lineaDe } = Yaml.leer(texto);
    const errores = [];
    const error = (linea, mensaje) => errores.push({ linea, mensaje });
    const globales = ['stages', 'default', 'variables', 'workflow', 'include', 'image', 'services', 'cache', 'before_script', 'after_script', 'pages'];
    const conocidas = ['stage', 'script', 'image', 'services', 'before_script', 'after_script', 'artifacts', 'cache', 'needs', 'dependencies', 'rules', 'only', 'except', 'environment', 'variables', 'tags', 'when', 'allow_failure', 'extends', 'coverage', 'retry', 'timeout', 'parallel', 'interruptible', 'resource_group', 'trigger', 'release'];
    const etapas = Array.isArray(valor.stages) ? valor.stages : ['build', 'test', 'deploy'];
    const disponibles = ['.pre', ...etapas, '.post'];
    const jobs = Object.entries(valor)
      .filter(([k]) => !globales.includes(k) && !k.startsWith('.'))
      .map(([id, j]) => {
        const job = j || {};
        const linea = lineaDe(valor, id);
        for (const k of Object.keys(job))
          if (!conocidas.includes(k)) {
            const parecida = conocidas.find((c) => distancia(c, k) <= 2);
            error(lineaDe(job, k), `El job «${id}» contiene una clave desconocida: «${k}».${parecida ? ` ¿Querías decir «${parecida}»?` : ''}`);
          }
        if (!job.script && !job.trigger) error(linea, `El job «${id}» no tiene «script»: cada job debe ejecutar algo.`);
        const etapa = job.stage || 'test';
        if (!disponibles.includes(etapa)) error(lineaDe(job, 'stage'), `La etapa «${etapa}» del job «${id}» no existe. Etapas disponibles: ${etapas.join(', ')}.`);
        const rutas = job.artifacts && Array.isArray(job.artifacts.paths) ? job.artifacts.paths : [];
        return { id, etapa, orden: [].concat(job.script || []), rutas, necesita: [], columna: disponibles.indexOf(etapa) };
      });
    if (!jobs.length) error(1, 'El archivo no define ningún job.');
    return { errores, jobs: jobs.sort((a, b) => a.columna - b.columna) };
  },

  /** Un job de GitLab falla si usa dist/ y ningún job anterior lo guardó como artefacto. */
  ejecutarGitlab(job, todos) {
    const usaDist = job.orden.some((o) => /dist\b/.test(o)) && !job.orden.some((o) => /build/.test(o));
    const llega = todos.some((j) => j.columna < job.columna && j.rutas.some((r) => /^(\.\/)?dist\/?(\*\*?)?$/.test(r)));
    return usaDist && !llega ? "ls: no se puede acceder a 'dist/': No existe el archivo o directorio. Cada job empieza con una copia limpia del repositorio." : null;
  },
};

const Visuales = (() => {
  /**
   * Monta un simulador: pinta `vista(estado)` y, al pulsar un elemento con
   * data-accion, ejecuta la acción correspondiente y vuelve a pintar.
   */
  function montar(cont, estado, vista, acciones) {
    let vivo = true;
    const pintar = () => {
      if (!vivo) return;
      const foco = document.activeElement?.closest?.('[data-foco]')?.dataset.foco;
      const dentro = cont.contains(document.activeElement);
      cont.innerHTML = vista(estado);
      if (dentro && foco) cont.querySelector(`[data-foco="${foco}"]`)?.focus({ preventScroll: true });
    };
    cont.onclick = (e) => {
      const el = e.target.closest('[data-accion]');
      if (!el || el.disabled || !acciones[el.dataset.accion]) return;
      acciones[el.dataset.accion](el.dataset, el);
      pintar();
    };
    cont.oninput = (e) => {
      const campo = e.target.dataset.campo;
      if (campo) estado[campo] = e.target.value;
      if (acciones['al-escribir']) acciones['al-escribir'](campo, e.target);
    };
    cont.onchange = (e) => {
      const accion = e.target.dataset.cambio;
      if (!accion) return;
      acciones[accion](e.target.dataset, e.target);
      pintar();
    };
    pintar();
    return { pintar, luego: (ms, fn) => setTimeout(() => { if (vivo) { fn(); pintar(); } }, ms), desmontar: () => (vivo = false) };
  }

  const boton = (accion, texto, { clase = '', apagado = false, datos = '' } = {}) =>
    `<button type="button" class="boton ${clase}" data-accion="${accion}" data-foco="${accion}${datos.replace(/\W/g, '')}" ${datos} ${apagado ? 'disabled' : ''}>${texto}</button>`;
  const aviso = (estado) => (estado.aviso ? `<p class="v-aviso ${estado.aviso[0]}" role="status">${estado.aviso[1]}</p>` : '');
  const paso = (tipo, texto) => `<li class="v-paso ${tipo}"><span class="icono" aria-hidden="true">${{ ok: '✓', mal: '✕', espera: '•', corre: '' }[tipo]}</span><span>${texto}</span></li>`;

  /* ---------- Elegir flujo de trabajo ---------- */
  function flujos(cont, cumplir) {
    const casos = [
      { quien: 'App móvil bancaria', que: 'Publica una versión cada seis semanas, tras una fase de pruebas, y mantiene con parches las dos versiones anteriores.', ok: 'gitflow', porque: 'Con versiones programadas y varias en soporte, las ramas de release y hotfix de Git Flow se ganan su complejidad.' },
      { quien: 'Startup web de cuatro personas', que: 'Despliega cada cambio en cuanto se aprueba su pull request. Solo existe una versión: la que está en producción.', ok: 'github', porque: 'Una rama por cambio, revisión y despliegue. GitHub Flow no pide nada más.' },
      { quien: 'Administración pública', que: 'Cada cambio pasa por integración, preproducción y producción, con una aprobación distinta en cada entorno.', ok: 'gitlab', porque: 'Las ramas de entorno de GitLab Flow reflejan justo esa promoción escalonada.' },
      { quien: 'Plataforma con 200 desarrolladores', que: 'Integran en main varias veces al día, con pruebas automáticas muy completas y feature flags para ocultar lo inacabado.', ok: 'trunk', porque: 'Integración continua de verdad: ramas de horas y feature flags. Es la definición de Trunk-Based Development.' },
    ];
    const nombres = { gitflow: 'Git Flow', github: 'GitHub Flow', gitlab: 'GitLab Flow', trunk: 'Trunk-Based Development' };
    const estado = { elegidos: {} };
    return montar(
      cont,
      estado,
      () => `<div class="v-casos">${casos
        .map((c, i) => {
          const e = estado.elegidos[i];
          const bien = e === c.ok;
          return `<fieldset class="v-caso ${e ? (bien ? 'bien' : 'mal') : ''}"><legend>${c.quien}</legend><p>${c.que}</p>
            <label>Flujo recomendado <select data-cambio="elegir" data-i="${i}" data-foco="caso${i}"><option value="">Elige uno…</option>${Object.entries(nombres).map(([k, n]) => `<option value="${k}" ${e === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
            <p class="v-respuesta" role="status">${e ? (bien ? `Correcto. ${c.porque}` : `${nombres[e]} no es lo que mejor encaja aquí. Relee cada cuánto publica este equipo.`) : ''}</p></fieldset>`;
        })
        .join('')}</div>`,
      {
        elegir: ({ i }, el) => {
          estado.elegidos[i] = el.value;
          if (casos.every((c, k) => estado.elegidos[k] === c.ok)) cumplir('aciertos');
        },
      }
    );
  }

  /* ---------- Editor visual de conflictos ---------- */
  function vistaConflicto(e) {
    const main = '- Idioma: español o inglés';
    const rama = '- Tema: claro u oscuro';
    const resultado = { main: [main], rama: [rama], ambas: [main, rama] }[e.resolucion];
    return `<div class="v-conflicto">
      <p><strong>OPCIONES.md</strong> tiene un conflicto: las dos ramas han añadido una línea en el mismo sitio.</p>
      <div class="v-codigo"><div class="v-linea"><code># Opciones</code></div>
        ${
          resultado
            ? resultado.map((l) => `<div class="v-linea mas"><code>${l}</code></div>`).join('')
            : `<div class="v-lado main"><span>main (lo que ya está publicado)</span><code>${main}</code></div>
               <div class="v-lado rama"><span>tema-oscuro (este pull request)</span><code>${rama}</code></div>`
        }
        <div class="v-linea"><code>- Notificaciones: sí o no</code></div></div>
      <div class="v-botones">${boton('resolver', 'Usar la de main', { datos: 'data-con="main"' })}${boton('resolver', 'Usar la del PR', { datos: 'data-con="rama"' })}${boton('resolver', 'Conservar ambas', { datos: 'data-con="ambas"' })}</div>
      ${e.resolucion && e.resolucion !== 'ambas' ? '<p class="v-aviso mal" role="status">Así se perdería la línea que añadió la otra persona, y las dos opciones existen. Prueba otra combinación.</p>' : ''}
      <div class="v-botones">${boton('guardarConflicto', 'Marcar como resuelto', { clase: 'primario', apagado: e.resolucion !== 'ambas' })}${boton('cerrarConflicto', 'Volver')}</div>
    </div>`;
  }

  /* ---------- Pull request de GitHub ---------- */
  function pullRequest(cont, cumplir) {
    const e = { pestana: 'conversacion', linea: null, texto: '', comentado: false, corregido: false, conflicto: true, resolviendo: false, resolucion: null, checks: 'ok', aprobado: false, metodo: 'squash', fusionado: false, aviso: null };
    const diff = () => [
      [' ', 'export function aplicarTema(tema) {'],
      ['-', "  document.body.className = 'claro';"],
      ['+', e.corregido ? "  if (tema === 'oscuro') {" : "  if (tema = 'oscuro') {"],
      ['+', "    document.body.classList.add('oscuro');"],
      ['+', '  }'],
      ['+', "  localStorage.setItem('tema', tema);"],
      [' ', '}'],
    ];
    const metodos = { merge: 'Create a merge commit', squash: 'Squash and merge', rebase: 'Rebase and merge' };
    const efecto = { merge: 'main recibe los commits de la rama y un commit de fusión.', squash: 'main recibe un único commit con todos los cambios.', rebase: 'main recibe cada commit de la rama, reaplicado encima y sin commit de fusión.' };
    const listo = () => e.aprobado && !e.conflicto && e.checks === 'ok';

    const conversacion = () => `
      <article class="v-comentario"><header><strong>marc</strong> abrió este pull request</header><p>Añade el tema oscuro y recuerda la elección. Cierra #41.</p></article>
      ${e.comentado ? `<article class="v-comentario propio"><header><strong>tú</strong> solicitaste cambios en <code>tema.js</code>, línea 2</header><p>${escaparHtml(e.texto)}</p></article>` : ''}
      ${e.corregido ? '<article class="v-comentario"><header><strong>marc</strong> subió <code>3f9d2ac</code></header><p>¡Bien visto! Con un solo <code>=</code> el tema oscuro se activaba siempre. Corregido.</p></article>' : ''}
      ${e.aprobado ? '<article class="v-comentario propio"><header><strong>tú</strong> aprobaste estos cambios</header></article>' : ''}
      ${
        e.fusionado
          ? `<div class="v-fusion hecho"><p><strong>Pull request fusionado y cerrado.</strong> ${efecto[e.metodo]} El issue #41 se ha cerrado solo, gracias a «Cierra #41».</p></div>`
          : `<div class="v-fusion"><ul>
              ${e.aprobado ? paso('ok', 'Cambios aprobados por 1 persona') : e.comentado && !e.corregido ? paso('mal', 'Has solicitado cambios') : paso('espera', 'Se necesita al menos 1 aprobación')}
              ${e.checks === 'ok' ? paso('ok', 'Todas las comprobaciones han pasado (lint, pruebas)') : paso('corre', 'Comprobaciones en curso…')}
              ${e.conflicto ? paso('mal', `Esta rama tiene conflictos con main ${boton('abrirConflicto', 'Resolver conflictos', { clase: 'pequeno' })}`) : paso('ok', 'Sin conflictos con la rama base')}
            </ul>
            <div class="v-botones"><label class="solo-lector" for="metodo">Método de fusión</label><select id="metodo" data-cambio="metodo" data-foco="metodo">${Object.entries(metodos).map(([k, n]) => `<option value="${k}" ${k === e.metodo ? 'selected' : ''}>${n}</option>`).join('')}</select>${boton('fusionar', metodos[e.metodo], { clase: 'primario', apagado: !listo() })}</div>
            <p class="v-nota">${efecto[e.metodo]}</p></div>`
      }`;

    const archivos = () => `
      <p class="v-nota">Pulsa una línea para comentarla.</p>
      <div class="v-codigo"><div class="v-archivo">tema.js</div>${diff()
        .map(([s, t], i) => {
          const elegida = e.linea === i;
          return `<button type="button" class="v-linea ${s === '+' ? 'mas' : s === '-' ? 'menos' : ''} ${elegida ? 'elegida' : ''}" data-accion="elegirLinea" data-i="${i}" data-foco="linea${i}" aria-pressed="${elegida}"><span aria-hidden="true">${s}</span><code>${escaparHtml(t)}</code></button>${
            elegida && !e.corregido
              ? `<div class="v-formulario"><label for="comentario">Comentario para esta línea</label><textarea id="comentario" data-campo="texto" rows="2" placeholder="Explica qué falla y propón una solución">${escaparHtml(e.texto)}</textarea>${boton('comentar', 'Comentar y solicitar cambios', { clase: 'primario' })}</div>`
              : ''
          }`;
        })
        .join('')}</div>
      <div class="v-botones">${boton('aprobar', e.aprobado ? 'Aprobado' : 'Aprobar', { clase: 'primario', apagado: e.aprobado || e.fusionado })}</div>`;

    const app = montar(
      cont,
      e,
      () => `<div class="v-ventana github">
        <header><h3>Añadir tema oscuro <span>#42</span></h3><p><span class="v-estado ${e.fusionado ? 'fusionado' : 'abierto'}">${e.fusionado ? 'Fusionado' : 'Abierto'}</span> marc quiere fusionar <code>tema-oscuro</code> en <code>main</code></p></header>
        <div class="v-pestanas" role="group" aria-label="Secciones del pull request">${[['conversacion', 'Conversación'], ['archivos', 'Archivos cambiados']].map(([k, n]) => `<button type="button" data-accion="pestana" data-cual="${k}" data-foco="p-${k}" aria-pressed="${e.pestana === k}">${n}</button>`).join('')}</div>
        <div class="v-cuerpo">${aviso(e)}${e.resolviendo ? vistaConflicto(e) : e.pestana === 'conversacion' ? conversacion() : archivos()}</div></div>`,
      {
        pestana: ({ cual }) => Object.assign(e, { pestana: cual, resolviendo: false, aviso: null }),
        elegirLinea: ({ i }) => Object.assign(e, { linea: e.linea === Number(i) ? null : Number(i), aviso: null }),
        comentar: () => {
          if (e.linea !== 2) return void (e.aviso = ['mal', 'Esa línea está bien. Fíjate en cómo se compara <code>tema</code> con el texto.']);
          if (e.texto.trim().length < 3) return void (e.aviso = ['mal', 'Escribe un comentario: quien lo reciba necesita saber qué cambiar.']);
          Object.assign(e, { comentado: true, pestana: 'conversacion', linea: null, aviso: ['ok', 'Revisión enviada. Marc está mirando tu comentario…'] });
          cumplir('comentario');
          app.luego(1600, () => {
            Object.assign(e, { corregido: true, checks: 'corre', aviso: null });
            app.luego(1800, () => (e.checks = 'ok'));
          });
          return undefined;
        },
        abrirConflicto: () => Object.assign(e, { resolviendo: true, aviso: null }),
        cerrarConflicto: () => Object.assign(e, { resolviendo: false }),
        resolver: ({ con }) => (e.resolucion = con),
        guardarConflicto: () => {
          Object.assign(e, { conflicto: false, resolviendo: false, checks: 'corre', aviso: ['ok', 'Conflicto resuelto con un commit nuevo en la rama. Las comprobaciones vuelven a ejecutarse.'] });
          cumplir('conflicto');
          app.luego(1800, () => (e.checks = 'ok'));
        },
        aprobar: () => {
          if (!e.corregido) return void (e.aviso = ['mal', e.comentado ? 'Espera a que Marc suba la corrección.' : 'Todavía hay un error en el código. Encuéntralo antes de aprobar.']);
          Object.assign(e, { aprobado: true, pestana: 'conversacion', aviso: null });
          return cumplir('aprobado');
        },
        metodo: (_, el) => (e.metodo = el.value),
        fusionar: () => {
          e.fusionado = true;
          e.aviso = null;
          cumplir('fusionado');
        },
      }
    );
    return app;
  }

  /* ---------- Merge request de GitLab ---------- */
  function mergeRequest(cont, cumplir) {
    const e = { borrador: true, app: false, maximo: 40, revisado: false, sugerido: false, hilo: false, aprobado: false, pipeline: 'ok', auto: false, fusionado: false, borrar: true, aviso: null };
    const libros = [['Rayuela', 18], ['Cien años de soledad', 22], ['Atlas ilustrado', 40]];
    let ultimo = 0; // un pipeline nuevo sustituye al que estuviera en marcha
    const correr = (ms) => {
      const este = ++ultimo;
      e.pipeline = 'corre';
      app.luego(ms, () => {
        if (este !== ultimo) return;
        e.pipeline = 'ok';
        if (e.auto) fusionar();
      });
    };
    const fusionar = () => {
      Object.assign(e, { fusionado: true, app: false });
      cumplir('fusionado');
    };
    const bloqueos = () => [e.borrador && 'El merge request está en borrador.', !e.hilo && 'Hay 1 hilo sin resolver.', !e.aprobado && 'Falta 1 aprobación.'].filter(Boolean);
    // Hasta aplicar la sugerencia, el filtro excluye por error el precio máximo.
    const visibles = () => libros.filter(([, p]) => (e.sugerido ? p <= e.maximo : p < e.maximo));
    const vistaApp = () => `<div class="v-app"><div class="v-barra">https://filtro-precio.review.ejemplo.com</div><div class="v-pagina"><label>Precio máximo: <output>${e.maximo} €</output><input type="range" min="10" max="50" value="${e.maximo}" data-cambio="mover" data-foco="precio"></label><ul>${visibles().map(([t, p]) => `<li>${t} <span>${p} €</span></li>`).join('') || '<li>Ningún libro por ese precio</li>'}</ul></div>${boton('cerrarApp', 'Cerrar vista previa', { clase: 'pequeno' })}</div>`;
    const app = montar(
      cont,
      e,
      () => `<div class="v-ventana gitlab">
        <header><h3>${e.borrador ? '<span class="v-borrador">Draft:</span> ' : ''}Filtro por precio <span>!27</span></h3><p><span class="v-estado ${e.fusionado ? 'fusionado' : 'abierto'}">${e.fusionado ? 'Fusionado' : 'Abierto'}</span> nadia pide fusionar <code>filtro-precio</code> en <code>main</code></p></header>
        <div class="v-cuerpo">${aviso(e)}
          <div class="v-tarjeta"><p>${e.pipeline === 'ok' ? `<span class="v-punto ok"></span> Pipeline #${1093 + ultimo} superado` : `<span class="v-punto corre"></span> Pipeline #${1093 + ultimo} en ejecución`} <span class="v-etapas" aria-hidden="true">${['compilar', 'probar', 'review'].map((s, i) => `<i class="${e.pipeline === 'ok' || i === 0 ? 'ok' : 'corre'}" title="${s}"></i>`).join('')}</span></p>
            <p>${e.fusionado ? 'Entorno <code>review/filtro-precio</code> detenido' : `Desplegado en <code>review/filtro-precio</code> ${boton('verApp', 'Ver aplicación', { clase: 'pequeno', apagado: e.app })}`}</p></div>
          ${e.app ? vistaApp() : ''}
          <article class="v-comentario"><header><strong>omar</strong> abrió un hilo en <code>filtro.js</code>, línea 8 ${e.hilo ? '<span class="v-etiqueta">Resuelto</span>' : ''}</header>
            ${e.hilo ? '' : `<p>Con el máximo en 40 €, el atlas de 40 € no aparece. Sugiero incluir el límite:</p><div class="v-codigo"><div class="v-linea menos"><code>libros.filter((l) =&gt; l.precio &lt; maximo)</code></div><div class="v-linea mas"><code>libros.filter((l) =&gt; l.precio &lt;= maximo)</code></div></div>
            <div class="v-botones">${boton('sugerencia', e.sugerido ? 'Sugerencia aplicada' : 'Aplicar sugerencia', { apagado: e.sugerido })}${boton('resolverHilo', 'Resolver hilo', { apagado: !e.sugerido })}</div>`}</article>
          ${
            e.fusionado
              ? `<div class="v-fusion hecho"><p><strong>Fusionado por ti.</strong> Los cambios están en <code>main</code>${e.borrar ? ', la rama de origen se ha borrado' : ''} y la Review App se ha detenido.</p></div>`
              : `<div class="v-fusion"><ul>${bloqueos().length ? bloqueos().map((b) => paso('mal', b)).join('') : paso('ok', 'Listo para fusionar')}${e.auto ? paso('corre', 'Se fusionará automáticamente cuando el pipeline termine') : ''}</ul>
                <div class="v-botones">${boton('listo', 'Marcar como listo', { apagado: !e.borrador })}${boton('aprobar', e.aprobado ? 'Aprobado' : 'Aprobar', { apagado: e.aprobado })}${boton('fusionar', e.pipeline === 'ok' ? 'Fusionar' : 'Configurar fusión automática', { clase: 'primario', apagado: bloqueos().length > 0 || e.auto })}</div>
                <label class="v-casilla"><input type="checkbox" data-cambio="borrarRama" data-foco="borrarRama" ${e.borrar ? 'checked' : ''}> Eliminar la rama de origen al fusionar</label></div>`
          }</div></div>`,
      {
        verApp: () => Object.assign(e, { app: true, aviso: ['ok', 'Mueve el control de precio y comprueba qué libros aparecen.'] }),
        cerrarApp: () => Object.assign(e, { app: false, aviso: null }),
        mover: (_, el) => {
          e.maximo = Number(el.value);
          e.aviso = null;
          cumplir('revisado');
        },
        sugerencia: () => {
          Object.assign(e, { sugerido: true, aviso: ['ok', 'GitLab ha creado un commit con la sugerencia. Ya puedes cerrar el hilo.'] });
          correr(2500);
        },
        resolverHilo: () => {
          Object.assign(e, { hilo: true, aviso: null });
          cumplir('hilo');
        },
        listo: () => Object.assign(e, { borrador: false, aviso: null }),
        aprobar: () => {
          if (e.borrador) return void (e.aviso = ['mal', 'Aún es un borrador: márcalo como listo antes de aprobarlo.']);
          Object.assign(e, { aprobado: true, aviso: null });
          cumplir('aprobado');
          // Al aprobar arranca un pipeline largo: buena ocasión para la fusión automática.
          correr(7000);
          return undefined;
        },
        borrarRama: (_, el) => (e.borrar = el.checked),
        fusionar: () => {
          if (e.pipeline === 'ok') fusionar();
          else e.auto = true;
        },
      }
    );
    return app;
  }

  /* ---------- Editor de CI/CD con ejecución simulada ---------- */
  const YAML_GITHUB = `name: Publicar web

on:
  push:
    branches: [main]

jobs:
  pruebas:
    runs_on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - run: npm ci
      - run: npm test

  publicar:
    needs: test
    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write
    environment: github-pages
    steps:
      - uses: actions/checkout@v6
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v4
        with:
          path: dist
      - uses: actions/deploy-pages@v4
`;

  const YAML_GITLAB = `stages:
  - compilar
  - probar
  - desplegar

compilar:
  stage: compilar
  image: node:24
  script:
    - npm ci
    - npm run build   # genera la carpeta dist/

pruebas:
  stage: test
  image: node:24
  scripts:
    - npm test

desplegar:
  stage: desplegar
  script:
    - ls dist/
    - ./desplegar.sh dist/
  environment:
    name: produccion
    url: https://tienda.ejemplo.com
  rules:
    - if: $CI_COMMIT_BRANCH == "main"
`;

  function editorCi(cont, cumplir, { archivo, inicial, validar, fallo, verbo, tipo }) {
    cont.innerHTML = `<div class="v-ventana ${tipo}"><header><h3><code>${archivo}</code></h3></header>
      <div class="v-editor"><pre class="v-numeros" aria-hidden="true"></pre><textarea class="v-yaml" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off" aria-label="Contenido de ${archivo}"></textarea></div>
      <div class="v-cuerpo"><div class="v-botones"><button type="button" class="boton primario v-ejecutar">${verbo}</button></div><div class="v-resultado" aria-live="polite"></div></div></div>`;
    const area = cont.querySelector('.v-yaml');
    const numeros = cont.querySelector('.v-numeros');
    const salida = cont.querySelector('.v-resultado');
    const ejecutar = cont.querySelector('.v-ejecutar');
    let turno = 0; // invalida las animaciones de ejecuciones anteriores
    area.value = inicial;

    const numerar = (malas = []) => {
      const total = area.value.split('\n').length;
      numeros.innerHTML = Array.from({ length: total }, (_, i) => (malas.includes(i + 1) ? `<b>${i + 1}</b>` : i + 1)).join('\n');
      numeros.scrollTop = area.scrollTop;
    };
    area.addEventListener('scroll', () => (numeros.scrollTop = area.scrollTop));
    area.addEventListener('input', () => numerar());
    area.addEventListener('keydown', (e) => {
      // Tab inserta dos espacios; con Escape se puede salir del editor con el teclado.
      if (e.key === 'Escape') ejecutar.focus();
      if (e.key !== 'Tab' || e.shiftKey) return;
      e.preventDefault();
      area.setRangeText('  ', area.selectionStart, area.selectionEnd, 'end');
      numerar();
    });

    const pintarErrores = (errores) => {
      numerar(errores.map((x) => x.linea));
      salida.innerHTML = `<p class="v-aviso mal">${plural(errores.length, 'error', 'errores')} de validación</p><ul class="v-errores">${errores.map((x) => `<li><b>Línea ${x.linea}</b> ${escaparHtml(x.mensaje)}</li>`).join('')}</ul>`;
    };

    /** Agrupa los jobs en columnas: por etapa en GitLab, por dependencias en GitHub. */
    const columnas = (jobs) => {
      const nivel = (j, vistos = []) => (vistos.includes(j.id) ? 0 : j.necesita.length ? 1 + Math.max(...j.necesita.map((n) => nivel(jobs.find((x) => x.id === n), [...vistos, j.id]))) : 0);
      const mapa = new Map();
      for (const j of jobs) {
        const c = j.columna ?? nivel(j);
        mapa.set(c, [...(mapa.get(c) || []), j]);
      }
      return [...mapa].sort((a, b) => a[0] - b[0]).map(([, l]) => l);
    };

    const pintarJobs = (cols, estados, registro) => {
      const texto = { espera: 'en espera', corre: 'en ejecución', ok: 'superado', mal: 'fallido', omitido: 'omitido' };
      salida.innerHTML = `<div class="v-pipeline">${cols
        .map((c) => `<div class="v-columna">${c[0].etapa ? `<h4>${escaparHtml(c[0].etapa)}</h4>` : ''}${c.map((j) => `<div class="v-job ${estados[j.id]}"><span class="v-punto ${estados[j.id]}"></span>${escaparHtml(j.id)}<span class="solo-lector"> ${texto[estados[j.id]]}</span></div>`).join('')}</div>`)
        .join('<span class="v-flecha" aria-hidden="true"></span>')}</div>${registro ? `<pre class="v-registro ${registro.mal ? 'mal' : ''}">${escaparHtml(registro.texto)}</pre>` : ''}`;
    };

    const lanzar = () => {
      const mio = ++turno;
      let analisis;
      try {
        analisis = validar(area.value);
      } catch (err) {
        if (!(err instanceof Yaml.ErrorYaml)) throw err;
        return pintarErrores([{ linea: err.linea, mensaje: err.message }]);
      }
      if (analisis.errores.length) return pintarErrores(analisis.errores);
      numerar();
      cumplir('valido');
      const cols = columnas(analisis.jobs);
      const estados = Object.fromEntries(analisis.jobs.map((j) => [j.id, 'espera']));
      const avanzar = (i) => {
        if (mio !== turno || !cont.isConnected) return;
        if (i === cols.length) {
          pintarJobs(cols, estados, { texto: 'Pipeline completado: todos los jobs han terminado bien.' });
          cumplir('verde');
          return;
        }
        cols[i].forEach((j) => (estados[j.id] = 'corre'));
        pintarJobs(cols, estados, null);
        setTimeout(() => {
          if (mio !== turno) return;
          const roto = cols[i].map((j) => [j, fallo(j, analisis.jobs)]).find(([, f]) => f);
          cols[i].forEach((j) => (estados[j.id] = 'ok'));
          if (!roto) return void avanzar(i + 1);
          estados[roto[0].id] = 'mal';
          cols.slice(i + 1).flat().forEach((j) => (estados[j.id] = 'omitido'));
          pintarJobs(cols, estados, { mal: true, texto: `Job «${roto[0].id}» fallido\n${roto[1]}` });
        }, 1000);
      };
      return avanzar(0);
    };
    ejecutar.addEventListener('click', lanzar);
    numerar();
    return { desmontar: () => turno++ };
  }

  return {
    flujos,
    pullRequest,
    mergeRequest,
    actions: (c, f) => editorCi(c, f, { archivo: '.github/workflows/publicar.yml', inicial: YAML_GITHUB, validar: ReglasCi.github, fallo: ReglasCi.ejecutarGithub, verbo: 'Ejecutar workflow', tipo: 'github' }),
    gitlabCi: (c, f) => editorCi(c, f, { archivo: '.gitlab-ci.yml', inicial: YAML_GITLAB, validar: ReglasCi.gitlab, fallo: ReglasCi.ejecutarGitlab, verbo: 'Ejecutar pipeline', tipo: 'gitlab' }),
    // Se exponen para poder probar las soluciones sin interfaz.
    ejemplos: { YAML_GITHUB, YAML_GITLAB },
  };
})();

/* ==========================================================================
   9. CHULETA: datos y buscador en tiempo real
   ========================================================================== */
const Chuleta = (() => {
  /** Categoría → [orden, explicación, palabras extra para el buscador]. */
  const DATOS = {
    'Empezar': [
      ['git init', 'Crea un repositorio en la carpeta actual', 'nuevo iniciar'],
      ['git clone <url>', 'Copia un repositorio remoto con todo su historial', 'descargar bajar'],
      ['git clone --depth 1 <url>', 'Clon superficial: solo el último commit', 'rapido ligero'],
      ['git config --global user.name "Nombre"', 'Define tu nombre para todos los repositorios', 'identidad autor'],
      ['git config --global user.email "correo"', 'Define tu correo', 'identidad email'],
      ['git config --global init.defaultBranch main', 'Rama inicial de los repositorios nuevos', 'master'],
      ['git config --global alias.st status', 'Crea un atajo: git st', 'abreviatura'],
      ['git config list', 'Muestra la configuración activa', 'ver ajustes'],
    ],
    'Día a día': [
      ['git status', 'Estado de cada archivo y siguiente paso sugerido', 'cambios'],
      ['git add <archivo>', 'Prepara un archivo para el commit', 'staging'],
      ['git add .', 'Prepara todo lo de la carpeta actual', 'staging todo'],
      ['git add -p', 'Elige qué fragmentos preparar', 'parcial trozos hunk interactivo'],
      ['git commit -m "mensaje"', 'Guarda lo preparado', 'confirmar'],
      ['git commit -am "mensaje"', 'Prepara los archivos ya seguidos y guarda', 'confirmar todo'],
      ['git commit --amend', 'Corrige el último commit (cambia su hash)', 'editar mensaje arreglar olvidado'],
      ['git diff', 'Cambios sin preparar', 'comparar diferencias'],
      ['git diff --staged', 'Cambios preparados', 'comparar cached'],
      ['git rm --cached <archivo>', 'Deja de seguir un archivo sin borrarlo', 'gitignore quitar env'],
      ['git mv <viejo> <nuevo>', 'Renombra y prepara el cambio', 'mover'],
    ],
    'Historial': [
      ['git log --oneline --graph --all', 'Historial resumido y en forma de grafo', 'ver ramas arbol'],
      ['git log -p <archivo>', 'Todos los cambios de un archivo', 'historia'],
      ['git log -S "texto"', 'Commits que añadieron o quitaron ese texto', 'buscar pickaxe'],
      ['git log main..rama', 'Commits que tiene rama y no tiene main', 'rango diferencia'],
      ['git show <commit>', 'Un commit con sus cambios', 'ver detalle'],
      ['git blame <archivo>', 'Autoría de cada línea', 'quien culpa'],
      ['git shortlog -sn', 'Commits por persona', 'autores estadisticas'],
      ['git bisect start', 'Busca por bisección el commit que rompió algo', 'error fallo bug binaria'],
      ['git bisect run npm test', 'Bisección automática con tus pruebas', 'error fallo'],
    ],
    'Ramas': [
      ['git branch', 'Lista las ramas locales', 'ver'],
      ['git branch -a -vv', 'Todas las ramas, con su remota y último commit', 'ver upstream'],
      ['git switch <rama>', 'Cambia de rama', 'checkout ir'],
      ['git switch -c <rama>', 'Crea una rama y cambia a ella', 'checkout -b nueva'],
      ['git switch -', 'Vuelve a la rama anterior', 'atras'],
      ['git branch -d <rama>', 'Borra una rama ya fusionada', 'eliminar'],
      ['git branch -D <rama>', 'Borra una rama aunque no esté fusionada', 'eliminar forzar'],
      ['git branch -m <nuevo>', 'Renombra la rama actual', 'cambiar nombre'],
    ],
    'Integrar': [
      ['git merge <rama>', 'Une una rama con la actual', 'fusionar'],
      ['git merge --no-ff <rama>', 'Une creando siempre un commit de fusión', 'fusionar'],
      ['git merge --squash <rama>', 'Reúne todos sus cambios en staging', 'aplastar'],
      ['git merge --abort', 'Cancela una fusión con conflictos', 'conflicto salir'],
      ['git rebase main', 'Reaplica tu rama sobre main', 'lineal'],
      ['git rebase -i HEAD~3', 'Reordena, une o edita los tres últimos commits', 'interactivo squash fixup limpiar'],
      ['git rebase --continue', 'Sigue tras resolver un conflicto', ''],
      ['git rebase --abort', 'Cancela el rebase y vuelve al inicio', 'salir'],
      ['git cherry-pick <commit>', 'Copia un commit a la rama actual', 'traer'],
      ['git checkout --ours <archivo>', 'En un conflicto, quédate con la versión de HEAD', 'conflicto theirs'],
    ],
    'Deshacer': [
      ['git restore <archivo>', 'Descarta cambios sin preparar', 'deshacer perder'],
      ['git restore --staged <archivo>', 'Saca del staging sin perder cambios', 'unstage quitar add'],
      ['git restore --source=HEAD~2 <archivo>', 'Recupera una versión antigua', 'anterior'],
      ['git reset --soft HEAD~1', 'Deshace el commit; los cambios quedan preparados', 'ultimo'],
      ['git reset HEAD~1', 'Deshace el commit; los cambios quedan sin preparar', 'mixed ultimo'],
      ['git reset --hard <commit>', 'Vuelve a ese commit y descarta todo lo demás', 'peligro borrar'],
      ['git revert <commit>', 'Crea un commit que anula otro ya publicado', 'seguro compartido'],
      ['git reflog', 'Diario de HEAD: tu red de seguridad', 'recuperar perdido rescate'],
      ['git clean -n', 'Muestra qué archivos sin seguimiento se borrarían', 'limpiar'],
      ['git clean -fd', 'Borra archivos y carpetas sin seguimiento', 'limpiar peligro'],
    ],
    'Aparcar y etiquetar': [
      ['git stash push -m "nota"', 'Aparca los cambios con una nota', 'guardar temporal'],
      ['git stash -u', 'Aparca también los archivos nuevos', 'untracked'],
      ['git stash pop', 'Recupera lo último aparcado', 'volver'],
      ['git stash list', 'Lista lo aparcado', 'ver'],
      ['git tag -a v1.0.0 -m "nota"', 'Tag anotado sobre el commit actual', 'version etiqueta release'],
      ['git push origin v1.0.0', 'Sube un tag', 'version etiqueta publicar'],
      ['git push --tags', 'Sube todos los tags', 'version etiqueta'],
    ],
    'Remotos': [
      ['git remote -v', 'Lista los remotos y sus URL', 'origin ver'],
      ['git remote add origin <url>', 'Conecta con un remoto', 'github gitlab'],
      ['git remote set-url origin <url>', 'Cambia la URL del remoto', 'ssh https'],
      ['git fetch --prune', 'Descarga novedades y olvida las ramas borradas', 'actualizar limpiar'],
      ['git pull', 'Descarga e integra', 'actualizar'],
      ['git pull --rebase', 'Descarga y coloca tus commits encima', 'actualizar lineal'],
      ['git config --global pull.rebase true', 'Usa rebase siempre al hacer pull', 'divergentes'],
      ['git push -u origin <rama>', 'Publica una rama y la deja enlazada', 'subir upstream'],
      ['git push', 'Sube tus commits', 'subir'],
      ['git push --force-with-lease', 'Sobrescribe solo si nadie más ha subido nada', 'forzar seguro'],
      ['git push origin --delete <rama>', 'Borra una rama del remoto', 'eliminar'],
    ],
    'Avanzado': [
      ['git submodule add <url> <ruta>', 'Incluye otro repositorio como submódulo', 'dependencia'],
      ['git submodule update --init --recursive', 'Descarga los submódulos tras clonar', 'dependencia vacio'],
      ['git worktree add ../carpeta <rama>', 'Abre otra rama en una carpeta aparte', 'paralelo'],
      ['git worktree remove ../carpeta', 'Elimina ese árbol de trabajo', 'paralelo'],
      ['git config core.hooksPath .githooks', 'Usa hooks versionados en el repositorio', 'automatizar'],
      ['git lfs track "*.psd"', 'Gestiona esos archivos con LFS', 'grande pesado binario'],
      ['git config --global gpg.format ssh', 'Firma con claves SSH', 'verificado seguridad'],
      ['git commit -S -m "mensaje"', 'Commit firmado', 'gpg verificado seguridad'],
      ['git log --show-signature', 'Comprueba las firmas', 'gpg verificado'],
      ['git sparse-checkout set <carpeta>', 'Trabaja solo con parte de un monorepo', 'parcial grande'],
      ['git rerere', 'Recuerda cómo resolviste un conflicto (rerere.enabled true)', 'repetido'],
      ['git maintenance start', 'Programa tareas de mantenimiento del repositorio', 'optimizar rendimiento gc'],
    ],
    'Plataformas': [
      ['Closes #12', 'En un PR o MR: cierra el issue al fusionar', 'github gitlab fixes resolves cierra'],
      ['[skip ci]', 'En el mensaje del commit: no lanza el pipeline', 'github gitlab actions saltar'],
      ['.github/workflows/*.yml', 'Workflows de GitHub Actions', 'ci cd'],
      ['.github/CODEOWNERS', 'Revisores automáticos por ruta', 'github propietarios'],
      ['.github/dependabot.yml', 'Actualizaciones automáticas de dependencias', 'github seguridad'],
      ['.gitlab-ci.yml', 'Definición del pipeline de GitLab', 'ci cd'],
      ['git push -o merge_request.create', 'GitLab: crea el merge request al subir', 'mr opciones'],
      ['git push -o ci.skip', 'GitLab: sube sin lanzar el pipeline', 'saltar opciones'],
      ['gh pr create', 'CLI de GitHub: abre un pull request', 'terminal cli'],
      ['gh run watch', 'CLI de GitHub: sigue un workflow en directo', 'terminal cli actions'],
      ['glab mr create', 'CLI de GitLab: abre un merge request', 'terminal cli'],
      ['glab ci view', 'CLI de GitLab: mira el pipeline', 'terminal cli'],
    ],
  };

  /** Resalta en el texto los términos buscados, ignorando tildes y mayúsculas. */
  function resaltar(texto, terminos) {
    const plano = normalizar(texto);
    // Si al normalizar cambia la longitud, no se puede marcar con precisión.
    if (!terminos.length || plano.length !== texto.length) return escaparHtml(texto);
    const marcado = new Array(texto.length).fill(false);
    for (const t of terminos) for (let i = plano.indexOf(t); i >= 0; i = plano.indexOf(t, i + 1)) marcado.fill(true, i, i + t.length);
    let html = '';
    let abierto = false;
    [...texto].forEach((c, i) => {
      if (marcado[i] !== abierto) html += (abierto = marcado[i]) ? '<mark>' : '</mark>';
      html += escaparHtml(c);
    });
    return html + (abierto ? '</mark>' : '');
  }

  function iniciar() {
    const campo = document.querySelector('#buscador');
    const lista = document.querySelector('#chuleta-lista');
    const cuenta = document.querySelector('#chuleta-cuenta');
    const total = Object.values(DATOS).flat().length;
    const pintar = () => {
      const terminos = normalizar(campo.value).split(/\s+/).filter(Boolean);
      let hallados = 0;
      lista.innerHTML = Object.entries(DATOS)
        .map(([categoria, filas]) => {
          const visibles = filas.filter((f) => {
            const todo = normalizar([categoria, ...f].join(' '));
            return terminos.every((t) => todo.includes(t));
          });
          hallados += visibles.length;
          if (!visibles.length) return '';
          return `<section><h2>${categoria}</h2><ul>${visibles
            .map(([orden, texto]) => `<li><button type="button" data-copiar="${escaparHtml(orden)}" title="Copiar"><code>${resaltar(orden, terminos)}</code><span>${resaltar(texto, terminos)}</span></button></li>`)
            .join('')}</ul></section>`;
        })
        .join('');
      cuenta.textContent = terminos.length ? `${hallados} de ${total}` : `${total} entradas`;
      if (!hallados) lista.innerHTML = '<p class="vacio">Nada coincide con esa búsqueda. Prueba con una palabra más general, como «rama» o «deshacer».</p>';
    };
    campo.addEventListener('input', pintar);
    pintar();
  }

  return { iniciar };
})();

/* ==========================================================================
   10. APLICACIÓN: navegación, progreso, tema y arranque
   ========================================================================== */
const App = (() => {
  const $ = (sel, raiz = document) => raiz.querySelector(sel);
  const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
  const CLAVE = 'manual-git:v1';
  const MODULOS = ['Fundamentos', 'Git esencial', 'Ramas y fusión', 'Historial y rescate', 'Trabajo con remotos', 'Flujos de trabajo', 'Ecosistema GitHub', 'Ecosistema GitLab', 'Git avanzado'];

  /* ---------- Datos guardados en el navegador ---------- */
  const datos = { completados: {}, tema: 'oscuro', reto: null };
  try {
    const leidos = JSON.parse(localStorage.getItem(CLAVE)) || {};
    if (leidos.completados && typeof leidos.completados === 'object') datos.completados = leidos.completados;
    if (leidos.tema === 'claro') datos.tema = 'claro';
    if (typeof leidos.reto === 'string') datos.reto = leidos.reto;
  } catch {
    /* Navegación privada o datos dañados: se empieza de cero. */
  }
  const guardar = () => {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(datos));
    } catch {
      /* Sin almacenamiento, el progreso dura lo que dure la pestaña. */
    }
  };
  const hecho = (id) => Boolean(datos.completados[id]);

  /* ---------- Sesiones: cada reto conserva su entorno mientras dura la visita ---------- */
  const sesiones = new Map();
  let actual = null;

  function crearSesion(reto) {
    return { reto, sim: reto.visual ? null : Retos.crearEntorno(reto), nodo: null, logrados: new Set(), pistas: 0, memoria: {}, avisado: false };
  }

  function cumplidos(sesion) {
    return sesion.reto.objetivos.map((o, i) => {
      if (sesion.logrados.has(i)) return true;
      if (!o.ok) return false; // los objetivos visuales se marcan desde el simulador
      let bien = false;
      try {
        bien = Boolean(o.ok(sesion.sim));
      } catch {
        /* Si se borra el repositorio, el objetivo no se cumple sin más. */
      }
      if (bien && o.fijo) sesion.logrados.add(i);
      return bien;
    });
  }

  /* ---------- Panel del reto ---------- */

  function pintarReto() {
    const { reto, pistas } = actual;
    const estado = cumplidos(actual);
    const completo = estado.length > 0 && estado.every(Boolean);
    $('#reto-titulo').textContent = reto.titulo;
    $('#reto-texto').innerHTML = reto.texto;
    $('#reto-hecho').hidden = !hecho(reto.id) || completo;
    $('#objetivos').innerHTML = reto.objetivos
      .map((o, i) => `<li class="${estado[i] ? 'hecho' : ''}"><span class="casilla" aria-hidden="true"></span>${escaparHtml(o.texto)}<span class="solo-lector">${estado[i] ? ' (conseguido)' : ' (pendiente)'}</span></li>`)
      .join('');
    // Pistas progresivas; la última enseña la solución completa.
    const visibles = reto.pistas.slice(0, pistas).map((p) => `<li>${p}</li>`);
    const conSolucion = pistas > reto.pistas.length && reto.solucion;
    $('#pistas').innerHTML =
      (visibles.length ? `<ol>${visibles.join('')}</ol>` : '') +
      (conSolucion ? `<p>Una solución posible:</p><pre><code>${reto.solucion.map((p) => (typeof p === 'string' ? escaparHtml(p) : escaparHtml(p.orden) + (p.nota ? `<i>   # ${escaparHtml(p.nota)}</i>` : p.falla ? '<i>   # el hook lo rechaza</i>' : ''))).join('\n')}</code></pre>` : '');
    const maximo = reto.pistas.length + (reto.solucion && reto.solucion.length ? 1 : 0);
    const botonPista = $('#ver-pista');
    botonPista.hidden = !maximo;
    botonPista.disabled = pistas >= maximo;
    botonPista.textContent = pistas === 0 ? 'Ver pista' : pistas < reto.pistas.length ? 'Ver otra pista' : 'Ver solución';
    const siguiente = $('#siguiente');
    siguiente.hidden = reto.id === 'libre';
    siguiente.disabled = !completo && !hecho(reto.id);
    siguiente.textContent = siguienteDe(reto) ? 'Siguiente reto' : 'Volver al inicio';
    if (completo && !actual.avisado) {
      actual.avisado = true;
      celebrar(reto);
    }
  }

  const siguienteDe = (reto) => Retos.lista[Retos.lista.indexOf(reto) + 1] || null;

  function celebrar(reto) {
    const primero = !hecho(reto.id);
    datos.completados[reto.id] = true;
    guardar();
    pintarProgreso();
    $('#siguiente').disabled = false;
    const delModulo = Retos.delModulo(reto.modulo);
    const cerrado = primero && delModulo.every((r) => hecho(r.id));
    const siguiente = siguienteDe(reto);
    avisar(
      cerrado ? `Módulo ${reto.modulo} completado` : 'Reto superado',
      cerrado ? `Has terminado los ${delModulo.length} retos de «${MODULOS[reto.modulo - 1]}».` : reto.titulo,
      siguiente && { texto: 'Siguiente reto', accion: () => avanzar() }
    );
  }

  function avanzar() {
    const s = siguienteDe(actual.reto);
    if (!s) return void (location.hash = '#/inicio');
    cargarReto(s.id);
    return irAModulo(s.modulo, 'practica');
  }

  /** Abre un reto en el laboratorio, recuperando su entorno si ya se había empezado. */
  function cargarReto(id, { reiniciar = false } = {}) {
    const reto = Retos.porId(id) || Retos.lista[0];
    if (actual && actual.visual) actual.visual.desmontar();
    if (reiniciar || !sesiones.has(reto.id)) sesiones.set(reto.id, crearSesion(reto));
    actual = sesiones.get(reto.id);
    datos.reto = reto.id;
    guardar();
    $('#elegir-reto').value = reto.id;
    const visual = Boolean(reto.visual);
    $('#practica-consola').hidden = visual;
    $('#practica-visual').hidden = !visual;
    if (visual) {
      // Los simuladores visuales empiezan de cero cada vez que se abren.
      actual.logrados.clear();
      actual.avisado = false;
      const sesion = actual;
      const caja = $('#practica-visual');
      caja.replaceChildren(document.createElement('div'));
      actual.visual = Visuales[reto.visual](caja.firstElementChild, (clave) => {
        sesion.logrados.add(reto.objetivos.findIndex((o) => o.clave === clave));
        if (sesion === actual) pintarReto();
      });
    } else {
      Terminal.conectar(actual);
      Grafo.pintarPanel($('#panel'), actual.sim, actual.memoria);
      detalleCommit(null);
    }
    pintarReto();
    $('#laboratorio').scrollTop = 0;
  }

  /** Línea informativa bajo el diagrama: el commit señalado o, si no hay, HEAD. */
  function detalleCommit(id) {
    const { sim } = actual;
    const wt = sim && (sim.arbolActual() || [...sim.arboles.values()][0]);
    const elegido = id || (wt && sim.cabeza(wt));
    const c = elegido && sim.commit(elegido);
    $('#detalle-commit').textContent = c ? `${sim.corto(c.id)}  ${sim.asunto(c.id)}  (${c.autor}, ${sim.hace(c.fecha)})` : 'Los commits aparecerán aquí a medida que los crees.';
  }

  /* ---------- Progreso y barra lateral ---------- */

  function pintarProgreso() {
    const total = Retos.lista.length;
    const hechos = Retos.lista.filter((r) => hecho(r.id)).length;
    $('#progreso-texto').textContent = `${hechos} de ${total} retos`;
    $('#progreso-barra').value = hechos;
    $('#progreso-barra').max = total;
    pintarRiel();
    $$('[data-reto]').forEach((b) => {
      const r = Retos.porId(b.dataset.reto);
      b.classList.toggle('hecho', hecho(r.id));
      b.innerHTML = `<span class="casilla" aria-hidden="true"></span><span>${escaparHtml(r.titulo)}<small>${hecho(r.id) ? 'Superado: repetir' : r.visual ? 'Practicar en el simulador' : 'Practicar en la consola'}</small></span>`;
    });
    $$('#elegir-reto option').forEach((o) => {
      const r = Retos.porId(o.value);
      o.textContent = `${hecho(r.id) ? '✓ ' : ''}${r.titulo}`;
    });
    const siguiente = Retos.lista.find((r) => !hecho(r.id));
    $('#empezar').textContent = !hechos ? 'Empezar por el primer reto' : siguiente ? `Continuar: ${siguiente.titulo}` : 'Repasar desde el principio';
    $('#empezar').dataset.destino = (siguiente || Retos.lista[0]).id;
    $$('[data-resumen]').forEach((el) => {
      const lista = Retos.delModulo(Number(el.dataset.resumen));
      el.textContent = `${lista.filter((r) => hecho(r.id)).length} de ${lista.length} retos`;
    });
  }

  /**
   * El índice es, a su vez, un grafo de Git: cada módulo es un commit, GitHub y
   * GitLab son dos ramas paralelas que se fusionan en «Git avanzado».
   */
  function pintarRiel() {
    const items = $$('#indice > li');
    const riel = $('#riel');
    if (!items.length || !items[0].offsetHeight) return;
    const arriba = $('#indice').offsetTop;
    const y = (n) => items[n].offsetTop - arriba + items[n].offsetHeight / 2;
    const X = [15, 35];
    const columna = (n) => (n === 8 ? 1 : 0);
    const modulos = MODULOS.map((_, i) => i + 1);
    const cerrado = (n) => Retos.delModulo(n).every((r) => hecho(r.id));
    const arista = (a, b, d) => `<path class="riel-linea${cerrado(a) ? ' hecha' : ''}${columna(a) || columna(b) ? ' rama' : ''}" d="${d || `M${X[0]} ${y(a)}V${y(b)}`}"/>`;
    const lineas = [1, 2, 3, 4, 5, 6].map((n) => arista(n, n + 1));
    lineas.push(arista(7, 9), arista(6, 8, `M${X[0]} ${y(6)}C${X[0]} ${y(6) + 34} ${X[1]} ${y(7) - 22} ${X[1]} ${y(7) + 8}V${y(8)}`), arista(8, 9, `M${X[1]} ${y(8)}C${X[1]} ${y(8) + 30} ${X[0]} ${y(9) - 30} ${X[0]} ${y(9)}`));
    const puntos = modulos.map((n) => {
      const lista = Retos.delModulo(n);
      const parte = lista.filter((r) => hecho(r.id)).length / lista.length;
      const [cx, cy] = [X[columna(n)], y(n)];
      const largo = 2 * Math.PI * 8;
      return `<circle class="riel-punto${parte === 1 ? ' lleno' : ''}" cx="${cx}" cy="${cy}" r="8"/>${parte > 0 && parte < 1 ? `<circle class="riel-parte" cx="${cx}" cy="${cy}" r="8" stroke-dasharray="${largo * parte} ${largo}" transform="rotate(-90 ${cx} ${cy})"/>` : ''}${parte === 1 ? `<path class="riel-visto" d="M${cx - 3.5} ${cy}l2.5 2.8 4.5-5.2"/>` : ''}`;
    });
    riel.setAttribute('height', $('#indice').offsetHeight);
    riel.innerHTML = lineas.join('') + puntos.join('');
  }

  /* ---------- Navegación entre vistas ---------- */

  let vistaActual = null;
  let panelPendiente = null; // panel que debe quedar a la vista tras navegar

  function irAModulo(n, panel) {
    if (vistaActual === `m${n}`) return mostrarPanel(panel);
    panelPendiente = panel;
    location.hash = `#/m${n}`;
    return undefined;
  }

  function navegar() {
    const [, pedida = 'inicio', seccion] = location.hash.match(/^#\/([\w]+)(?:\/([\w-]+))?/) || [];
    const vista = $(`[data-vista="${pedida}"]`) ? pedida : 'inicio';
    const cambia = vista !== vistaActual;
    vistaActual = vista;
    $$('[data-vista]').forEach((v) => (v.hidden = v.dataset.vista !== vista));
    $$('#indice a, .enlace-vista').forEach((a) => {
      if (a.getAttribute('href') === `#/${vista}`) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    document.body.dataset.modo = vista === 'chuleta' ? 'chuleta' : 'curso';
    const titulo = $(`[data-vista="${vista}"] h1`).textContent;
    document.title = vista === 'inicio' ? 'Manual Git: aprende Git, GitHub y GitLab practicando' : `${titulo} | Manual Git`;
    cerrarMenu();
    if (cambia) {
      $('#contenido').scrollTop = 0;
      window.scrollTo(0, 0);
      // Al abrir un módulo, el laboratorio ofrece su primer reto pendiente.
      const n = Number((vista.match(/^m(\d)$/) || [])[1]);
      if (n && (!actual || actual.reto.modulo !== n)) {
        const lista = Retos.delModulo(n);
        cargarReto((lista.find((r) => !hecho(r.id)) || lista[0]).id);
      }
      mostrarPanel(panelPendiente || 'teoria');
      panelPendiente = null;
    }
    if (seccion) document.getElementById(seccion)?.scrollIntoView({ block: 'start' });
  }

  /** En pantallas estrechas solo se ve un panel a la vez. */
  function mostrarPanel(cual) {
    document.body.dataset.panel = cual;
    $$('#conmutador button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.panel === cual)));
    if (cual === 'practica' && actual && !actual.reto.visual) Grafo.pintarPanel($('#panel'), actual.sim, actual.memoria);
  }

  const cerrarMenu = () => {
    document.body.classList.remove('menu-abierto');
    $('#abrir-menu').setAttribute('aria-expanded', 'false');
  };

  /* ---------- Tema ---------- */

  function aplicarTema() {
    document.documentElement.dataset.tema = datos.tema;
    $$('.cambiar-tema').forEach((b) => (b.textContent = datos.tema === 'oscuro' ? 'Tema claro' : 'Tema oscuro'));
    $('meta[name="theme-color"]').content = datos.tema === 'oscuro' ? '#141824' : '#eef0f6';
  }

  /* ---------- Avisos ---------- */

  let temporizador = null;
  function avisar(titulo, texto, boton) {
    const caja = $('#aviso');
    caja.innerHTML = `<div><strong>${escaparHtml(titulo)}</strong><span>${escaparHtml(texto)}</span></div>`;
    if (boton) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'boton primario';
      b.textContent = boton.texto;
      b.onclick = () => {
        caja.classList.remove('visible');
        boton.accion();
      };
      caja.append(b);
    }
    caja.classList.add('visible');
    clearTimeout(temporizador);
    temporizador = setTimeout(() => caja.classList.remove('visible'), boton ? 9000 : 2200);
  }

  async function copiar(texto) {
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      // Con file:// el portapapeles moderno puede no estar disponible.
      const t = document.createElement('textarea');
      t.value = texto;
      t.style.position = 'fixed';
      t.style.opacity = '0';
      document.body.append(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    avisar('Copiado', texto.split('\n')[0]);
  }

  /* ---------- Mejoras sobre el contenido escrito en el HTML ---------- */

  /** Resaltado ligero: comentarios, cadenas, opciones y claves YAML. */
  function colorear(codigo) {
    const yaml = codigo.dataset.lenguaje === 'yaml';
    codigo.innerHTML = codigo.textContent
      .split('\n')
      .map((l) => {
        const corte = l.search(/(^|\s)#(?!\d)/);
        const [cuerpo, nota] = corte >= 0 ? [l.slice(0, corte), l.slice(corte)] : [l, ''];
        const re = yaml ? /(^\s*(?:- )?[\w./-]+(?=:(?:\s|$)))|("[^"]*"|'[^']*')/g : /(^\s*git [\w-]+)|("[^"]*"|'[^']*')|((?<=\s)--?[a-zA-Z][\w-]*)/g;
        let html = '';
        let ultimo = 0;
        for (const m of cuerpo.matchAll(re)) {
          html += escaparHtml(cuerpo.slice(ultimo, m.index)) + `<span class="${m[1] ? 'c-clave' : m[2] ? 'c-cadena' : 'c-opcion'}">${escaparHtml(m[0])}</span>`;
          ultimo = m.index + m[0].length;
        }
        return html + escaparHtml(cuerpo.slice(ultimo)) + (nota ? `<span class="c-nota">${escaparHtml(nota)}</span>` : '');
      })
      .join('\n');
  }

  function enriquecer() {
    $$('#contenido pre > code').forEach((c) => {
      const texto = c.textContent;
      colorear(c);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'copiar';
      b.textContent = 'Copiar';
      b.dataset.copiar = texto;
      c.parentElement.append(b);
      c.parentElement.tabIndex = 0;
    });
    $$('[data-grafo]').forEach((f) => (f.innerHTML = Grafo.estatico(f.dataset.grafo)));
    // Índice de apartados al principio de cada módulo.
    $$('.modulo').forEach((m) => {
      const enlaces = $$('section[id]', m).map((s) => `<li><a href="#/${m.dataset.vista}/${s.id}">${$('h2', s).innerHTML}</a></li>`);
      $('.apartados', m).innerHTML = `<ul>${enlaces.join('')}</ul>`;
    });
    $('#elegir-reto').innerHTML =
      `<option value="libre">Modo libre</option>` +
      MODULOS.map((nombre, i) => `<optgroup label="${i + 1}. ${nombre}">${Retos.delModulo(i + 1).map((r) => `<option value="${r.id}">${escaparHtml(r.titulo)}</option>`).join('')}</optgroup>`).join('');
  }

  /* ---------- Arranque ---------- */

  function iniciar() {
    enriquecer();
    aplicarTema();
    Chuleta.iniciar();
    Terminal.iniciar((sesion) => {
      Grafo.pintarPanel($('#panel'), sesion.sim, sesion.memoria);
      detalleCommit(null);
      pintarReto();
    });

    $('#elegir-reto').addEventListener('change', (e) => {
      const r = Retos.porId(e.target.value);
      cargarReto(r.id);
      if (r.modulo) irAModulo(r.modulo, 'practica');
    });
    $('#ver-pista').addEventListener('click', () => {
      actual.pistas++;
      pintarReto();
    });
    $('#reiniciar').addEventListener('click', () => {
      cargarReto(actual.reto.id, { reiniciar: true });
      avisar('Entorno reiniciado', actual.reto.titulo);
    });
    $('#siguiente').addEventListener('click', avanzar);
    $('#empezar').addEventListener('click', (e) => {
      const r = Retos.porId(e.currentTarget.dataset.destino);
      cargarReto(r.id);
      irAModulo(r.modulo, 'teoria');
    });
    $('#borrar-progreso').addEventListener('click', () => {
      if (!window.confirm('Se borrarán todos los retos superados en este navegador. ¿Continuar?')) return;
      datos.completados = {};
      guardar();
      sesiones.clear();
      cargarReto(actual.reto.id, { reiniciar: true });
      pintarProgreso();
    });

    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-reto], [data-copiar], .cambiar-tema, #conmutador button, [data-commit]');
      if (!el) return;
      if (el.dataset.reto) {
        cargarReto(el.dataset.reto);
        mostrarPanel('practica');
        if (!actual.reto.visual && matchMedia('(min-width: 1181px)').matches) $('#orden').focus({ preventScroll: true });
      } else if (el.dataset.copiar) copiar(el.dataset.copiar);
      else if (el.classList.contains('cambiar-tema')) {
        datos.tema = datos.tema === 'oscuro' ? 'claro' : 'oscuro';
        guardar();
        aplicarTema();
      } else if (el.dataset.panel) mostrarPanel(el.dataset.panel);
      else if (el.dataset.commit) Terminal.insertar(actual.sim.corto(el.dataset.commit));
    });
    // Los nodos del grafo también responden al teclado y muestran su detalle.
    const panel = $('#panel');
    panel.addEventListener('keydown', (e) => {
      const id = e.target.closest?.('[data-commit]')?.dataset.commit;
      if (id && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        Terminal.insertar(actual.sim.corto(id));
      }
    });
    for (const tipo of ['mouseover', 'focusin']) panel.addEventListener(tipo, (e) => detalleCommit(e.target.closest?.('[data-commit]')?.dataset.commit || null));

    $('#abrir-menu').addEventListener('click', () => {
      const abierto = document.body.classList.toggle('menu-abierto');
      $('#abrir-menu').setAttribute('aria-expanded', String(abierto));
      if (abierto) {
        pintarRiel();
        $('#lateral a').focus();
      }
    });
    $('#velo').addEventListener('click', cerrarMenu);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.body.classList.contains('menu-abierto')) {
        cerrarMenu();
        $('#abrir-menu').focus();
      }
      // «/» lleva al buscador de la chuleta, salvo si se está escribiendo.
      if (e.key === '/' && vistaActual === 'chuleta' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
        e.preventDefault();
        $('#buscador').focus();
      }
    });

    const guardado = datos.reto && Retos.porId(datos.reto);
    cargarReto(guardado ? guardado.id : 'libre');
    navegar();
    pintarProgreso();
    window.addEventListener('hashchange', navegar);
    window.addEventListener('resize', pintarRiel);
    if (document.fonts) document.fonts.ready.then(pintarRiel);
  }

  return { iniciar };
})();

if (typeof document !== 'undefined') App.iniciar();
