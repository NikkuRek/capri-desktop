# 🦾 Capri Desktop — Manual de Usuario y Guía de Capacidades

**Capri Desktop** es una compañera de escritorio inteligente para Linux (diseñada y optimizada para **Niri Wayland** y **CachyOS/Arch**). Basada en el personaje de *Cyberpunk: Edgerunners*, Capri vive en tu escritorio como un constructo digital dinámico con animaciones en WebGL, soporte para múltiples monitores, integración con asistentes de código (**Google Antigravity** / **Claude Code**) y capacidades completas de ejecución de aplicaciones y comandos de terminal.

---

## 📑 Tabla de Contenidos

1. [Modos de Visualización y Ventana](#1-modos-de-visualización-y-ventana)
2. [Atajos de Teclado Globales (Niri Wayland)](#2-atajos-de-teclado-globales-niri-wayland)
3. [Interacción Física con el Avatar](#3-interacción-física-con-el-avatar)
4. [ChatBot Inteligente y Comandos](#4-chatbot-inteligente-y-comandos)
   - [Apertura de Aplicaciones y Juegos](#apertura-de-aplicaciones-y-juegos)
   - [Búsqueda Rápida de Archivos y Capturas (`fd` + `grim`)](#búsqueda-rápida-de-archivos-y-capturas-fd--grim)
   - [Cuidado y Mantenimiento Interactivo del PC (`care.js` + `upkeep.js`)](#cuidado-y-mantenimiento-interactivo-del-pc-carejs--upkeepjs)
   - [Control de Audio, Dispositivos y Grabación (`devices.js`)](#control-de-audio-dispositivos-y-grabación-devicesjs)
   - [Gestión de Ventanas en Niri, Setups y Modo Juego (`setups.js`)](#gestión-de-ventanas-en-niri-setups-y-modo-juego-setupsjs)
   - [Generador de Documentos de Tareas (`tasks.js`)](#generador-de-documentos-de-tareas-tasksjs)
   - [Apertura de Páginas Web (en Chrome y/o Brave)](#apertura-de-páginas-web-en-chrome-yo-brave)
   - [Ejecución de Comandos en Terminal](#ejecución-de-comandos-en-terminal)
   - [Recordatorios, Temporizadores y Pausas de Salud](#recordatorios-temporizadores-y-pausas-de-salud)
   - [Control del Sistema](#control-del-sistema)
5. [Reconocimiento de Voz Local (`sherpa-onnx` Whisper) y Wake Word](#5-reconocimiento-de-voz-y-modo-manos-libres-wake-word-capri)
6. [Modelos de IA (Ollama Local, Ollama Cloud, Gemini y Tool Calling)](#6-modelos-de-ia-ollama-local--google-gemini)
7. [Integración con IDE (Antigravity & Claude Code)](#7-integración-con-ide-antigravity--claude-code)
8. [Soporte Multi-Monitor, Niri y Recuperación tras Suspensión](#8-soporte-multi-monitor-y-niri)
9. [Configuración y Personalización](#9-configuración-y-personalización)

---

## 1. Modos de Visualización y Ventana

Capri dispone de tres modos de ventana diseñados para adaptarse a tu flujo de trabajo sin bloquear tus aplicaciones de fondo:

| Modo | Dimensiones | Comportamiento | Clics en el fondo |
| :--- | :--- | :--- | :--- |
| **Modo Compacto (Widget)** | `376x556` px *(expande a `520x520` al hablar)* | Capri permanece en su esquina inferior izquierda en una caja ajustada a su silueta. Si habla o abres el chat, la caja se auto-expande suavemente y vuelve a contraerse al terminar. | **100% libre**: Fuera de la pequeña caja, todo el monitor es directamente clickeable. |
| **Modo Biochip** | `76x96` px | Capri se pliega dentro de su biochip en la esquina inferior izquierda. Ideal para máxima concentración. | **100% libre**: Ocupa un área minúscula en la esquina; un clic sobre el chip la hace volver. |
| **Modo Pantalla Completa (Overlay)** | Resolución completa del monitor | Capri deambula libremente, camina por la pantalla, se sienta sobre las ventanas que tienes abiertas y salta entre monitores. | Transparente visualmente con interactividad centrada en Capri. |

---

## 2. Atajos de Teclado Globales (Niri Wayland)

Configurados en `~/.config/niri/cfg/keybinds.kdl` y sincronizados mediante el puente HTTP local:

* <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>M</kbd> — **Reconocimiento y Comandos por Voz**: Activa el micrófono y escucha tus órdenes habladas en tiempo real.
* <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>C</kbd> — **Alternar Modo Biochip**: Pliega a Capri en su chip en la esquina o la hace salir.
* <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>V</kbd> — **Alternar Modo Ventana Compacta**: Cambia entre el widget compacto (`376x556`) y el modo pantalla completa.
* <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>T</kbd> — **Teletransporte**: Mueve a Capri instantáneamente a una nueva posición mediante un portal glitch.
* <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>P</kbd> — **Poseer Ventana**: Capri busca una ventana activa y se sienta en su marco superior.
* <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>S</kbd> — **Secuencia del Satélite**: Capri mira al cielo y activa la animación del satélite de Night City.
* <kbd>Mod</kbd> + <kbd>Shift</kbd> + <kbd>C</kbd> — **Iniciar Capri Desktop**.
* <kbd>Mod</kbd> + <kbd>Alt</kbd> + <kbd>C</kbd> — **Cerrar Capri Desktop** (`pkill`).

---

## 3. Interacción Física con el Avatar

El renderizador WebGL de Capri responde a eventos directos del puntero del ratón:

* **Clic Izquierdo en el Avatar**:
  - Consulta su estado de ánimo y pensamientos actuales.
  - Incrementa los puntos de vínculo (*bond*).
* **Clic Derecho en el Avatar**:
  - Abre el menú contextual (Bandeja / Ajustes) con opciones de animaciones, idioma, modelo de IA, sonido y comandos rápidos.
* **Arrastrar y Lanzar (Física de inercia)**:
  - Haz clic y mantén presionado sobre Capri para levantarla.
  - Si mueves el ratón rápido y la sueltas, saldrá despedida en esa dirección con efectos de glitch y gravedad, quejándose o riéndose según su estado de ánimo.
* **Acariciar la Melena (*Petting*)**:
  - Mueve el puntero suavemente de un lado a otro sobre su pelo/cabeza (sin presionar ningún botón). Capri se inclinará, ronroneará y emitirá destellos de energía.
* **Máscara Dormida (*Doze / Sleep*)**:
  - Tras un tiempo de inactividad, su cuerpo se desintegra y queda flotando su máscara cibernética. Si pasas el ratón cerca, abrirá un ojo o despertará.
* **Clic en el Biochip**:
  - En modo biochip, un simple clic en el icono de la esquina la desdobla y la materializa de inmediato.

---

## 4. ChatBot Inteligente y Comandos

Haz clic sobre Capri o abre su panel para conversar con ella. Capri puede responder en personaje y realizar acciones reales en tu sistema Linux:

### Apertura de Aplicaciones y Juegos
Capri busca automáticamente entre los accesos `.desktop` del sistema, paquetes Flatpak, juegos de Steam y comandos configurados:

* *"Abre Chrome"* o *"Abre Google Chrome"* $\rightarrow$ Lanza Google Chrome vía Flatpak.
* *"Abre Brave"* $\rightarrow$ Lanza el navegador Brave.
* *"Abre Dolphin"* o *"Abre archivos"* $\rightarrow$ Abre el explorador de archivos Dolphin.
* *"Abre la terminal"* o *"Abre Kitty"* $\rightarrow$ Lanza la terminal Kitty.
* *"Abre Balatro"*, *"Abre Brawlhalla"*, *"Abre Hollow Knight"* $\rightarrow$ Lanza el juego correspondiente en Steam.
* *"Juega a <nombre> en Roblox"* $\rightarrow$ Busca el juego en Roblox y lanza la aplicación o su página directa.

### Búsqueda Rápida de Archivos y Capturas (`fd` + `grim`)
Capri busca archivos instantáneamente en tus carpetas de usuario utilizando **`fd`** en CachyOS (excluyendo ruido como `node_modules`, `.git` o `.cache`) y captura la pantalla de forma nativa en Wayland con **`grim`**:

* *"Busca mi CV"* o *"Encuentra el archivo presupuesto"* $\rightarrow$ Muestra los archivos más recientes con botones para **Abrir** o **Ver en carpeta** (Dolphin).
* *"Busca mis PDFs y abre la carpeta"* $\rightarrow$ Filtra por extensión (`.pdf`, imágenes, vídeos, documentos) y abre su ubicación.
* *"Haz una captura de pantalla"* / *"Screenshot"* $\rightarrow$ Oculta temporalmente a Capri, captura el monitor con `grim` sin pedir confirmación del portal de PipeWire y guarda el PNG en `~/Pictures/Screenshots/`.
* *"Recorta un área"* / *"Snip"* $\rightarrow$ Lanza `grim -g "$(slurp)" - | wl-copy` para copiar un recorte interactivo directo a tu portapapeles de Wayland.

### Cuidado y Mantenimiento Interactivo del PC (`care.js` + `upkeep.js`)
Todas estas consultas se ejecutan **al instante y sin depender de la IA** (funcionan incluso sin conexión a internet). Cualquier acción que cierre procesos, borre archivos o modifique el sistema muestra primero **botones de confirmación** en el chat:

* **¿Por qué va lento mi PC? (`heavy`)**:
  - *"¿Por qué va lento mi PC?"* / *"¿Qué está consumiendo RAM o CPU?"* $\rightarrow$ Cruza `ps` con `niri msg --json windows`, muestra las 3 aplicaciones que más pesan y ofrece un botón para cerrar cada una.
* **Liberar espacio (`space`, `clean`, `trash`)**:
  - *"Libera espacio"* / *"Limpia mi PC"* / *"Vacía la papelera"* $\rightarrow$ Calcula el tamaño de archivos temporales antiguos (`/tmp` y `~/.cache` seguros), el contenido de tu papelera XDG (`~/.local/share/Trash`) y tus 3 descargas más grandes (>100 MB), permitiendo limpiarlos o enviarlos a la papelera con un clic.
* **Aplicaciones al inicio (`startup`, `setStartup`)**:
  - *"¿Qué se inicia al arrancar?"* / *"Desactiva X del inicio"* $\rightarrow$ Lista las aplicaciones activas tanto en `~/.config/autostart/*.desktop` como los comandos `spawn-at-startup` de `~/.config/niri/config.kdl`, con botones para desactivarlas o reactivarlas.
* **Actualizaciones de paquetes (`updates`, `updateAll`)**:
  - *"Actualiza mis aplicaciones"* / *"¿Hay actualizaciones?"* $\rightarrow$ Consulta **`checkupdates`** (repositorios oficiales sin `sudo`), **`paru -Qua`** (AUR) y **`flatpak`**, y muestra un botón para actualizar todo (actualiza Flatpaks en segundo plano y abre tu terminal con `paru -Syu` mostrando el progreso en el ticker).
* **Archivos duplicados (`duplicates`, `trashDuplicates`)**:
  - *"Busca fotos duplicadas"* / *"Busca duplicados en mis descargas"* $\rightarrow$ Compara archivos por tamaño y hash SHA-1 (en fotos, vídeos, descargas, documentos o escritorio) y ofrece enviar todas las copias repetidas a la papelera conservando siempre el archivo original más antiguo.
* **Diagnóstico de Internet (`internet`)**:
  - *"Internet no funciona"* / *"Estoy sin conexión"* $\rightarrow$ Verifica paso a paso tu IP local, el ping a tu router (`ip route`), salida TCP (`1.1.1.1`), resolución DNS (vaciando la caché con `resolvectl flush-caches` si falla) y portales cautivos.

### Control de Audio, Dispositivos y Grabación (`devices.js`)
Control nativo sobre PipeWire/PulseAudio, NetworkManager, BlueZ, UDisks2 y Wayland:

* **Salidas de Audio (`pactl`)**:
  - *"Pon el sonido en mis auriculares"* / *"Cambia el sonido a los altavoces"* / *"Salidas de audio"* $\rightarrow$ Detecta tus dispositivos reales en PipeWire, cambia el sink por defecto y mueve al vuelo las aplicaciones que estén reproduciendo audio.
* **Micrófono (`wpctl`)**:
  - *"Silencia mi micrófono"* / *"Activa mi micrófono"* $\rightarrow$ Silencia o reactiva `@DEFAULT_AUDIO_SOURCE@`.
* **Wi-Fi y Bluetooth (`nmcli` / `bluetoothctl`)**:
  - *"Apaga el Wi-Fi"* / *"Enciende el Bluetooth"* $\rightarrow$ Activa o desactiva la radio correspondiente en tiempo real.
* **Memorias USB (`lsblk` + `gio` / `udisksctl`)**:
  - *"Expulsa mi USB"* / *"Desmonta sdb1"* $\rightarrow$ Lista las memorias USB montadas y las desmonta de forma segura sin requerir `sudo`, avisándote si algún programa tiene archivos abiertos en ellas.
* **Brillo de pantalla (`/sys/class/backlight`)**:
  - *"Baja el brillo"* / *"Pon el brillo al 60%"* $\rightarrow$ Ajusta el brillo en pantallas integradas (`eDP-1`).
* **Grabación de Pantalla en Wayland (`wf-recorder`)**:
  - *"Graba mi pantalla"* / *"Detén la grabación"* / *"Haz un clip"* $\rightarrow$ Inicia o detiene la grabación en `~/Videos/Captures/` usando `wf-recorder`.

### Gestión de Ventanas en Niri, Setups y Modo Juego (`setups.js`)
Adaptado específicamente al compositor de columnas deslizables (*scrollable tiling*) **Niri**:

* **Dividir pantalla lado a lado (`arrange`)**:
  - *"Pon Ferdium a la izquierda y Chrome a la derecha"* $\rightarrow$ Enfoca ambas ventanas en Niri, ajusta sus columnas al `50%` (`set-column-width 50%`), las coloca en las columnas 1 y 2 y las centra en pantalla (`center-visible-columns`).
* **Despejar / Mostrar vista general (`tidy`)**:
  - *"Despeja mis ventanas"* / *"Restaura mis ventanas"* $\rightarrow$ Abre o cierra el Overview nativo de Niri (`open-overview` / `close-overview`).
* **Mover aplicaciones entre pantallas (`toScreen`)**:
  - *"Mueve Chrome a la otra pantalla"* / *"Pasa Discord al monitor 2"* $\rightarrow$ Mueve la columna completa al monitor indicado (`move-column-to-monitor`).
* **Recuperar / Centrar ventanas (`rescue`)**:
  - *"Perdí una ventana"* $\rightarrow$ Devuelve ventanas flotantes al layout de columnas y centra la columna activa en Niri (`center-column`).
* **Guardar y lanzar Setups (`remember`, `launchSetup`, `setups`)**:
  - *"Guarda mi setup de trabajo"* / *"Guarda mi setup de gaming"* $\rightarrow$ Memoriza todas las aplicaciones abiertas en Niri, su monitor, número de workspace, índice de columna, ancho de columna y nivel de volumen.
  - *"Lanza mi setup de trabajo"* / *"¿Cuáles son mis setups?"* $\rightarrow$ Abre las aplicaciones que no estén en ejecución y coloca cada ventana en su monitor, workspace y columna correspondientes.
* **Modo Juego (`gameMode`, `setGameClose`)**:
  - *"En modo juego, cierra Chrome y Ferdium"* $\rightarrow$ Configura qué aplicaciones pesadas cerrar al jugar.
  - *"Modo juego"* $\rightarrow$ Cambia el perfil de energía de CachyOS a **`performance`** (`powerprofilesctl set performance`), cierra las apps configuradas y pliega a Capri en su biochip.
  - *"Sal del modo juego"* / *"Fin del modo juego"* $\rightarrow$ Restaura el perfil de energía anterior (`balanced`), vuelve a abrir las aplicaciones que había cerrado y despliega a Capri.

### Generador de Documentos de Tareas (`tasks.js`)
* *"Genera un archivo de tareas para el proyecto X: ..."* $\rightarrow$ Crea automáticamente un documento estructurado en Markdown (`TAREAS-*.md`) dentro de la carpeta del proyecto correspondiente en `/run/media/nikkurek/FILES/dev`, con botones directos en el chat para abrir el archivo o ver su carpeta.

### Apertura de Proyectos de Desarrollo en Antigravity IDE (`agy`)
Capri está sincronizada con tu directorio de desarrollo local (`/run/media/nikkurek/FILES/dev`) y con tu atajo de Wofi (<kbd>Mod</kbd>+<kbd>P</kbd>). Puedes pedirle por voz o por chat que abra cualquier proyecto directamente en **Antigravity IDE** (`agy`), o que invoque el menú interactivo de Wofi:

* *"Abre archify en agy"* o *"archify en agy"* $\rightarrow$ Abre la carpeta `/run/media/nikkurek/FILES/dev/archify` en Antigravity IDE.
* *"Abre el proyecto ciccorp-b2b"* o *"ciccorp b2b"* $\rightarrow$ Detecta el proyecto y lo lanza en Antigravity IDE.
* *"Abre ping-pong-league"* o *"ai-file-sorter en agy"* $\rightarrow$ Abre el repositorio solicitado en Antigravity.
* *"Abre capri-desktop"* $\rightarrow$ Abre el proyecto de Capri en el IDE.
* *"Ver proyectos"*, *"Selector de proyectos"* o *"Proyectos"* $\rightarrow$ Dispara inmediatamente tu script `~/.local/bin/dev-selector.sh`, desplegando el selector interactivo de **Wofi** en Niri.

> **💡 Consejo:** Capri normaliza automáticamente guiones, mayúsculas y acentos. Si pronuncias *"abre ciccorp b2b en agy"*, Capri lo asociará instantáneamente a la carpeta `ciccorp-b2b`.

### Actualización y Mantenimiento de CachyOS
Capri incluye comandos especializados para el mantenimiento de tu sistema CachyOS, ejecutándose en Kitty para que puedas ingresar tu contraseña de `sudo` y revisar los registros:

* *"Actualiza el sistema"* o *"Actualiza cachyos"* $\rightarrow$ Ejecuta el alias oficial de CachyOS: optimiza la velocidad de los servidores de réplica (`sudo cachyos-rate-mirrors`) y actualiza todos los repositorios oficiales con `sudo pacman -Syu`.
* *"Actualiza todos los paquetes"* o *"Actualizar todo"* $\rightarrow$ Actualización integral de todo el sistema: espejos más rápidos + paquetes oficiales + paquetes de AUR con `yay -Syu` + aplicaciones `flatpak update -y`.
* *"Optimiza espejos"* $\rightarrow$ Ejecuta `sudo cachyos-rate-mirrors` para conectar a los servidores más veloces.
* *"Limpia paquetes"* $\rightarrow$ Limpia dependencias huérfanas con `sudo pacman -Rns $(pacman -Qtdq)`.

### Conexiones Remotas RDP (`xfreerdp3`)
Capri se enlaza directamente con tus funciones de Fish Shell (`~/.config/fish/functions/`) para abrir sesiones remotas en ventanas independientes:

* *"Conéctame a PC2"* o *"PC2 RDP"* $\rightarrow$ Conexión remota por Tailscale a `100.79.131.120`.
* *"Conéctame a AD"* o *"Abre AD"* $\rightarrow$ Conexión al servidor Active Directory (`192.168.16.9`).
* *"Conéctame a PC"* $\rightarrow$ Conexión a tu estación local (`192.168.16.130`).
* *"Abre FS"* $\rightarrow$ Conexión al File Server (`192.168.16.10`).
* *"Abre SQL"* $\rightarrow$ Conexión al servidor de base de datos (`192.168.16.32`).
* *"Abre Profit"* $\rightarrow$ Conexión al servidor Profit (`192.168.16.2`).

### Red y VPN (Tailscale)
* *"Conecta Tailscale"* $\rightarrow$ Levanta y conecta tu red privada (`sudo tailscale up`).
* *"Desconecta Tailscale"* $\rightarrow$ Desactiva la conexión VPN (`sudo tailscale down`).
* *"Estado de Tailscale"* $\rightarrow$ Muestra los nodos activos en terminal (`tailscale status`).

### Dotfiles y Herramientas TUI de Kitty
* *"Abre mis dotfiles en agy"* $\rightarrow$ Abre tu repositorio `~/dotfiles` en Antigravity IDE.
* *"Abre lazygit"* $\rightarrow$ Abre la interfaz interactiva de Git en Kitty.
* *"LazyGit dotfiles"* (o *"lzdot"*) $\rightarrow$ Abre LazyGit directamente sobre tus dotfiles.
* *"Abre yazi"* $\rightarrow$ Lanza el explorador de consola ultra-rápido en Kitty.
* *"Abre Neovim"* (o *"nvim"*) $\rightarrow$ Abre el editor Neovim en Kitty.
* *"Abre btop"* $\rightarrow$ Monitor de recursos del sistema.
* *"Fastfetch"* $\rightarrow$ Muestra el resumen de hardware y sistema de CachyOS.
* *"Cambia el tema"* $\rightarrow$ Ejecuta tu script de cambio de tema en `~/dotfiles/scripts/theme-switch.fish`.

### Apertura de Páginas Web (en Chrome y/o Brave)
Capri puede abrir sitios web reconociendo nombres populares, enlaces completos (`http(s)://`) o dominios (`.com`, `.org`, etc.), permitiéndote especificar en qué navegador abrirlos:

* *"Abre YouTube en Chrome"* $\rightarrow$ Lanza `https://www.youtube.com` directamente en Google Chrome (Flatpak).
* *"Abre GitHub en Brave"* $\rightarrow$ Lanza `https://github.com` directamente en Brave Browser.
* *"Abre https://gemini.google.com en Chrome"* $\rightarrow$ Abre la URL en Chrome.
* *"Abre x.com en Brave"* $\rightarrow$ Abre X (Twitter) en Brave.
* *"Abre Netflix"* o *"Abre Reddit"* $\rightarrow$ Lo abre en tu navegador predeterminado si no especificas uno.

### Ejecución de Comandos en Terminal y Asistida por IA
Capri puede lanzar comandos tanto predefinidos como comandos dinámicos generados por Inteligencia Artificial en tu terminal **Kitty**:

#### 1. Comandos Asistidos por IA (`Ejecuta: <petición>`)
Cuando una orden no está en la lista de comandos fijos, puedes usar el prefijo **`Ejecuta:`** (o hablarle diciendo *"Ejecuta..."*). Capri analizará tu petición con la IA, detectará qué proyecto de desarrollo necesitas de tu carpeta `/run/media/nikkurek/FILES/dev`, compondrá el comando Bash exacto y lo ejecutará en Kitty:

* *"Ejecuta: docker compose up del proyecto ciccorp-b2b"* $\rightarrow$ La IA detecta la ruta del proyecto y ejecuta:  
  `cd "/run/media/nikkurek/FILES/dev/ciccorp-b2b" && docker compose up`
* *"Ejecuta: ver los puertos en escucha"* $\rightarrow$ Ejecuta `ss -tulpn` en Kitty.
* *"Ejecuta: cuánto espacio queda en el disco"* $\rightarrow$ Ejecuta `df -h`.
* *"Ejecuta: docker compose down del proyecto archify"* $\rightarrow$ Navega a `archify` y detiene los contenedores.
* *"Ejecuta: compila el proyecto capri-desktop"* $\rightarrow$ Ejecuta `npm run build` dentro del directorio.

#### 2. Comandos Directos y Herramientas CLI
* *"ejecuta en terminal: fastfetch"*
* *"corre en terminal: git status"*
* *"ejecuta btop"* o *"ejecuta htop"* (herramientas interactivas de CLI se abren automáticamente en terminal).
* *"corre en consola: ls -la"*

> **Nota:** La terminal se ejecuta manteniendo la salida visible (`exec bash`), permitiéndote ver los resultados sin que la ventana se cierre de golpe.

### Recordatorios, Temporizadores y Pausas de Salud
* *"Recuérdame en 20 minutos revisar el despliegue"* $\rightarrow$ Capri programa una alarma con fecha/hora y te avisará con voz y animación (con botón para cancelar).
* *"Temporizador 5 minutos"* $\rightarrow$ Activa una cuenta regresiva visible en su ticker superior.
* **Pausas de Salud (`breaks.js`)**: Si llevas 2 horas seguidas activo frente al PC sin tomar un descanso real (y no estás a mitad de un juego a pantalla completa), Capri te recordará levantarte, estirar y beber agua. Puedes activarlo o desactivarlo desde su menú contextual (*Pausas de salud*).

### Control del Sistema
* *"Pon el volumen al 40"* / *"Silencia el sonido"* / *"Quita el silencio"* (`wpctl` sobre `@DEFAULT_AUDIO_SINK@`).
* *" ¿Cuánta batería me queda?"*, *"¿Cuánto espacio libre tengo en el disco?"*, *"¿Cuánta RAM estoy usando?"*, *"¿Cuál es mi IP?"*.
* *"Modo oscuro"* / *"Modo claro"* (`gsettings color-scheme`).
* *"Bloquea mi PC"* (`loginctl lock-session`) / *"Suspende mi PC"* (`systemctl suspend`).
* *"Apaga la PC en 30 minutos"* / *"Cancela el apagado"* (muestra cuenta regresiva en el ticker y botón de confirmación antes de programar `systemctl poweroff`/`reboot`).

---

## 5. Reconocimiento de Voz y Modo Manos Libres (Wake Word "Capri")

Capri integra un sistema de **escucha continua en segundo plano** tipo **Jarvis** o **Google Assistant**, permitiéndote hablarle en cualquier momento sin necesidad de hacer clic ni tocar el teclado:

### ¿Cómo funciona la palabra de activación ("Capri")?
El micrófono se mantiene **siempre abierto y atento en segundo plano**:
* **Comando directo en una sola frase:**  
  Di **"Capri"** seguido de tu orden. Capri detectará la palabra clave, despertará, abrirá su panel y ejecutará la acción de inmediato:
  - 🗣️ *"Capri, ejecuta docker ps"*
  - 🗣️ *"Capri, abre Google Chrome"*
  - 🗣️ *"Capri, actualiza cachy"*
  - 🗣️ *"Capri, abre el proyecto ciccorp b2b en agy"*
  - 🗣️ *"Oye Capri, ¿cuánta memoria RAM me queda?"*
  - 🗣️ *"Hey Capri, pon música en YouTube"*
* **Activación en dos pasos (Atención primero):**  
  Si solo dices **"Capri"** (u *"Oye Capri"*):
  - Capri emite un sonido de confirmación auditiva (`bolt`/`tick`).
  - Despierta en el escritorio y abre su panel en modo de escucha activa (`🎙️ Te escucho, dime la orden...`).
  - La siguiente frase que pronuncies se tomará de inmediato como la instrucción a ejecutar.
* **Privacidad y filtrado de conversaciones:**  
  Si hablas con otra persona o hay ruido ambiental y no mencionas "Capri", el audio se descarta en silencio sin interrumpir tu trabajo ni abrir ventanas.

### Control Manual y Atajos
1. **Botón Micrófono `🎙️`**:
   - Color cian/neón constante: Micrófono en escucha continua esperando la palabra *"Capri"*.
   - Pulso magenta/rojo: Voz activa detectada y procesándose.
   - Clic en el botón: Activa inmediatamente la captura de una orden directa (sin necesidad de decir "Capri").
2. **Atajo Global**: Presiona <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>M</kbd> en cualquier momento para activar o pausar el micrófono.
3. **Bandeja del Sistema**: Clic derecho en el icono de la bandeja $\rightarrow$ *🎙️ Reconocimiento por voz*.

### Arquitectura de Escucha Continua y STT Local (`sherpa-onnx`)
* **VAD Adaptativo (Voice Activity Detection)**: Análisis en tiempo real con `AudioWorklet` (`vad-processor.js`) y normalización de ganancia para detectar habla humana sin consumir CPU en silencio.
* **Transcripción 100% Local con Whisper (`src/main/ai/local-stt.js`)**: Utiliza **`sherpa-onnx-node`** (`whisper-tiny` multi-idioma en ONNX) directamente en CPU local para transcribir tu voz al instante sin latencia de red ni consumo de cuota externa.
* **Seguimiento Continuo (*Follow-up*)**: Tras responderte a un comando por voz, Capri mantiene el micrófono en escucha directa durante unos segundos por si quieres darle una segunda orden seguida sin repetir *"Capri"*.

### Ejemplos de comandos hablados
* 🗣️ *"Abre Chrome"* $\rightarrow$ Inicia Google Chrome.
* 🗣️ *"Abre YouTube en Brave"* $\rightarrow$ Abre YouTube en tu navegador Brave.
* 🗣️ *"Actualiza todos los paquetes"* $\rightarrow$ Abre Kitty y actualiza espejos + pacman + AUR + Flatpaks.
* 🗣️ *"Conéctame a PC2"* $\rightarrow$ Lanza sesión RDP a tu máquina remota en Tailscale.
* 🗣️ *"Conecta Tailscale"* $\rightarrow$ Levanta la conexión VPN.
* 🗣️ *"Abre lazygit"* $\rightarrow$ Abre la interfaz interactiva de Git en Kitty.
* 🗣️ *"Abre archify en agy"* $\rightarrow$ Abre el proyecto en Antigravity IDE.
* 🗣️ *"Abre el proyecto ciccorp b2b"* $\rightarrow$ Lanza el proyecto en Antigravity IDE.
* 🗣️ *"Selector de proyectos"* $\rightarrow$ Abre el menú Wofi de proyectos recientes.
* 🗣️ *"Ejecuta fastfetch"* $\rightarrow$ Abre la terminal Kitty y muestra la información del sistema.
* 🗣️ *"Haz una captura de pantalla"* $\rightarrow$ Captura la pantalla y la guarda.
* 🗣️ *"Pon Bohemian Rhapsody en YouTube"* $\rightarrow$ Reproduce la canción en el navegador.
* 🗣️ *"Sube el volumen"* / *"Silencia"* $\rightarrow$ Ajusta el audio del sistema.
* 🗣️ *"¿Cómo configuro un servidor en Arch Linux?"* $\rightarrow$ Capri te responde conversacionalmente con IA.

---

## 6. Modelos de IA (Ollama Local, Ollama Cloud, Gemini y Tool Calling)

Capri cuenta con un sistema híbrido de inteligencia artificial con soporte de **Tool Calling** y **Memoria a Largo Plazo en SQLite**:

1. **Ollama Local (`llama3.2:1b`, `llama3`, etc.)**:
   - Corre 100% en tu máquina con descarga automática de RAM tras inactividad (`OLLAMA_KEEP_ALIVE=5m` por defecto) para no saturar tu CPU.
2. **Ollama Cloud Gratuito (`:cloud`)**:
   - Si inicias sesión en tu cuenta de Ollama, Capri detecta automáticamente los modelos gratuitos en la nube de Ollama y, si alguno alcanza límite de uso (`busy`), hace fallback transparente a tu modelo local `llama3.2:1b` sin interrumpir el chat.
3. **Google Gemini Flash / Pro (Nube)**:
   - Respuestas de alta velocidad, razonamiento y visión multimodal: *"Mira mi pantalla"* captura tu escritorio con `grim` y analiza lo que estás viendo.
4. **Herramientas del Sistema (*Tool Calling*)**:
   - `recordar_hecho`: Guarda preferencias y datos importantes del usuario en una base de datos SQLite local (`memory.js`) y los recupera por contexto.
   - `observar_camara`: Captura un fotograma de tu webcam (`vision.js`) cuando le pides explícitamente que mire algo físico (*"mira esto"*).
   - `buscar_internet`: Consulta información en tiempo real en la web (`web.js`).
   - `controlar_entorno`: Lista ventanas abiertas en Niri, lanza programas, enfoca/cierra ventanas o cambia de workspace (`windows.js`).

---

## 7. Integración con IDE (Antigravity & Claude Code)

Capri actúa como una extensión viva de tu entorno de desarrollo mediante su servidor HTTP en el puerto `47823`:

* **Ticker de Trabajo en Tiempo Real**:  
  Mientras tu agente de IA programa, sobre la cabeza de Capri aparece un ticker glitchy:
  - `▸ Modificando main.js`
  - `▸ Ejecutando pruebas unitarias`
  - `▸ Pensando... (12s)`
* **Eventos de Código**:
  - Si una tarea falla, Capri reacciona sorprendida o preocupada.
  - Si la tarea termina con éxito, Capri celebra con una animación especial (`celebrate`).
* **Control Remoto vía API**:
  Puedes enviar comandos a Capri desde cualquier script de bash o hook de Git:
  ```bash
  # Plegar / desplegar
  curl -s -X POST http://127.0.0.1:47823/command -H 'Content-Type: application/json' -d '{"name":"toggle-visible"}'
  
  # Modo compacto
  curl -s -X POST http://127.0.0.1:47823/command -H 'Content-Type: application/json' -d '{"name":"toggle-compact"}'
  
  # Celebrar
  curl -s -X POST http://127.0.0.1:47823/command -H 'Content-Type: application/json' -d '{"name":"celebrate"}'
  ```

---

## 8. Soporte Multi-Monitor y Niri

* **Detección Automática**: Reconoce automáticamente las pantallas configuradas en Niri (`DP-1`, `HDMI-A-1`, etc.).
* **Traspaso de Pantalla**:
  - Si arrojas a Capri contra el borde que conecta con tu segundo monitor, saltará a través del borde y aterrizará en la otra pantalla.
  - Al cambiar el foco de monitor en Niri, Capri puede configurarse para acompañarte al monitor activo.
* **Reglas de Ventana Niri y Click-Through con `XShape`**:  
  La ventana está registrada como flotante sin bordes ni sombras, aplicando máscaras dinámicas `XShape` sobre XWayland para permitir clics limpios a través de las zonas transparentes.
* **Recuperación Automática tras Suspensión (`powerMonitor` + WebGL)**:  
  Al despertar el equipo de suspensión (`resume`) o desbloquear la sesión (`unlock-screen`), Capri re-sincroniza automáticamente su posición en Niri, refresca el mapa de columnas, rearma la máscara `XShape` y restaura las texturas/shaders si hubo reinicio del contexto WebGL.

---

## 9. Configuración y Personalización

La configuración se almacena en `~/.config/capri-desktop/config.json` (incluyendo tema visual **Night City** o **Classique**, tus `setups` guardados, lista `gameClose` del modo juego, recordatorios, apodo y vínculo) y en `config/commands.json` dentro del repositorio:

### `config/commands.json` (Comandos Rápidos Personalizados)
Puedes añadir cualquier aplicación o script que quieras que Capri reconozca:
```json
{
  "commands": {
    "brave": {
      "id": "brave",
      "label": "Abrir Brave Browser",
      "command": "brave",
      "args": []
    },
    "dolphin": {
      "id": "dolphin",
      "label": "Abrir Dolphin",
      "command": "dolphin",
      "args": []
    },
    "mi_script": {
      "id": "mi_script",
      "label": "Compilar Proyecto",
      "command": "npm",
      "args": ["run", "build"]
    }
  }
}
```

---
*Manual actualizado para Capri Desktop v0.5.2 en CachyOS / Niri Wayland.*

