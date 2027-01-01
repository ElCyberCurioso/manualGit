<div align="center">

# Manual Git

### Aprende Git ejecutando Git

Curso interactivo y gratuito de **Git, GitHub y GitLab** en español.<br>
Escribes órdenes reales en una consola simulada y ves moverse los commits al instante.

[![Demo en vivo](https://img.shields.io/badge/demo-en_vivo-78aefc?style=for-the-badge)](https://elcybercurioso.github.io/manualGit/)
![50 retos](https://img.shields.io/badge/retos-50-62d196?style=for-the-badge)
![9 módulos](https://img.shields.io/badge/módulos-9-f5b04f?style=for-the-badge)
![Sin instalación](https://img.shields.io/badge/instalación-ninguna-b893f5?style=for-the-badge)

**[▶ Empezar ahora](https://elcybercurioso.github.io/manualGit/)** · [Qué aprenderás](#qué-aprenderás) · [Funcionalidades](#funcionalidades) · [Preguntas frecuentes](#preguntas-frecuentes)

<a href="https://elcybercurioso.github.io/manualGit/">
  <img src="docs/capturas/inicio.webp" alt="Pantalla de inicio de Manual Git: índice del curso a la izquierda, teoría en el centro y, a la derecha, el diagrama de commits con la consola" width="100%">
</a>

</div>

## ¿Por qué Manual Git?

Git se entiende cuando se usa, pero practicar en un proyecto de verdad da miedo: un `reset --hard` a destiempo y adiós a la tarde. Manual Git te da un repositorio de pruebas donde equivocarse no cuesta nada.

- **Practicas desde el primer minuto.** Casi todos los temas terminan en un reto que resuelves tú, la mayoría escribiendo órdenes en la consola.
- **Ves lo que ocurre.** El diagrama se redibuja con cada orden: archivos que cambian de zona, ramas que avanzan, commits que se quedan huérfanos.
- **No puedes romper nada.** Todo es simulado. Si te lías, reinicias el entorno y vuelves a empezar.
- **Sin barreras.** No hay que instalar nada ni crear una cuenta. Abres la página y empiezas.

## Funcionalidades

### Una consola que se comporta como Git

Más de 35 subcomandos de Git, desde `add` y `commit` hasta `rebase -i`, `bisect`, `worktree` o `submodule`. Con historial, autocompletado con <kbd>Tab</kbd> y mensajes en español. Cada reto comprueba tus objetivos mientras trabajas y te avisa al superarlo.

<img src="docs/capturas/consola.webp" alt="Reto «Fusión a tres bandas» superado: los tres objetivos marcados, el diagrama con el commit de fusión y la salida de git log --graph" width="100%">

### Conflictos de verdad, resueltos por ti

Provoca un conflicto, abre el archivo en el editor integrado, decide qué se queda y termina la fusión. Si te atascas, tienes pistas progresivas y, en los retos de consola, la solución completa al final.

<img src="docs/capturas/conflicto.webp" alt="Editor integrado con los marcadores de conflicto de titulo.txt y el diagrama con la fusión en curso" width="100%">

### GitHub y GitLab, también en la práctica

Git es solo la mitad del trabajo en equipo. Estos simuladores cubren la otra mitad:

| Revisa un pull request | Lleva un merge request hasta el final |
| :---: | :---: |
| <img src="docs/capturas/pull-request.webp" alt="Simulador de pull request con un comentario sobre la línea que contiene el error"> | <img src="docs/capturas/merge-request.webp" alt="Simulador de merge request en borrador, con un hilo abierto y una Review App desplegada"> |
| Encuentra el fallo, coméntalo, resuelve el conflicto, aprueba y fusiona. | Prueba la Review App, cierra el hilo y activa la fusión automática. |

**Repara pipelines de CI/CD.** Corrige un workflow de GitHub Actions y un `.gitlab-ci.yml`. El validador señala la línea y el motivo de cada error, y después ves ejecutarse los jobs.

<img src="docs/capturas/pipeline.webp" alt="Editor de .gitlab-ci.yml con tres errores de validación señalados por línea" width="100%">

### Una chuleta que entiende lo que buscas

98 entradas con búsqueda en tiempo real. Busca por orden (`stash`) o por intención («deshacer», «subir»), y copia la que necesites con un clic. Útil también cuando ya has terminado el curso: [ábrela directamente](https://elcybercurioso.github.io/manualGit/#/chuleta).

<img src="docs/capturas/chuleta.webp" alt="Chuleta rápida filtrada por la palabra «deshacer», con 10 de 98 entradas" width="100%">

### A tu gusto y en cualquier pantalla

Tema oscuro o claro, y un diseño que en el móvil alterna entre teoría y práctica. También se puede manejar con el teclado.

<img src="docs/capturas/tema-claro.webp" alt="Módulo «Historial y rescate» en tema claro, con dos commits perdidos dibujados en gris" width="100%">

<div align="center">
  <img src="docs/capturas/movil-teoria.webp" alt="Vista de teoría en el móvil" width="32%">
  &nbsp;&nbsp;&nbsp;
  <img src="docs/capturas/movil-practica.webp" alt="Vista de práctica en el móvil, con el diagrama y la consola" width="32%">
</div>

## Qué aprenderás

Nueve módulos, de cero a avanzado. Puedes seguirlos en orden o saltar al que te interese.

| | Módulo | Contenido | Retos |
| :---: | --- | --- | :---: |
| 1 | [Fundamentos](https://elcybercurioso.github.io/manualGit/#/m1) | Control de versiones, las cuatro zonas de Git, commits, ramas y HEAD | 3 |
| 2 | [Git esencial](https://elcybercurioso.github.io/manualGit/#/m2) | `status`, `add`, `commit`, `diff`, `restore`, `.gitignore` y el historial | 7 |
| 3 | [Ramas y fusión](https://elcybercurioso.github.io/manualGit/#/m3) | `merge`, conflictos, `rebase`, `cherry-pick`, `stash` y etiquetas | 9 |
| 4 | [Historial y rescate](https://elcybercurioso.github.io/manualGit/#/m4) | `reset`, `reflog`, `revert`, `bisect` y `blame` | 6 |
| 5 | [Trabajo con remotos](https://elcybercurioso.github.io/manualGit/#/m5) | `clone`, `push`, `fetch`, `pull` y `--force-with-lease` | 5 |
| 6 | [Flujos de trabajo](https://elcybercurioso.github.io/manualGit/#/m6) | GitHub Flow, Git Flow, GitLab Flow y Trunk-Based Development | 5 |
| 7 | [Ecosistema GitHub](https://elcybercurioso.github.io/manualGit/#/m7) | Pull requests, ramas protegidas, CODEOWNERS, Actions, Pages y seguridad | 6 |
| 8 | [Ecosistema GitLab](https://elcybercurioso.github.io/manualGit/#/m8) | Merge requests, CI/CD, Container Registry, entornos y Review Apps | 3 |
| 9 | [Git avanzado](https://elcybercurioso.github.io/manualGit/#/m9) | Submódulos, worktrees, hooks, LFS, firmas y Conventional Commits | 6 |

¿Prefieres ir por libre? El **modo libre** te deja un repositorio con dos ramas y un remoto para probar lo que quieras.

## ¿Para quién es?

- **Si empiezas de cero**, para entender qué pasa al escribir `git add` y perderle el miedo a la consola.
- **Si ya usas Git a diario**, para dominar `rebase`, `reflog` o `bisect` sin arriesgar el proyecto del trabajo.
- **Si das clase o incorporas a gente al equipo**, para compartir un enlace y que todos practiquen sin preparar nada.

## Empieza en un minuto

**En línea:** entra en **[elcybercurioso.github.io/manualGit](https://elcybercurioso.github.io/manualGit/)** y pulsa «Empezar por el primer reto».

**En tu equipo:** descarga el proyecto y abre `index.html` con doble clic. No hace falta servidor ni compilación.

```bash
git clone https://github.com/ElCyberCurioso/manualGit.git
```

### Atajos útiles

| Tecla | Qué hace |
| --- | --- |
| <kbd>Tab</kbd> | Completa órdenes, ramas, opciones y archivos |
| <kbd>↑</kbd> <kbd>↓</kbd> | Recorre las órdenes anteriores |
| <kbd>Ctrl</kbd> + <kbd>L</kbd> | Limpia la consola |
| <kbd>Ctrl</kbd> + <kbd>C</kbd> | Descarta la línea actual |
| <kbd>Ctrl</kbd> + <kbd>S</kbd> / <kbd>Esc</kbd> | En el editor: guarda y cierra / cancela |
| <kbd>/</kbd> | En la chuleta: salta al buscador |

Y un truco: pulsa cualquier commit del diagrama para insertar su hash en la consola.

## Preguntas frecuentes

<details>
<summary><strong>¿Necesito tener Git instalado?</strong></summary>

No. La consola es un simulador escrito en JavaScript que funciona dentro del navegador.
</details>

<details>
<summary><strong>¿Puede afectar a mis archivos o a mis repositorios?</strong></summary>

No. El simulador trabaja con un sistema de archivos en memoria. No lee ni modifica nada de tu equipo, y los remotos de los retos tampoco existen fuera de la página.
</details>

<details>
<summary><strong>¿Se guarda mi progreso?</strong></summary>

Sí, en el propio navegador. Por eso no pasa de un dispositivo a otro y se pierde si borras los datos del sitio. Puedes ponerlo a cero con «Borrar progreso».
</details>

<details>
<summary><strong>¿Qué pasa con mis datos?</strong></summary>

No hay registro, y lo que escribes en la consola no sale de tu navegador. El único recurso externo que carga la página es la tipografía, desde Google Fonts.
</details>

<details>
<summary><strong>¿Funciona sin conexión?</strong></summary>

Sí, si descargas el proyecto. Sin internet se usan las fuentes del sistema y todo lo demás funciona igual.
</details>

<details>
<summary><strong>¿Es igual que el Git real?</strong></summary>

Reproduce los subcomandos y opciones que se usan en el curso, no todo Git. Escribe `help` en la consola para ver las órdenes disponibles, o `git help <orden>` para las formas que admite cada una.
</details>

## Por dentro

HTML, CSS y JavaScript sin dependencias ni compilación: tres archivos que se pueden publicar en cualquier alojamiento estático.

| Archivo | Contenido |
| --- | --- |
| `index.html` | Estructura de la página y teoría de los nueve módulos |
| `styles.css` | Diseño, temas claro y oscuro, y adaptación a móvil |
| `app.js` | Simulador de Git, retos, diagrama, consola y chuleta |

## Ayúdanos a mejorarlo

¿Has encontrado un fallo o echas de menos un reto? [Abre un issue](https://github.com/ElCyberCurioso/manualGit/issues) y cuéntanoslo. Si te ha servido, una ⭐ ayuda a que otras personas lo encuentren.

## Licencia

Manual Git se distribuye bajo la [licencia MIT](LICENSE): puedes usarlo, modificarlo y compartirlo, también con fines comerciales, siempre que conserves el aviso de copyright.

<div align="center">
<br>

**[▶ Haz tu primer commit](https://elcybercurioso.github.io/manualGit/)**

</div>
