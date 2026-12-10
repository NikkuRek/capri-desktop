'use strict';

// Motor de normalización bilingüe (es/en + Spanglish fonético) y comparación difusa
// sin dependencias externas para comandos de voz y lanzador en hardware modesto.

/**
 * Normaliza un texto a minúsculas sin acentos y espacios colapsados.
 * @param {string} str
 * @returns {string}
 */
function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const ACTION_CONTEXT_RE =
  /(^|\s)((?:abre|abrir|ábreme|abreme|cierra|cerrar|termina|mata|inicia|iniciar|lanza|lanzar|ejecuta|ejecutar|corre|correr|pon|poner|conecta|conectar|conéctame|conectame|desconecta|desconectar|actualiza|actualizar|limpia|limpiar|usa|usando|en|con|navegador|browser|open|close|quit|kill|launch|start|run|play|on|in|with)(?:\s+(?:el|la|los|las|un|una|mi|the|my))?\s+)/giu;

// Nivel A: términos Spanglish inequívocos (frases multipalabra primero)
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

// Nivel B: homófonos que solo se reemplazan justo tras un verbo/preposición de acción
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

// Nivel C: verbos en inglés transcritos fonéticamente al inicio de la frase (o tras wake word)
const LEADING_VERB_RULES = [
  [/^((?:(?:oye|hey|ok|okay|hola|eh|ey|hi|hello|yo)\s+)?(?:capri|capry|cabri|kapri|capre|catri|capi|cafri|capris|capric|gabri)\b[,:\s-]+)?oupen\b/iu, '$1open'],
  [/^((?:(?:oye|hey|ok|okay|hola|eh|ey|hi|hello|yo)\s+)?(?:capri|capry|cabri|kapri|capre|catri|capi|cafri|capris|capric|gabri)\b[,:\s-]+)?(?:clous|clouse)\b/iu, '$1close'],
  [/^((?:(?:oye|hey|ok|okay|hola|eh|ey|hi|hello|yo)\s+)?(?:capri|capry|cabri|kapri|capre|catri|capi|cafri|capris|capric|gabri)\b[,:\s-]+)?plei\b/iu, '$1play'],
  [/^((?:(?:oye|hey|ok|okay|hola|eh|ey|hi|hello|yo)\s+)?(?:capri|capry|cabri|kapri|capre|catri|capi|cafri|capris|capric|gabri)\b[,:\s-]+)?miut\b/iu, '$1mute'],
  [/^((?:(?:oye|hey|ok|okay|hola|eh|ey|hi|hello|yo)\s+)?(?:capri|capry|cabri|kapri|capre|catri|capi|cafri|capris|capric|gabri)\b[,:\s-]+)?anmiut\b/iu, '$1unmute'],
];

/**
 * Normaliza transcripciones bilingües y Spanglish fonético preservando español conversacional.
 * @param {string} rawText
 * @returns {string}
 */
function normalizeBilingualText(rawText) {
  let text = String(rawText || '').trim();
  if (!text) return '';

  for (const [re, replacement] of LEADING_VERB_RULES) {
    text = text.replace(re, replacement);
  }

  for (const [re, replacement] of UNAMBIGUOUS_RULES) {
    text = text.replace(re, replacement);
  }

  // Nivel B: aplicar solo inmediatamente después de un verbo o preposición de comando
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
 * Convierte una palabra inglesa o española a una clave fonética aproximada en español
 * para emparejar nombres de apps y proyectos sin diccionario explícito.
 * @param {string} word
 * @returns {string}
 */
function toBilingualPhonetic(word) {
  let w = normalizeText(word).replace(/\s+/g, '');
  if (!w) return '';

  // Patrones vocálicos ingleses comunes (CVCe y dígrafos) antes del mapeo consonántico
  w = w
    .replace(/you/g, 'yu')
    .replace(/([bcdfghjklmnpqrstvwxyz])a([bcdfghjklmnpqrstvwxyz])e\b/g, '$1ei$2')
    .replace(/([bcdfghjklmnpqrstvwxyz])i([bcdfghjklmnpqrstvwxyz])e\b/g, '$1ai$2')
    .replace(/([bcdfghjklmnpqrstvwxyz])o([bcdfghjklmnpqrstvwxyz])e\b/g, '$1ou$2')
    .replace(/(?:ea|ee)/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/a[iy]/g, 'ei')
    .replace(/e\b/g, (match, offset, str) => (str.length > 3 ? '' : match));

  // Normalización consonántica hispano-inglesa
  w = w
    .replace(/^sp/, 'esp')
    .replace(/^st/, 'est')
    .replace(/^s([ck])/, 'esk')
    .replace(/ph/g, 'f')
    .replace(/(?:tch|sh)/g, 'ch')
    .replace(/th/g, 't')
    .replace(/ck/g, 'k')
    .replace(/qu([ei])/g, 'k$1')
    .replace(/qu/g, 'ku')
    .replace(/gu([ei])/g, 'g$1')
    .replace(/c([ei])/g, 's$1')
    .replace(/c/g, 'k')
    .replace(/z/g, 's')
    .replace(/v/g, 'b')
    .replace(/w/g, 'u')
    .replace(/ll/g, 'y')
    .replace(/j/g, 'y')
    .replace(/h/g, '')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/[bfv]$/, 'b');

  return w;
}

/**
 * Distancia de Damerau-Levenshtein acotada para cadenas cortas.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function damerauLevenshtein(a, b) {
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const dp = Array.from({ length: la + 1 }, () => new Uint16Array(lb + 1));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
    }
  }

  return dp[la][lb];
}

const TOKEN_STOPWORDS = new Set(['web', 'browser', 'app', 'desktop', 'the', 'for', 'and', 'de', 'el', 'la']);

/**
 * Calcula una puntuación [0, 1] de coincidencia bilingüe/fonética entre consulta y objetivo.
 * @param {string} query
 * @param {string} target
 * @returns {number}
 */
function bilingualMatchScore(query, target) {
  const nq = normalizeText(query);
  const nt = normalizeText(target);
  if (!nq || !nt) return 0;
  if (nq === nt) return 1.0;

  const qCompact = nq.replace(/\s+/g, '');
  const tCompact = nt.replace(/\s+/g, '');
  if (qCompact === tCompact) return 0.98;

  const qTokens = nq.split(' ').filter(Boolean);
  const tTokens = nt.split(' ').filter((tok) => tok && !TOKEN_STOPWORDS.has(tok));
  const candidateTokens = tTokens.length ? tTokens : nt.split(' ').filter(Boolean);

  // Coincidencia fonética exacta sobre cadena compacta o token principal
  const pq = toBilingualPhonetic(qCompact);
  const pt = toBilingualPhonetic(tCompact);
  if (pq.length >= 3 && pt.length >= 3 && pq === pt) {
    return 0.93;
  }

  if (qTokens.length === 1 && pq.length >= 3) {
    for (const tok of candidateTokens) {
      if (tok === nq) return 0.95;
      const pTok = toBilingualPhonetic(tok);
      if (pTok.length >= 3 && pTok === pq) return 0.93;
    }
  }

  // Coincidencia fonética por tokens múltiples
  if (qTokens.length > 1 && candidateTokens.length >= qTokens.length) {
    let exactPhoneticTokens = 0;
    for (const qt of qTokens) {
      const pqt = toBilingualPhonetic(qt);
      if (candidateTokens.some((tt) => tt === qt || (pqt.length >= 3 && toBilingualPhonetic(tt) === pqt))) {
        exactPhoneticTokens++;
      }
    }
    if (exactPhoneticTokens === qTokens.length) {
      return 0.92;
    }
  }

  // Similitud difusa estricta solo para palabras suficientemente largas (>= 4)
  const comparePairs = [[pq, pt]];
  if (qTokens.length === 1) {
    for (const tok of candidateTokens) {
      comparePairs.push([pq, toBilingualPhonetic(tok)]);
    }
  }

  let bestFuzzy = 0;
  for (const [a, b] of comparePairs) {
    const minLen = Math.min(a.length, b.length);
    const maxLen = Math.max(a.length, b.length);
    if (minLen < 4 || maxLen === 0) continue;
    const dist = damerauLevenshtein(a, b);
    const sim = 1 - dist / maxLen;
    if (sim >= 0.80) {
      const mapped = 0.78 + ((sim - 0.80) / 0.20) * 0.11;
      if (mapped > bestFuzzy) bestFuzzy = mapped;
    }
  }

  return bestFuzzy;
}

module.exports = {
  normalizeText,
  normalizeBilingualText,
  toBilingualPhonetic,
  damerauLevenshtein,
  bilingualMatchScore,
};
