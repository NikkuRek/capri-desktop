// Normalización bilingüe (es/en + Spanglish fonético), detección de wake word "Capri"
// y filtrado de muletillas de ruido para el renderer.

const WAKE_WORD_HEAD_RE =
  /^(?:(?:oye|hey|ok|okay|hola|eh|ey|hi|hello|yo)\s+)?(?:capri|cápri|kpri|capry|cabri|kapri|capre|catri|capi|cafri|capris|capric|gabri|caprito|cabril|cábril|capril|caprino|caprina)\b[,:\s-]*(.*)/iu;
const WAKE_WORD_CLIPPED_HEAD_RE =
  /^(?:(?:oye|hey|ok|okay|hola|eh|ey|hi|hello|yo)\s+)?(?:apri|abri|gabi|gaby|cari|kari|carpi|chapri|tapri|capricho)\b[,:\s-]+(.{3,})/iu;
const WAKE_WORD_EMBEDDED_RE =
  /\b(?:capri|cápri|kpri|capry|cabri|kapri|capre|catri|capi|cafri|capris|capric|gabri|caprito|cabril|cábril|capril|caprino|caprina)\b[,:\s-]*(.*)/iu;

const ACTION_CONTEXT_RE =
  /(^|\s)((?:abre|abrir|ábreme|abreme|cierra|cerrar|termina|mata|inicia|iniciar|lanza|lanzar|ejecuta|ejecutar|corre|correr|pon|poner|conecta|conectar|conéctame|conectame|desconecta|desconectar|actualiza|actualizar|limpia|limpiar|usa|usando|en|con|navegador|browser|open|close|quit|kill|launch|start|run|play|on|in|with)(?:\s+(?:el|la|los|las|un|una|mi|the|my))?\s+)/giu;

const UNAMBIGUOUS_RULES = [
  [/\b(?:gugel|gúguel|gugol|google)\s+(?:crom|croum|kroum|krom)\b/giu, 'google chrome'],
  [/\b(?:antigraviti|anti\s+graviti|antigrabiti)\b/giu, 'antigravity'],
  [/\b(?:leisiguit|leiziguit|leisi\s+git|leizi\s+git|lazy\s+git|laciguit)\b/giu, 'lazygit'],
  [/\b(?:fastfech|fasfech|fast\s+fech)\b/giu, 'fastfetch'],
  [/\b(?:neofech|niofech)\b/giu, 'neofetch'],
  [/\b(?:teilsqueil|teil\s+skeil|tailsqueil|teilscail|tail\s+scale)\b/giu, 'tailscale'],
  [/\b(?:cachios|cachi\s+os|cachy\s+os|kachyos|kachios)\b/giu, 'cachyos'],
  [/\b(?:fairfox|faierfox|fayerfox|fair\s+fox)\b/giu, 'firefox'],
  [/\b(?:chat\s*yipiti|chat\s*gepete)\b/giu, 'chatgpt'],
  [/\b(?:biescoud|viescoud|vs\s+coud|visual\s+e?studio\s+coud)\b/giu, 'vscode'],
  [/\b(?:ful\s+apdeit|full\s+apdeit)\b/giu, 'full update'],
  [/\b(?:dip\s+clin)\b/giu, 'deep clean'],
  [/\b(?:escrinshot|escrinchot|screen\s+shot)\b/giu, 'screenshot'],
  [/\b(?:flatpac|flat\s+pack)\b/giu, 'flatpak'],
  [/\b(?:erre\s*de\s*pe)\b/giu, 'rdp'],
  [/\b(?:breiv|breif|breib|braiv|breyv|vreiv|ureiv)\b/giu, 'brave'],
  [/\b(?:crom|croum|kroum|krom)\b/giu, 'chrome'],
  [/\b(?:bibaldi|vibaldi)\b/giu, 'vivaldi'],
  [/\b(?:yutub|yutu|iutub|iutu|yutube|llutub|jutub)\b/giu, 'youtube'],
  [/\b(?:gugel|gúguel|gugol)\b/giu, 'google'],
  [/\b(?:yimeil|jimeil|gimeil)\b/giu, 'gmail'],
  [/\b(?:guitjab|guitjob|gitjab|gitjob|guit\s+jab)\b/giu, 'github'],
  [/\b(?:guasap|wasap|watsap|guatsap)\b/giu, 'whatsapp'],
  [/\b(?:tuich)\b/giu, 'twitch'],
  [/\b(?:netflis|neflis)\b/giu, 'netflix'],
  [/\b(?:espotifai|spotifai|espotify|espotifi)\b/giu, 'spotify'],
  [/\b(?:doquer|doker|dóker)\b/giu, 'docker'],
  [/\b(?:blutut|blutu)\b/giu, 'bluetooth'],
  [/\b(?:waifai|güifai|guaifai|wai\s+fai)\b/giu, 'wifi'],
  [/\b(?:tanderberd|zanderberd|thunderberd)\b/giu, 'thunderbird'],
  [/\b(?:ferdiun|ferdion)\b/giu, 'ferdium'],
  [/\b(?:alacriti|alácriti)\b/giu, 'alacritty'],
  [/\b(?:guofi|uofi)\b/giu, 'wofi'],
  [/\b(?:neovin|niovim)\b/giu, 'neovim'],
  [/\b(?:enevim|ene\s+vim)\b/giu, 'nvim'],
  [/\b(?:archifai|archifi)\b/giu, 'archify'],
];

const CONTEXTUAL_MAP = [
  [/^(?:brei|brey|breik|break|bref|brav)(?=$|[\s.,!?])/iu, 'brave'],
  [/^(?:cron|crón|crome)(?=$|[\s.,!?])/iu, 'chrome'],
  [/^(?:discor|díscor)(?=$|[\s.,!?])/iu, 'discord'],
  [/^(?:dolfin|dólfin|delf[ií]n)(?=$|[\s.,!?])/iu, 'dolphin'],
  [/^(?:kiti|quiti|kitti)(?=$|[\s.,!?])/iu, 'kitty'],
  [/^(?:coud)(?=$|[\s.,!?])/iu, 'code'],
  [/^(?:estim|stim)(?=$|[\s.,!?])/iu, 'steam'],
  [/^(?:noushon|nochon|nosion)(?=$|[\s.,!?])/iu, 'notion'],
  [/^(?:ayi|agi|ajei|eiyi|a\s+g\s+y)(?=$|[\s.,!?])/iu, 'agy'],
  [/^(?:yasi|llazi|iazi)(?=$|[\s.,!?])/iu, 'yazi'],
  [/^(?:bitop|bi\s+top)(?=$|[\s.,!?])/iu, 'btop'],
  [/^(?:hache\s+top|eitop)(?=$|[\s.,!?])/iu, 'htop'],
  [/^(?:pece\s+dos|pc\s+dos)(?=$|[\s.,!?])/iu, 'pc2'],
];

const LEADING_VERB_RULES = [
  [/^((?:(?:oye|hey|ok|okay|hola|eh|ey|hi|hello|yo)\s+)?(?:capri|capry|cabri|kapri|capre|catri|capi|cafri|capris|capric|gabri)\b[,:\s-]+)?oupen\b/iu, '$1open'],
  [/^((?:(?:oye|hey|ok|okay|hola|eh|ey|hi|hello|yo)\s+)?(?:capri|capry|cabri|kapri|capre|catri|capi|cafri|capris|capric|gabri)\b[,:\s-]+)?(?:clous|clouse)\b/iu, '$1close'],
  [/^((?:(?:oye|hey|ok|okay|hola|eh|ey|hi|hello|yo)\s+)?(?:capri|capry|cabri|kapri|capre|catri|capi|cafri|capris|capric|gabri)\b[,:\s-]+)?plei\b/iu, '$1play'],
  [/^((?:(?:oye|hey|ok|okay|hola|eh|ey|hi|hello|yo)\s+)?(?:capri|capry|cabri|kapri|capre|catri|capi|cafri|capris|capric|gabri)\b[,:\s-]+)?miut\b/iu, '$1mute'],
  [/^((?:(?:oye|hey|ok|okay|hola|eh|ey|hi|hello|yo)\s+)?(?:capri|capry|cabri|kapri|capre|catri|capi|cafri|capris|capric|gabri)\b[,:\s-]+)?anmiut\b/iu, '$1unmute'],
];

const DIRECT_BACKGROUND_RE = new RegExp(
  [
    /^(?:por\s+favor\s+|please\s+)?(?:abre|abrir|ábreme|abreme|inicia|iniciar|lanza|lanzar|ejecuta|ejecutar|open|launch|start)\s+\S+/.source,
    /^(?:por\s+favor\s+|please\s+)?(?:cierra|cerrar|termina|mata|close|quit|kill)\s+\S+/.source,
    /^(?:por\s+favor\s+)?(?:conecta|conectar|conéctame|conectame|desconecta|desconectar|actualiza|actualizar|limpia|limpiar|optimiza|optimizar)\s+\S+/.source,
    /^(?:(?:sube|baja)\s+(?:el\s+)?(?:volumen|brillo)|(?:pon|poner)\s+(?:el\s+)?(?:volumen|brillo|sonido|audio)\b|(?:pon|poner|reproduce|toca|play)\s+.+\s+(?:en|on|in)\s+(?:youtube|spotify)\b|(?:pausa|reanuda|silencia|mutea|desmutea)\s+(?:la\s+m[úu]sica|el\s+micr[óo]fono|mi\s+micr[óo]fono|el\s+sonido)\b|siguiente\s+canci[óo]n|canci[óo]n\s+anterior|next\s+song|pause\s+music|resume\s+music|volume\s+(?:up|down|\d+)|modo\s+(?:oscuro|claro|juego|gaming)|tema\s+(?:oscuro|claro)|dark\s+mode|light\s+mode|game\s+mode|captura\s+de\s+pantalla|pantallazo|screenshot|ordena\s+(?:mis\s+|las\s+)?ventanas|minimiza\s+todo|restaura\s+(?:mis\s+|las\s+)?ventanas)\b/.source,
  ].join('|'),
  'iu'
);

const NOISE_FILLER_RE =
  /^(?:[.\s,!?¿¡…♪-]+|eh+|ah+|oh+|mm+|hm+|mmm+|uh+|um+|este+|bueno|vale|ok|okay|gracias|subt[ií]tulos?|suscr[ií]bete|amara\.org)$/iu;

/**
 * Normaliza comandos bilingües y Spanglish fonético en el cliente (voz o chat escrito).
 * @param {string} rawText
 * @returns {string}
 */
export function normalizeSpanglishCommand(rawText) {
  let text = String(rawText || '').trim();
  if (!text) return '';

  for (const [re, replacement] of LEADING_VERB_RULES) {
    text = text.replace(re, replacement);
  }

  for (const [re, replacement] of UNAMBIGUOUS_RULES) {
    text = text.replace(re, replacement);
  }

  let changed = true;
  let guard = 0;
  while (changed && guard < 4) {
    changed = false;
    guard++;
    text = text.replace(ACTION_CONTEXT_RE, (full, lead, ctx, offset, whole) => {
      const rest = whole.slice(offset + full.length);
      for (const [targetRe, replacement] of CONTEXTUAL_MAP) {
        const m = targetRe.exec(rest);
        if (m) {
          changed = true;
          return `${lead}${ctx}${replacement}__CTX_MARK_${m[0].length}__`;
        }
      }
      return full;
    });
    if (changed) {
      text = text.replace(/__CTX_MARK_(\d+)__([\s\S]*)/, (_m, lenStr, tail) => {
        const dropLen = Number(lenStr) || 0;
        return tail.slice(dropLen);
      });
    }
  }

  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Extrae la palabra de activación "Capri" y la instrucción restante si la hubiera.
 * @param {string} rawText
 * @returns {{ matched: boolean, command: string, isPrompt: boolean }}
 */
export function extractWakeWord(rawText) {
  const normalized = normalizeSpanglishCommand(rawText);
  if (!normalized) return { matched: false, command: '', isPrompt: false };

  const match =
    WAKE_WORD_HEAD_RE.exec(normalized) ||
    WAKE_WORD_CLIPPED_HEAD_RE.exec(normalized) ||
    WAKE_WORD_EMBEDDED_RE.exec(normalized);
  if (!match) return { matched: false, command: '', isPrompt: false };

  const rawCommand = (match[1] || '')
    .replace(/^[,\s:;-]+/, '')
    .replace(/[.!?¿¡]+$/g, '')
    .trim();
  const command = normalizeSpanglishCommand(rawCommand);

  return {
    matched: true,
    command,
    isPrompt: command.length < 2,
  };
}

/**
 * Detecta comandos imperativos explícitos de escritorio (1-10 palabras) que pueden
 * ejecutarse en segundo plano sin requerir la palabra clave "Capri" delante.
 * @param {string} rawText
 * @returns {boolean}
 */
export function isDirectBackgroundCommand(rawText) {
  const normalized = normalizeSpanglishCommand(rawText)
    .replace(/^[,\s:;-]+|[.!?¿¡]+$/g, '')
    .trim();
  if (!normalized) return false;
  const words = normalized.split(/\s+/);
  if (words.length < 1 || words.length > 10) return false;
  return DIRECT_BACKGROUND_RE.test(normalized);
}

/**
 * Detecta muletillas o ruido corto que no debe disparar un turno en auto-followup.
 * @param {string} text
 * @returns {boolean}
 */
export function isNoiseFiller(text) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return true;
  if (cleaned.length <= 2) return true;
  return NOISE_FILLER_RE.test(cleaned);
}
