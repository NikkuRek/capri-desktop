# ⚡ Capri Desktop — Guía Completa de Comandos (Voz, Chat, Terminal y Niri)

Referencia rápida de **todos los comandos disponibles** en Capri Desktop (`v0.5.2` para **CachyOS + Niri Wayland**).
Todos los comandos de esta guía funcionan tanto **escribiéndolos en el chat** como **hablándole por micrófono** (diciendo `"Capri, <comando>"` o con el chat abierto).

---

## 📑 Índice Rápido

1. [Atajos de Teclado Globales (Niri)](#1-atajos-de-teclado-globales-niri)
2. [Mantenimiento y Diagnóstico del PC (`care.js` / Sin IA)](#2-mantenimiento-y-diagnóstico-del-pc-carejs--sin-ia)
3. [Control de Audio, Micrófono, Redes y Dispositivos (`devices.js`)](#3-control-de-audio-micrófono-redes-y-dispositivos-devicesjs)
4. [Ventanas en Niri, Monitores, Setups y Modo Juego (`setups.js`)](#4-ventanas-en-niri-monitores-setups-y-modo-juego-setupsjs)
5. [Energía, Información del Sistema, Temas y Capturas (`system.js`)](#5-energía-información-del-sistema-temas-y-capturas-systemjs)
6. [Búsqueda de Archivos (`fd`), Web y Generador de Tareas (`files.js` / `tasks.js`)](#6-búsqueda-de-archivos-fd-web-y-generador-de-tareas-filesjs--tasksjs)
7. [Comandos de CachyOS, Limpieza y Paquetes (`config/commands.json`)](#7-comandos-de-cachyos-limpieza-y-paquetes-configcommandsjson)
8. [Conexiones Remotas RDP y VPN Tailscale (`config/commands.json`)](#8-conexiones-remotas-rdp-y-vpn-tailscale-configcommandsjson)
9. [Proyectos de Desarrollo (`agy`), Dotfiles y Herramientas TUI](#9-proyectos-de-desarrollo-agy-dotfiles-y-herramientas-tui)
10. [Ejecución Dinámica en Terminal (`Ejecuta:`)](#10-ejecución-dinámica-en-terminal-ejecuta)
11. [Aplicaciones, Navegadores, Sitios Web, Música y Juegos](#11-aplicaciones-navegadores-sitios-web-música-y-juegos)
12. [Recordatorios, Temporizadores, Memoria y Visión](#12-recordatorios-temporizadores-memoria-y-visión)
13. [Herramientas Automáticas de IA (*Tool Calling*)](#13-herramientas-automáticas-de-ia-tool-calling)
14. [API HTTP Local (Puerto `47823`)](#14-api-http-local-puerto-47823)

---

## 1. Atajos de Teclado Globales (Niri)

| Atajo | Acción |
| :--- | :--- |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>M</kbd> | Activar / pausar escucha directa por micrófono |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>C</kbd> | Plegar / desplegar a Capri en el **Modo Biochip** (`76x96` px) |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>V</kbd> | Alternar entre **Modo Widget Compacto** y **Pantalla Completa** |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>T</kbd> | Teletransportar a Capri a otra posición |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>P</kbd> | Poseer / sentarse sobre la ventana activa |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>S</kbd> | Activar secuencia del satélite de Night City |
| <kbd>Mod</kbd> + <kbd>Shift</kbd> + <kbd>C</kbd> | Iniciar Capri Desktop |
| <kbd>Mod</kbd> + <kbd>Alt</kbd> + <kbd>C</kbd> | Cerrar Capri Desktop (`pkill`) |

---

## 2. Mantenimiento y Diagnóstico del PC (`care.js` / Sin IA)

Se ejecutan **al instante sin usar la IA** (funcionan offline) y muestran botones de confirmación en el chat:

| Qué quieres hacer | Frases de comando (Chat o Voz) | Qué ejecuta por debajo en CachyOS |
| :--- | :--- | :--- |
| **Ver qué ralentiza el PC** | `"¿Por qué va lento mi PC?"`<br>`"¿Qué está consumiendo RAM?"`<br>`"¿Qué pesa más en mi PC?"` | Cruza `ps -eo pid,%cpu,rss,comm` con `niri msg --json windows` y ofrece botones para cerrar las 3 apps más pesadas. |
| **Liberar espacio y papelera** | `"Libera espacio"`<br>`"Vacía la papelera"`<br>`"Limpia mi disco"` | Analiza `/tmp`, `~/.cache` (>7 días), `~/.local/share/Trash` y descargas >100 MB. Limpia con `gio trash --empty` tras tu clic. |
| **Ver programas de inicio** | `"¿Qué se inicia al arrancar?"`<br>`"Aplicaciones de inicio"`<br>`"Autostart"` | Lista entradas de `~/.config/autostart/*.desktop` y líneas `spawn-at-startup` de `~/.config/niri/config.kdl`. |
| **Quitar / activar del inicio** | `"Desactiva <app> al iniciar"`<br>`"Activa <app> al arrancar"` | Cambia `Hidden=true/false` en `~/.config/autostart/` o comenta/descomenta `spawn-at-startup` en `config.kdl`. |
| **Buscar actualizaciones** | `"Actualiza mis aplicaciones"`<br>`"Actualiza mis programas"` | Consulta `checkupdates`, `paru -Qua` y `flatpak remote-ls --updates`, y ofrece botón para actualizar todo (`flatpak update` + `paru -Syu`). |
| **Buscar fotos/archivos duplicados** | `"Busca fotos duplicadas"`<br>`"Busca duplicados en mis vídeos"`<br>`"Busca duplicados en mis descargas"`<br>`"Busca duplicados en mis documentos"` | Compara por tamaño + hash SHA-1 y ofrece enviar las copias a la papelera conservando siempre el archivo original más antiguo. |
| **Diagnosticar Internet** | `"Internet no funciona"`<br>`"Estoy sin internet"`<br>`"¿Qué pasa con mi internet?"` | Verifica IP local, gateway (`ip -j route`), ping, salida TCP (`1.1.1.1`), DNS (`resolvectl flush-caches`) y portales cautivos. |

---

## 3. Control de Audio, Micrófono, Redes y Dispositivos (`devices.js`)

| Qué quieres hacer | Frases de comando (Chat o Voz) | Qué ejecuta por debajo en CachyOS |
| :--- | :--- | :--- |
| **Listar salidas de audio** | `"Salidas de audio"`<br>`"Dispositivos de audio"` | Lista tus sinks reales de PipeWire (`pactl -f json list sinks`) con botones para elegir por dónde sale el sonido. |
| **Cambiar a auriculares** | `"Pon el sonido en mis auriculares"`<br>`"Audio en mis audífonos"`<br>`"Sonido por mis cascos"` | Cambia el sink predeterminado (`pactl set-default-sink`) y mueve los streams activos a tus auriculares. |
| **Cambiar a altavoces / monitor** | `"Pon el sonido en los altavoces"`<br>`"Sonido en mis parlantes"`<br>`"Sonido en el monitor"` | Cambia la salida de audio en PipeWire a los altavoces o pantalla HDMI/DP. |
| **Cambiar a un dispositivo por nombre** | `"Pon el sonido en AudioRelay"` | Busca coincidencia con el nombre del sink en PipeWire y lo activa. |
| **Silenciar / activar micrófono** | `"Silencia mi micrófono"` / `"Mutea el micro"`<br>`"Activa mi micrófono"` / `"Desmutea el micro"` | `wpctl set-mute @DEFAULT_AUDIO_SOURCE@ 1` o `0`. |
| **Encender / apagar Wi-Fi** | `"Enciende el Wi-Fi"` / `"Activa el Wi-Fi"`<br>`"Apaga el Wi-Fi"` / `"Desactiva el Wi-Fi"` | `nmcli radio wifi on` / `nmcli radio wifi off`. |
| **Encender / apagar Bluetooth** | `"Enciende el Bluetooth"` / `"Activa el Bluetooth"`<br>`"Apaga el Bluetooth"` / `"Desactiva el Bluetooth"` | `bluetoothctl power on` / `bluetoothctl power off`. |
| **Expulsar memoria USB** | `"Expulsa mi USB"`<br>`"Desmonta sdb1"` | Lista unidades USB montadas (`lsblk -J`) y las desmonta con `gio mount -u` / `udisksctl unmount`. |
| **Ajustar brillo de pantalla** | `"Brillo al 70%"`<br>`"Sube el brillo"` / `"Baja el brillo"` | Lee/escribe en `/sys/class/backlight/` (`+20%` / `-20%` o porcentaje exacto). |
| **Grabar pantalla / Clip** | `"Graba mi pantalla"` (repítelo para detener)<br>`"Haz un clip"` | Inicia/detiene `wf-recorder` guardando el MP4 en `~/Videos/Captures/`. |

---

## 4. Ventanas en Niri, Monitores, Setups y Modo Juego (`setups.js`)

| Qué quieres hacer | Frases de comando (Chat o Voz) | Qué ejecuta en Niri / CachyOS |
| :--- | :--- | :--- |
| **Dividir dos apps lado a lado** | `"Pon Ferdium a la izquierda y Chrome a la derecha"`<br>`"Coloca Kitty a la izquierda"` | Enfoca cada ventana, ajusta su columna al `50%` (`set-column-width 50%`), las ordena en las columnas 1 y 2 y las centra (`center-visible-columns`). |
| **Despejar / Mostrar Overview** | `"Ordena mis ventanas"` / `"Minimiza todo"` / `"Muestra el escritorio"`<br>`"Restaura mis ventanas"` / `"Devuélveme mis ventanas"` | Ejecuta `niri msg action open-overview` y `niri msg action close-overview`. |
| **Mover app a otro monitor** | `"Mueve Chrome a la otra pantalla"`<br>`"Pasa Discord a la pantalla 2"` | Enfoca la ventana y ejecuta `niri msg action move-column-to-monitor <output>`. |
| **Recuperar / centrar ventana** | `"Perdí una ventana"`<br>`"Ventanas fuera de la pantalla"` | Cierra el overview, pasa ventanas flotantes a tiling (`move-window-to-tiling`) y centra la columna activa (`center-column`). |
| **Cerrar una aplicación** | `"Cierra Chrome"`<br>`"Cierra Ferdium"` | Muestra botón de confirmación y cierra con `niri msg action close-window --id` (o ofrece forzar con `kill -9`). |
| **Guardar un Setup** | `"Guarda mi setup"`<br>`"Guarda mi setup de trabajo"`<br>`"Memoriza mi setup de gaming"` | Guarda en `config.json` todas las apps abiertas en Niri, su monitor, workspace, columna, ancho y volumen actual. |
| **Lanzar un Setup guardado** | `"Lanza mi setup"`<br>`"Abre mi setup de trabajo"`<br>`"Inicia mi setup de gaming"` | Abre las apps que falten y coloca cada ventana en su monitor, workspace, columna y ancho guardados. |
| **Listar Setups guardados** | `"¿Cuáles son mis setups?"` / `"Mis setups"` | Lista todos los nombres de setups guardados. |
| **Configurar apps a cerrar en Modo Juego** | `"En modo juego, cierra Chrome y Ferdium"` | Guarda la lista de apps en `gameClose` dentro de `config.json`. |
| **Activar Modo Juego** | `"Modo juego"` / `"Modo gaming"` | Pide confirmación, activa `powerprofilesctl set performance`, cierra las apps de `gameClose` y pliega a Capri en el biochip. |
| **Salir de Modo Juego** | `"Sal del modo juego"` / `"Fin del modo juego"` / `"Desactiva el modo juego"` | Restaura tu perfil de energía previo en `powerprofilesctl`, reabre las apps cerradas y vuelve a mostrar a Capri. |

---

## 5. Energía, Información del Sistema, Temas y Capturas (`system.js`)

| Qué quieres hacer | Frases de comando (Chat o Voz) | Qué ejecuta en CachyOS / Niri |
| :--- | :--- | :--- |
| **Volumen del sistema** | `"Pon el volumen al 35%"` / `"Volumen a 80"`<br>`"Silencia"` / `"Mutea"`<br>`"Quita el silencio"` / `"Desmutea"` | `wpctl set-volume @DEFAULT_AUDIO_SINK@ <X>%` y `wpctl set-mute @DEFAULT_AUDIO_SINK@ 1/0`. |
| **Consultar batería** | `"¿Cuánta batería tengo?"` / `"¿Batería?"` | Lee `/sys/class/power_supply/BAT0/capacity` y `status`. |
| **Consultar espacio en disco** | `"¿Cuánto espacio libre tengo en el disco?"` | Calcula espacio libre y total de `/` con `fs.statfsSync('/')`. |
| **Consultar memoria RAM** | `"¿Cuánta RAM estoy usando?"` / `"¿Memoria?"` | Muestra RAM usada y total (`os.totalmem()` / `os.freemem()`). |
| **Consultar dirección IP local** | `"¿Cuál es mi IP?"` | Muestra tu dirección IPv4 en la red local. |
| **Captura de pantalla completa** | `"Captura de pantalla"` / `"Pantallazo"` / `"Screenshot"` | Oculta a Capri un instante y captura con `grim` en `~/Pictures/Screenshots/`, mostrando botones para abrirla o ver la carpeta. |
| **Captura de un área (recorte)** | `"Captura de una zona"` / `"Captura de un área"` | Ejecuta `grim -g "$(slurp)" - | wl-copy` (deja el recorte en el portapapeles). |
| **Cambiar modo oscuro / claro** | `"Modo oscuro"` / `"Tema oscuro"`<br>`"Modo claro"` / `"Tema claro"` | `gsettings set org.gnome.desktop.interface color-scheme 'prefer-dark'` / `'prefer-light'`. |
| **Bloquear sesión** | `"Bloquea mi PC"` / `"Bloquear"` | Con confirmación: ejecuta `loginctl lock-session`. |
| **Suspender el PC** | `"Suspende mi PC"` / `"Suspender"` | Con confirmación: ejecuta `systemctl suspend`. |
| **Apagar / Reiniciar (con cuenta atrás)** | `"Apaga mi PC"` (por defecto en 30 s)<br>`"Apaga mi PC en 30 minutos"` / `"Apaga mi PC a las 23:00"`<br>`"Reinicia mi PC en 10 minutos"` | Pide confirmación con botón, muestra cuenta regresiva en el ticker y ejecuta `systemctl poweroff` o `systemctl reboot`. |
| **Cancelar apagado / reinicio** | `"Cancela el apagado"` / `"Cancela el reinicio"` | Detiene inmediatamente el temporizador de apagado o reinicio activo. |

---

## 6. Búsqueda de Archivos (`fd`), Web y Generador de Tareas (`files.js` / `tasks.js`)

| Qué quieres hacer | Frases de comando (Chat o Voz) | Comportamiento |
| :--- | :--- | :--- |
| **Buscar archivos por nombre** | `"Busca el archivo factura"`<br>`"Encuentra mi CV"`<br>`"¿Dónde está mi informe?"` | Busca con `fd` en tus carpetas de usuario y muestra botones para abrir los primeros resultados o abrir su carpeta en Dolphin. |
| **Buscar por tipo de archivo** | `"Busca mis PDFs"`<br>`"Encuentra mis fotos de ayer"`<br>`"Busca archivos de Excel"`<br>`"Busca vídeos"` / `"Busca archivos zip"` | Filtra por extensión (`.pdf`, `.png/.jpg/.webp`, `.xlsx/.csv`, `.mp4/.mkv`, `.docx`, `.psd`, `.blend`, `.zip/.rar/.7z`). |
| **Buscar y abrir al instante** | `"Busca el archivo notas y ábrelo"`<br>`"Encuentra mi presupuesto y abre la carpeta"` | Además de listar los resultados, abre inmediatamente el archivo más reciente o su carpeta en Dolphin. |
| **Buscar en Google** | `"Busca en Google teclados mecánicos"`<br>`"Busca en internet documentación de Niri"` | Abre la búsqueda directamente en tu navegador predeterminado. |
| **Generar documento de tareas (`.md`)** | `"Crea un documento de tareas para capri-desktop: ..."`<br>`"Genera una lista de tareas en md con ..."` | Genera un archivo `TAREAS-*.md` estructurado en el proyecto indicado dentro de `/run/media/nikkurek/FILES/dev` y muestra botones para abrirlo. |

---

## 7. Comandos de CachyOS, Limpieza y Paquetes (`config/commands.json`)

Estos comandos se lanzan en una ventana de **Kitty** manteniendo la salida visible:

| ID | Frases / Alias reconocidos | Comando ejecutado |
| :--- | :--- | :--- |
| `cachyos-update` | `"actualiza cachy"`, `"actualiza cachyos"`, `"actualiza el sistema"`, `"actualiza paquetes"`, `"cachy"` | `sudo cachyos-rate-mirrors && sudo pacman -Syu` |
| `cachyos-full-update` | `"actualiza todo"`, `"actualiza todos los paquetes"`, `"full update"`, `"actualización completa"` | `sudo cachyos-rate-mirrors && yay -Syu && flatpak update -y` |
| `cachyos-mirrors` | `"optimiza espejos"`, `"rate mirrors"`, `"cachyos rate mirrors"` | `sudo cachyos-rate-mirrors` |
| `cachyos-cleanup` | `"limpia paquetes"`, `"limpiar huérfanos"`, `"cleanup"` | `sudo pacman -Rns $(pacman -Qtdq)` |
| `docker-cleanup` | `"limpia docker"`, `"docker prune"`, `"docker cleanup"` | `docker system prune -f` |
| `pacman-cleanup` | `"limpia pacman"`, `"limpia aur"`, `"limpia yay"`, `"limpiar cache pacman"` | `sudo pacman -Sc --noconfirm && yay -Sc --noconfirm` |
| `flatpak-cleanup` | `"limpia flatpak"`, `"limpiar flatpaks"`, `"flatpak cleanup"` | `flatpak uninstall --unused -y` |
| `dev-node-cleanup` | `"limpia node modules"`, `"limpia node_modules"`, `"limpia dependencias dev"` | Busca y ofrece borrar carpetas `node_modules` de más de 30 días en `/run/media/nikkurek/FILES/dev`. |
| `system-full-cleanup` | `"limpieza profunda"`, `"limpia todo"`, `"deep clean"` | Limpia en 4 pasos: Docker + Flatpak + caché Pacman/AUR + paquetes huérfanos. |

---

## 8. Conexiones Remotas RDP y VPN Tailscale (`config/commands.json`)

| ID | Frases / Alias reconocidos | Destino / Comando |
| :--- | :--- | :--- |
| `pc2-rdp` | `"conecta a pc2"`, `"abre pc2"`, `"pc2 rdp"`, `"remoto pc2"` | `fish -c pc2-rdp` (`100.79.131.120` vía Tailscale) |
| `ad-rdp` | `"conecta a ad"`, `"abre ad"`, `"servidor ad"`, `"ad rdp"` | `fish -c ad-rdp` (Active Directory `192.168.16.9`) |
| `pc-rdp` | `"conecta a pc"`, `"abre pc"`, `"pc rdp"` | `fish -c pc-rdp` (Estación de trabajo `192.168.16.130`) |
| `fs-rdp` | `"conecta a fs"`, `"abre fs"`, `"file server"`, `"servidor fs"` | `fish -c fs-rdp` (File Server `192.168.16.10`) |
| `sql-rdp` | `"conecta a sql"`, `"abre sql"`, `"servidor sql"`, `"sql rdp"` | `fish -c sql-rdp` (Servidor SQL `192.168.16.32`) |
| `profit-rdp` | `"conecta a profit"`, `"abre profit"`, `"servidor profit"`, `"profit rdp"` | `fish -c profit-rdp` (Servidor Profit `192.168.16.2`) |
| `tailscale-up` | `"conecta tailscale"`, `"inicia tailscale"`, `"activar tailscale"` | `sudo tailscale up` (en Kitty) |
| `tailscale-down` | `"desconecta tailscale"`, `"apaga tailscale"`, `"tailscale down"` | `sudo tailscale down` (en Kitty) |
| `tailscale-status` | `"estado de tailscale"`, `"ver tailscale"`, `"ver vpn"` | `tailscale status` (en Kitty) |

---

## 9. Proyectos de Desarrollo (`agy`), Dotfiles y Herramientas TUI

| Qué quieres abrir | Frases de comando (Chat o Voz) | Acción ejecutada |
| :--- | :--- | :--- |
| **Cualquier proyecto en `/run/media/nikkurek/FILES/dev`** | `"Abre <proyecto> en agy"`<br>`"Abre el proyecto <proyecto>"`<br>*(ej. `"abre archify en agy"`, `"abre ciccorp b2b en agy"`, `"abre capri-desktop"`)* | Lanza `antigravity-ide "/run/media/nikkurek/FILES/dev/<proyecto>"`. |
| **Selector interactivo de proyectos (Wofi)** | `"Ver proyectos"`<br>`"Selector de proyectos"`<br>`"Proyectos"` | Ejecuta `~/.local/bin/dev-selector.sh` desplegando el selector Wofi en Niri. |
| **Dotfiles en Antigravity IDE** | `"Abre mis dotfiles"` / `"dotfiles en agy"` / `"agydot"` | `antigravity-ide /home/nikkurek/dotfiles` |
| **LazyGit sobre Dotfiles** | `"lzdot"` / `"lazygit dotfiles"` / `"git dotfiles"` | `lazygit --git-dir=/home/nikkurek/.dotfiles --work-tree=/home/nikkurek` |
| **LazyGit** | `"Abre lazygit"` / `"git ui"` | `lazygit` (en Kitty) |
| **Yazi (Explorador TUI)** | `"Abre yazi"` / `"explorador de consola"` | `yazi` (en Kitty) |
| **Neovim** | `"Abre neovim"` / `"abre nvim"` | `nvim` (en Kitty) |
| **Btop (Monitor de recursos)** | `"Abre btop"` / `"htop"` / `"monitor de sistema"` | `btop` (en Kitty) |
| **Fastfetch** | `"Fastfetch"` / `"neofetch"` / `"info del sistema"` | `fastfetch` (en Kitty) |
| **Conmutador de tema Niri** | `"Cambia el tema"` / `"cambiar tema"` | `/home/nikkurek/dotfiles/scripts/theme-switch.fish` |

---

## 10. Ejecución Dinámica en Terminal (`Ejecuta:`)

Puedes ejecutar cualquier comando de consola o pedirle a la IA que traduzca tu orden en lenguaje natural a Bash dentro de **Kitty**:

| Modo | Sintaxis / Ejemplos |
| :--- | :--- |
| **Asistido por IA (Lenguaje natural → Bash)** | `"Ejecuta: docker compose up del proyecto ciccorp-b2b"`<br>`"Ejecuta: ver qué proceso ocupa el puerto 3000"`<br>`"Ejecuta: compila el proyecto capri-desktop"` |
| **Comando directo en consola** | `"ejecuta en terminal: git status"`<br>`"corre en consola: ls -la"`<br>`"ejecuta fastfetch"` |

---

## 11. Aplicaciones, Navegadores, Sitios Web, Música y Juegos

| Categoría | Frases de comando (Chat o Voz) | Detalles |
| :--- | :--- | :--- |
| **Aplicaciones de escritorio** | `"Abre Chrome"`, `"Abre Brave"`, `"Abre Dolphin"`, `"Abre Kitty"`, `"Abre Ferdium"`, `"Abre Thunderbird"`, `"Abre Notion"` | Busca en `.desktop`, Flatpaks y binarios instalados. |
| **Carpetas del usuario** | `"Abre Descargas"`, `"Abre Documentos"`, `"Abre Imágenes"`, `"Abre Vídeos"`, `"Abre Escritorio"` | Abre la carpeta correspondiente en Dolphin. |
| **Sitios web (con selector de navegador)** | `"Abre YouTube en Chrome"`<br>`"Abre GitHub en Brave"`<br>`"Abre Reddit"`, `"Abre Gmail"`, `"Abre Twitch"`, `"Abre Netflix"`, `"Abre X"`, `"Abre WhatsApp"`<br>`"Abre https://midominio.com en Brave"` | Si indicas `en Chrome` o `en Brave`, abre la URL específicamente en ese navegador. |
| **Reproducir música en YouTube / Spotify** | `"Pon <canción/artista> en YouTube"`<br>`"Pon <canción/artista> en Spotify"`<br>`"Pon la canción <nombre>"` / `"Reproduce <nombre>"` | Abre el vídeo exacto en YouTube o la pista en Spotify. |
| **Controles multimedia (MPRIS / Audio)** | `"Pausa la música"` / `"Reanuda la música"`<br>`"Siguiente canción"` / `"Canción anterior"`<br>`"Sube el volumen"` / `"Baja el volumen"` / `"Silencia"` | Controla el reproductor activo (`playerctl` / teclas multimedia). |
| **Comandos encadenados (`... y ...`)** | `"Abre Discord y pon Cyberpunk en YouTube"` | Ejecuta ambas acciones en secuencia. |
| **Juegos de Steam / Escritorio** | `"Juega a Balatro"` / `"Abre Brawlhalla"` | Busca en tus librerías de Steam y aplicaciones instaladas. |
| **Juegos de Roblox** | `"Juega a Doors en Roblox"` / `"Abre Dress to Impress en Roblox"` | Busca el `placeId` en la API de Roblox y lo abre. |

---

## 12. Recordatorios, Temporizadores, Memoria y Visión

| Qué quieres hacer | Frases de comando (Chat o Voz) | Comportamiento |
| :--- | :--- | :--- |
| **Crear un recordatorio** | `"Recuérdame en 20 minutos revisar el servidor"`<br>`"Recuérdame a las 17:30 llamar al cliente"`<br>`"Recuérdame mañana a las 9 enviar el reporte"` | Programa el aviso persistente en `config.json` y muestra un botón para cancelarlo si cambias de opinión. |
| **Iniciar un temporizador** | `"Temporizador 10 minutos"`<br>`"Cronómetro 1h30"`<br>`"Timer 45 segundos"` | Muestra la cuenta regresiva en vivo en el ticker sobre Capri y suena al terminar. |
| **Decirle cómo te llamas** | `"Llámame Nikku"` / `"Me llamo Nikku"` | Guarda tu apodo en `userName` y te llama así en adelante. |
| **Guardar un recuerdo explícito** | `"Recuerda que mi servidor principal usa el puerto 8080"`<br>`"No olvides que prefiero usar Fish shell"` | Guarda la nota en su memoria persistente (`memories`). |
| **Analizar lo que hay en tu pantalla** | `"Mira mi pantalla"`<br>`"¿Qué ves en mi pantalla?"` | Captura la pantalla con `grim` y la analiza con visión multimodal (Gemini / modelo con visión). |
| **Observar por la webcam** | `"Mira esto"` / `"¿Qué opinas de esto que tengo en la mano?"` | Invoca la herramienta `observar_camara` (`ffmpeg`/`v4l2`) para ver a través de tu webcam. |
| **Disculparse si está enfadada o celosa** | `"Perdón"` / `"Lo siento"` | Calma su enfado tras haberla lanzado por los aires o haber abierto otra IA. |

---

## 13. Herramientas Automáticas de IA (*Tool Calling*)

Cuando conversas libremente con Capri, el modelo de IA (Gemini u Ollama) puede invocar por sí mismo estas 4 herramientas nativas (`src/main/ai/index.js`):

1. **`recordar_hecho({ concept, fact })`**: Guarda datos importantes sobre ti, tu hardware o tus proyectos en la base de datos SQLite local (`memory.js`).
2. **`observar_camara()`**: Toma una instantánea de tu webcam (`/dev/video0`) para responder preguntas visuales sobre tu entorno físico.
3. **`buscar_internet({ query })`**: Realiza búsquedas web en tiempo real (`web.js`) para responder sobre precios, noticias o datos actuales.
4. **`controlar_entorno({ action, target })`**: Controla Niri directamente desde la IA:
   - `action: "listar"` $\rightarrow$ Lista todas las ventanas abiertas en Niri (`niri msg -j windows`).
   - `action: "abrir"` $\rightarrow$ Lanza una aplicación con `niri msg action spawn -- <target>`.
   - `action: "enfocar"` $\rightarrow$ Enfoca una ventana por su ID (`niri msg action focus-window --id <target>`).
   - `action: "cerrar"` $\rightarrow$ Cierra una ventana por su ID en Niri.
   - `action: "workspace"` $\rightarrow$ Cambia al workspace indicado (`niri msg action focus-workspace <target>`).

---

## 14. API HTTP Local (Puerto `47823`)

Puedes controlar a Capri desde scripts de Bash, Fish, Waybar o keybinds de Niri enviando peticiones `POST` a `http://127.0.0.1:47823/command`:

```bash
# Alternar visibilidad (Modo Biochip)
curl -s -X POST http://127.0.0.1:47823/command -H 'Content-Type: application/json' -d '{"name":"toggle-visible"}'

# Alternar Modo Compacto vs Pantalla Completa
curl -s -X POST http://127.0.0.1:47823/command -H 'Content-Type: application/json' -d '{"name":"toggle-compact"}'

# Activar micrófono por voz
curl -s -X POST http://127.0.0.1:47823/command -H 'Content-Type: application/json' -d '{"name":"voice"}'

# Teletransportar a Capri
curl -s -X POST http://127.0.0.1:47823/command -H 'Content-Type: application/json' -d '{"name":"teleport"}'

# Sentarse sobre la ventana activa (Poseer)
curl -s -X POST http://127.0.0.1:47823/command -H 'Content-Type: application/json' -d '{"name":"possess"}'

# Secuencia del satélite
curl -s -X POST http://127.0.0.1:47823/command -H 'Content-Type: application/json' -d '{"name":"satellite"}'

# Animación de celebración
curl -s -X POST http://127.0.0.1:47823/command -H 'Content-Type: application/json' -d '{"name":"celebrate"}'
```
