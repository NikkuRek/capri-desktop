// Reminders she keeps for you. You ask in her chat, in any of her languages ("rappelle-moi dans
// 20 min de sortir le linge", "remind me at 6pm to call mom", "напомни через 15 минут выключить
// духовку"): parseReminder reads when and what straight off your message, so it works the same on
// the smallest model. They're kept in her settings and survive a restart; one that came due while
// she was off, she brings up when she's back.

const TRIGGER = /(rappelle[- ]?(?:moi|nous)|fais[- ]moi penser|pense à me (?:le )?(?:rappeler|dire)|n['’]oublie pas de me (?:le )?(?:rappeler|dire)|mets[- ]moi un rappel|remind me|set (?:a|an) (?:reminder|alarm)|recu?[eé]?rd(?:a|e)me|recordarme|av[ií]same|pon(?:me)? un recordatorio|me lembr[ae]|lembr[ae][- ]me|me avis[ae]|cri[ae] um lembrete|напомни(?:те)?(?: мне)?|поставь напоминание)/i;

// small numbers said in words (in 5 of her languages)
const WORDS = {
  un: 1, une: 1, a: 1, an: 1, one: 1, uno: 1, una: 1, um: 1, uma: 1, один: 1, одна: 1, одну: 1,
  deux: 2, two: 2, dos: 2, dois: 2, duas: 2, два: 2, две: 2,
  trois: 3, three: 3, tres: 3, três: 3, три: 3,
  quatre: 4, four: 4, cuatro: 4, quatro: 4, четыре: 4,
  cinq: 5, five: 5, cinco: 5, пять: 5,
  dix: 10, ten: 10, diez: 10, dez: 10, десять: 10,
  quinze: 15, fifteen: 15, quince: 15, пятнадцать: 15,
  vingt: 20, twenty: 20, veinte: 20, vinte: 20, двадцать: 20,
  trente: 30, thirty: 30, treinta: 30, trinta: 30, тридцать: 30,
  quarante: 40, forty: 40, cuarenta: 40, quarenta: 40, сорок: 40,
  cinquante: 50, fifty: 50, cincuenta: 50, cinquenta: 50, пятьдесят: 50,
};
const NUM = `(\\d+(?:[.,]\\d+)?|${Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|')})`;
const UNIT = '(secondes?|seconds?|secs?|segundos?|секунд[уы]?|сек|s|minutes?|minutos?|mins?|mn|минут[уы]?|мин|m|heures?|hours?|hrs?|horas?|час(?:а|ов)?|ч|h|jours?|days?|d[ií]as?|dias?|дн(?:я|ей)|день|semaines?|weeks?|semanas?|недел[июь])';
const SOON = '(?<![\\p{L}])(?:dans|in|en|em|daqui a|dentro de|через)';
// "dans 20 min", "in 1 hour and 30 minutes", "en 3 días", "через 2 часа"
const IN = new RegExp(`${SOON}\\s+${NUM}\\s*${UNIT}(?![\\p{L}])(?:\\s*(?:et|and|y|e|и)?\\s*${NUM}\\s*${UNIT}(?![\\p{L}]))?`, 'iu');
// "dans 1h30"
const IN_HM = new RegExp(`${SOON}\\s+(\\d{1,2})\\s*h\\s*(\\d{1,2})(?!\\d)`, 'iu');
// "dans une demi-heure", "in half an hour", "через полчаса", "dans un quart d'heure"
const IN_HALF = new RegExp(`${SOON}\\s+(?:une |a |an |um |uma )?(demi[- ]heure|half an hour|media hora|meia hora|полчаса|quart d['’]heure|quarter of an hour|cuarto de hora|четверть часа)`, 'iu');
// "через час", "через минуту"
const IN_ONE = /через\s+(час|минуту)(?![\p{L}])/iu;
// "à 18h30", "at 6:30 pm", "a las 18:00", "às 18h", "в 18:00", or a bare "18h30" / "18:30" / "6pm"
const AT = /(?:(?:à|a|at|a las|a la|às|as|в|к)\s+)?(?<![\d:])(\d{1,2})(?:\s*(?:h|:|\.)\s*(\d{2})?|\s*(?:heures?|hours?|horas?|час(?:а|ов)?)\b)?\s*(a\.?m\.?|p\.?m\.?)?(?![\d\p{L}])/iu;
// words, start and end, in any alphabet (\b only knows ASCII: not "amanhã", not Cyrillic)
const word = (list, flags = 'iu') => new RegExp(`(?<![\\p{L}])(?:${list})(?![\\p{L}])`, flags);
const NOON = word('(?:(?:à|at|a|al|ao|в)\\s+)?(?:midi|noon|mediod[ií]a|meio-dia|полдень)');
const MIDNIGHT = word('(?:(?:à|at|a|al|в)\\s+)?(?:minuit|midnight|medianoche|meia-noite|полночь)');
const DAY_AFTER_TOMORROW = word('pasado\\s+mañana|after[- ]tomorrow|après[- ]demain|depois\\s+de\\s+amanh[ãa]|послезавтра');
const TOMORROW = word('demain|tomorrow|amanh[ãa]|завтра|(?<!de la\\s)(?<!pasado\\s)mañana');
const PM = word("ce soir|du soir|de l['’]après-midi|cet après-midi|tonight|this evening|in the evening|this afternoon|in the afternoon|de la tarde|de la noche|esta tarde|esta noche|da tarde|da noite|hoje à noite|вечера|дня");
const AM = word('du matin|ce matin|in the morning|de la mañana|da manhã|de manhã|утра');
const POLITE = word("s['’]il te pla[iî]t|stp|svp|please|pls|plz|por favor|пожалуйста", 'giu');
// what comes before what to remind you of, once the rest is gone
const LEAD = new RegExp("^(?:[\\s,:;.!?-]|d['’]|qu['’]|(?:capri|de que|de|que|pour|à|to|that|about|of|for|para|pra|me|о|об|что|чтобы|мне)(?![\\p{L}]))+", 'iu');

const MONTHS = {
  enero: 0, ene: 0, january: 0, jan: 0, janvier: 0, janeiro: 0,
  febrero: 1, feb: 1, february: 1, février: 1, fevrier: 1, fevereiro: 1,
  marzo: 2, mar: 2, march: 2, mars: 2, março: 2, marco: 2,
  abril: 3, abr: 3, april: 3, apr: 3, avril: 3,
  mayo: 4, may: 4, mai: 4, maio: 4,
  junio: 5, jun: 5, june: 5, juin: 5, junho: 5,
  julio: 6, jul: 6, july: 6, juillet: 6, julho: 6,
  agosto: 7, ago: 7, august: 7, aug: 7, août: 7, aout: 7,
  septiembre: 8, setiembre: 8, sep: 8, sept: 8, september: 8, septembre: 8, setembro: 8,
  octubre: 9, oct: 9, october: 9, octobre: 9, outubro: 9,
  noviembre: 10, nov: 10, november: 10, novembre: 10, novembro: 10,
  diciembre: 11, dic: 11, december: 11, dec: 11, décembre: 11, decembre: 11, dezembro: 11,
};
const MONTH_NAMES = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
// "el 15 de diciembre", "15 de enero", "el 15 de este mes", "el 15 del próximo mes", "el día 15", "para el 15"
const DATE_MONTH = new RegExp(`(?<![\\p{L}\\d])(?:(?:para|on|le)\\s+)?(?:(?:el|al)\\s+)?(?:d[ií]a\\s+)?(\\d{1,2})(?:\\s*(?:d?e|del|of))?\\s+(?:(este\\s+mes|mes\\s+actual|pr[oó]ximo\\s+mes|mes\\s+que\\s+viene|next\\s+month|this\\s+month)|(${MONTH_NAMES}))(?![\\p{L}])`, 'iu');
const DATE_DAY_ONLY = /(?<![\p{L}\d])(?:para\s+el|el\s+d[ií]a|el)\s+(\d{1,2})(?![\d:.h\p{L}])/iu;
const DATE_SLASH = /(?<![\d])(?:(?:para|el|on)\s+)?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?![\d])/iu;
const WEEKDAYS = {
  domingo: 0, sunday: 0, dimanche: 0,
  lunes: 1, monday: 1, lundi: 1,
  martes: 2, tuesday: 2, mardi: 2,
  miércoles: 3, miercoles: 3, wednesday: 3, mercredi: 3,
  jueves: 4, thursday: 4, jeudi: 4,
  viernes: 5, friday: 5, vendredi: 5,
  sábado: 6, sabado: 6, saturday: 6, samedi: 6,
};
const WEEKDAY_RE = new RegExp(`(?<![\\p{L}])(?:(?:para|on)\\s+)?(?:(?:el|este|pr[oó]ximo|next|this)\\s+)?(?:pr[oó]ximo\\s+)?(${Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}])`, 'iu');

const MAX_MS = 365 * 24 * 3600 * 1000;

function number(word) {
  if (!word) return NaN;
  const n = Number(word.replace(',', '.'));
  return Number.isFinite(n) ? n : WORDS[word.toLowerCase()] ?? NaN;
}

function unitMs(unit) {
  const u = unit.toLowerCase();
  if (/^(s|sec|secs|seconde|secondes|second|seconds|segundo|segundos|секунд|секунду|секунды|сек)$/.test(u)) return 1000;
  if (/^(h|hr|hrs|heure|heures|hour|hours|hora|horas|час|часа|часов|ч)$/.test(u)) return 3600 * 1000;
  if (/^(jour|jours|day|days|d[ií]a|d[ií]as|dia|dias|день|дня|дней)$/.test(u)) return 24 * 3600 * 1000;
  if (/^(semaine|semaines|week|weeks|semana|semanas|неделю|недели|недель)$/.test(u)) return 7 * 24 * 3600 * 1000;
  return 60 * 1000;
}

function parseDatePart(text, now) {
  const base = new Date(now);
  let m = DATE_MONTH.exec(text);
  if (m) {
    const day = Number(m[1]);
    if (day >= 1 && day <= 31) {
      const d = new Date(base.getFullYear(), base.getMonth(), day, 9, 0, 0, 0);
      if (m[2]) {
        if (/pr[oó]ximo|que\s+viene|next/i.test(m[2])) {
          d.setMonth(d.getMonth() + 1);
        }
      } else if (m[3]) {
        const monthIdx = MONTHS[m[3].toLowerCase()];
        d.setMonth(monthIdx, day);
        if (d.getTime() < now - 12 * 3600 * 1000) d.setFullYear(d.getFullYear() + 1);
      }
      return { date: d, span: m };
    }
  }
  m = DATE_SLASH.exec(text);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      let year = m[3] ? Number(m[3]) : base.getFullYear();
      if (year < 100) year += 2000;
      const d = new Date(year, month - 1, day, 9, 0, 0, 0);
      if (!m[3] && d.getTime() < now - 12 * 3600 * 1000) d.setFullYear(d.getFullYear() + 1);
      return { date: d, span: m };
    }
  }
  m = DATE_DAY_ONLY.exec(text);
  if (m) {
    const day = Number(m[1]);
    if (day >= 1 && day <= 31) {
      const d = new Date(base.getFullYear(), base.getMonth(), day, 9, 0, 0, 0);
      if (d.getTime() <= now) d.setMonth(d.getMonth() + 1, day);
      return { date: d, span: m };
    }
  }
  m = DAY_AFTER_TOMORROW.exec(text);
  if (m) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 2, 9, 0, 0, 0);
    return { date: d, span: m };
  }
  m = TOMORROW.exec(text);
  if (m) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, 9, 0, 0, 0);
    return { date: d, span: m };
  }
  m = WEEKDAY_RE.exec(text);
  if (m) {
    const targetDow = WEEKDAYS[m[1].toLowerCase()];
    let delta = (targetDow - base.getDay() + 7) % 7;
    if (delta === 0) delta = 7;
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta, 9, 0, 0, 0);
    return { date: d, span: m };
  }
  return null;
}

// When, read off text: { at (ms), spans: the parts of the text that said it }, or null.
export function parseWhen(text, now = Date.now()) {
  let m = IN_HM.exec(text);
  if (m) return { at: now + (Number(m[1]) * 60 + Number(m[2])) * 60000, spans: [m] };
  m = IN.exec(text);
  if (m) {
    let ms = number(m[1]) * unitMs(m[2]);
    if (m[3] && m[4]) ms += number(m[3]) * unitMs(m[4]);
    if (Number.isFinite(ms) && ms > 0) return { at: now + ms, spans: [m] };
  }
  m = IN_HALF.exec(text);
  if (m) return { at: now + (/quart|quarter|cuarto|четверть/i.test(m[1]) ? 15 : 30) * 60000, spans: [m] };
  m = IN_ONE.exec(text);
  if (m) return { at: now + (/час/i.test(m[1]) ? 60 : 1) * 60000, spans: [m] };

  // a calendar date and/or a time of day
  const spans = [];
  const datePart = parseDatePart(text, now);
  if (datePart) spans.push(datePart.span);

  // Strip the matched date text before searching for a clock time so "el 15" isn't mistaken for "15:00"
  const textForTime = datePart ? text.replace(datePart.span[0], ' ') : text;

  let h = null, min = 0;
  const noon = NOON.exec(textForTime) || MIDNIGHT.exec(textForTime);
  if (noon) {
    h = NOON.test(noon[0]) ? 12 : 0;
    spans.push(noon);
  } else {
    m = AT.exec(textForTime);
    if (m && Number(m[1]) <= 23 && (m[2] === undefined || Number(m[2]) <= 59)) {
      // a bare number only counts as a time with a "h", ":", am/pm or "at" in front
      const said = /[h:.]|heure|hour|hora|час|am|pm|a\.m|p\.m/i.test(m[0].slice(String(m[1]).length)) || /^\s*(à|a|at|a las|a la|às|as|в|к)\s/i.test(m[0]);
      if (said) {
        h = Number(m[1]);
        min = Number(m[2] || 0);
        const ampm = (m[3] || '').toLowerCase().replace(/\./g, '');
        if (ampm === 'pm' && h < 12) h += 12;
        if (ampm === 'am' && h === 12) h = 0;
        if (!ampm && h < 12) {
          if (PM.test(textForTime)) h += 12;
          else if (!AM.test(textForTime) && !datePart && h > 0) {
            // "at 6", said in the afternoon: the next 6 o'clock to come
            const at6 = new Date(now);
            at6.setHours(h, min, 0, 0);
            if (at6.getTime() <= now && at6.getTime() + 12 * 3600000 > now) h += 12;
          }
        }
        spans.push(m);
      }
    }
  }

  if (h === null && !datePart) return null;

  const d = datePart ? new Date(datePart.date.getTime()) : new Date(now);
  if (h !== null) {
    d.setHours(h, min, 0, 0);
  }
  if (!datePart && d.getTime() <= now) {
    d.setDate(d.getDate() + 1); // already past today: tomorrow
  }
  return { at: d.getTime(), spans };
}

// A reminder asked for in text: { at (ms, or null if it doesn't say when), text: what to remind
// you of ('' if nothing) }, or null if it isn't asking for one.
export function parseReminder(text, now = Date.now()) {
  const trigger = TRIGGER.exec(text);
  if (!trigger) return null;
  const when = parseWhen(text, now);
  let what = text;
  for (const m of [trigger, ...(when?.spans || [])]) what = what.replace(m[0], ' ');
  what = what.replace(PM, ' ').replace(AM, ' ').replace(TOMORROW, ' ').replace(POLITE, ' ');
  what = what.replace(/\s+/g, ' ').replace(LEAD, '').replace(/[\s,;:.!?]+$/, '').trim().slice(0, 140);
  const at = when && when.at - now >= 5000 && when.at - now <= MAX_MS ? when.at : null;
  return { at, text: what };
}

// When a reminder is for, as she says it: the time, with the day if it isn't today.
export function clock(at, lang = 'en') {
  const d = new Date(at);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(d);
  }
  const diffDays = (d.getTime() - now.getTime()) / (24 * 3600 * 1000);
  return new Intl.DateTimeFormat(lang, diffDays <= 6
    ? { weekday: 'short', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
}

// The ones she keeps: [{ id, at, text, made }], saved in her settings (main.js shows them in her
// menu, where you can cancel one). onDue(reminder) when one comes due, one at a time.
export class Reminders {
  constructor({ host, list = [] }) {
    this.host = host;
    this.list = Array.isArray(list) ? list : [];
    this.onDue = null;
    this.firing = new Set(); // ids being shown right now
    setInterval(() => this.check(), 5000);
  }

  // the list as saved (after one was cancelled from her menu)
  sync(list) {
    if (Array.isArray(list)) this.list = list;
  }

  get upcoming() {
    return [...this.list].sort((a, b) => a.at - b.at);
  }

  // extra: { timer: true } for a timer from her chat (its countdown shows in her ticker)
  add(at, text, extra = {}) {
    const r = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at, text, made: Date.now(), ...extra };
    this.list = [...this.list, r];
    this.save();
    return r;
  }

  remove(id) {
    this.firing.delete(id);
    this.list = this.list.filter((r) => r.id !== id);
    this.save();
  }

  snooze(id, ms) {
    this.firing.delete(id);
    this.list = this.list.map((r) => (r.id === id ? { ...r, at: Date.now() + ms } : r));
    this.save();
  }

  save() {
    this.host.setConfig({ reminders: this.list });
  }

  check() {
    if (this.firing.size || !this.onDue) return;
    const due = this.upcoming.find((r) => r.at <= Date.now());
    if (!due) return;
    this.firing.add(due.id);
    this.onDue(due);
  }
}
