'use strict';

// Control de audio y dispositivos del PC desde el chat de Capri (system.js):
// - Salidas de audio en PipeWire / PulseAudio (`pactl`): auriculares, altavoces, monitor HDMI/DP
// - Micrófono encendido o silenciado (`wpctl`)
// - Wi-Fi (`nmcli`) y Bluetooth (`bluetoothctl`) activados o desactivados
// - Memorias USB detectadas (`lsblk`) y expulsadas de forma segura (`gio` / `udisksctl`)
// - Brillo de pantalla en portátiles (`/sys/class/backlight`)
// - Grabación de pantalla en Wayland/Niri (`wf-recorder`)

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { app } = require('electron');

const execBin = (file, args, timeout = 10000) => new Promise((resolve) => {
  execFile(file, args, { timeout, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) return resolve({ ok: false, out: String(stdout || ''), err: String(stderr || err.message || '') });
    resolve({ ok: true, out: String(stdout || ''), err: '' });
  });
});

// --- Salidas de audio (outputs, useOutput) ------------------------------------------------------

async function outputs() {
  const [listRes, defRes] = await Promise.all([
    execBin('pactl', ['-f', 'json', 'list', 'sinks'], 5000),
    execBin('pactl', ['get-default-sink'], 3000),
  ]);
  if (!listRes.ok || !listRes.out) return [];
  const defaultSink = defRes.out.trim();
  try {
    const sinks = JSON.parse(listRes.out);
    return sinks.map((s) => {
      const desc = s.description || s.properties?.['device.description'] || s.name;
      const activePort = s.ports?.find((p) => p.name === s.active_port);
      const portLabel = activePort?.description ? ` (${activePort.description})` : '';
      return {
        id: String(s.name),
        name: desc.includes(activePort?.description || '___') ? desc : `${desc}${portLabel}`,
        on: s.name === defaultSink,
      };
    });
  } catch {
    return [];
  }
}

async function useOutput(id) {
  const all = await outputs();
  if (!all.some((o) => o.id === id)) return false;
  const setRes = await execBin('pactl', ['set-default-sink', String(id)], 5000);
  if (!setRes.ok) return false;

  // Mover streams activos al nuevo sink inmediatamente
  const inputsRes = await execBin('pactl', ['list', 'short', 'sink-inputs'], 3000);
  if (inputsRes.ok && inputsRes.out) {
    for (const line of inputsRes.out.split(/\r?\n/)) {
      const streamId = /^(\d+)\s+/.exec(line.trim())?.[1];
      if (streamId) {
        await execBin('pactl', ['move-sink-input', streamId, String(id)], 2000);
      }
    }
  }
  return true;
}

// --- Micrófono (mic) ----------------------------------------------------------------------------

async function mic(mute = null) {
  if (typeof mute === 'boolean') {
    await execBin('wpctl', ['set-mute', '@DEFAULT_AUDIO_SOURCE@', mute ? '1' : '0'], 4000);
  }
  const status = await execBin('wpctl', ['get-volume', '@DEFAULT_AUDIO_SOURCE@'], 4000);
  if (!status.ok || !status.out.trim() || /not found|no default/i.test(status.out + status.err)) {
    return { none: true };
  }
  return { muted: /\[MUTED\]/i.test(status.out) };
}

// --- Wi-Fi y Bluetooth (radio) ------------------------------------------------------------------

async function radio(kind, on = null) {
  if (kind === 'wifi') {
    const devCheck = await execBin('nmcli', ['-t', '-f', 'TYPE', 'device'], 4000);
    if (!devCheck.ok || !/wifi/i.test(devCheck.out)) return { none: true };
    if (typeof on === 'boolean') {
      const setRes = await execBin('nmcli', ['radio', 'wifi', on ? 'on' : 'off'], 6000);
      if (!setRes.ok && /not authorized|permission/i.test(setRes.err)) return { denied: true };
    }
    const stateRes = await execBin('nmcli', ['radio', 'wifi'], 4000);
    if (!stateRes.ok) return { denied: true };
    return { state: /enabled/i.test(stateRes.out.trim()) ? 'On' : 'Off' };
  }

  // Bluetooth (BlueZ bluetoothctl)
  const showBefore = await execBin('bluetoothctl', ['show'], 4000);
  if (!showBefore.ok || /No default controller/i.test(showBefore.out + showBefore.err)) {
    return { none: true };
  }
  if (typeof on === 'boolean') {
    const setBt = await execBin('bluetoothctl', ['power', on ? 'on' : 'off'], 6000);
    if (!setBt.ok) return { denied: true };
  }
  const showAfter = await execBin('bluetoothctl', ['show'], 4000);
  const powered = /Powered:\s*yes/i.test(showAfter.out);
  return { state: powered ? 'On' : 'Off' };
}

// --- Memorias USB (usbDrives, eject) ------------------------------------------------------------

const SYSTEM_MOUNTS = new Set(['/', '/boot', '/boot/efi', '/home', '/var', '/tmp', '[SWAP]']);

async function usbDrives() {
  const res = await execBin('lsblk', ['-J', '-o', 'NAME,LABEL,RM,TRAN,MOUNTPOINT,HOTPLUG,TYPE'], 5000);
  if (!res.ok || !res.out) return [];
  const drives = [];

  function scan(nodes, parentUsb = false) {
    for (const n of nodes || []) {
      const isUsb = parentUsb || n.tran === 'usb' || Boolean(n.rm) || Boolean(n.hotplug);
      const mp = n.mountpoint;
      if (isUsb && mp && !SYSTEM_MOUNTS.has(mp) && !mp.startsWith('/run/credentials')) {
        drives.push({
          letter: String(n.name),
          label: n.label || path.basename(mp) || n.name,
          mountpoint: mp,
          device: `/dev/${n.name}`,
        });
      }
      if (Array.isArray(n.children)) scan(n.children, isUsb);
    }
  }

  try {
    const parsed = JSON.parse(res.out);
    scan(parsed.blockdevices || []);
  } catch {
    // ignore
  }
  return drives;
}

async function eject(letter) {
  const key = String(letter || '').trim();
  const drives = await usbDrives();
  const target = drives.find((d) => d.letter.toLowerCase() === key.toLowerCase() || d.label.toLowerCase() === key.toLowerCase());
  if (!target) return { ok: false };

  // Intentar primero con gio mount -u o udisksctl unmount
  const gioRes = await execBin('gio', ['mount', '-u', target.mountpoint], 10000);
  if (gioRes.ok) return { ok: true };

  const udisksRes = await execBin('udisksctl', ['unmount', '-b', target.device], 10000);
  if (udisksRes.ok) return { ok: true };

  const combinedErr = `${gioRes.err} ${udisksRes.err}`;
  return {
    ok: false,
    busy: /busy|target is busy|ocupado|in use/i.test(combinedErr),
  };
}

// --- Brillo de pantalla (brightness) ------------------------------------------------------------

async function brightness({ level = null, by = null } = {}) {
  const blRoot = '/sys/class/backlight';
  if (!fs.existsSync(blRoot)) return { none: true };
  let entries = [];
  try {
    entries = fs.readdirSync(blRoot);
  } catch {
    return { none: true };
  }
  if (!entries.length) return { none: true };

  const dir = path.join(blRoot, entries[0]);
  try {
    const max = parseInt(fs.readFileSync(path.join(dir, 'max_brightness'), 'utf8').trim(), 10);
    const cur = parseInt(fs.readFileSync(path.join(dir, 'brightness'), 'utf8').trim(), 10);
    if (!max) return { none: true };
    const curPct = Math.round((cur / max) * 100);

    if (Number.isFinite(level) || Number.isFinite(by)) {
      const targetPct = Math.max(5, Math.min(100, Math.round(Number.isFinite(level) ? level : curPct + by)));
      const newVal = Math.round((targetPct / 100) * max);
      try {
        fs.writeFileSync(path.join(dir, 'brightness'), String(newVal));
        return { level: targetPct };
      } catch {
        // Si no tiene permiso de escritura directo en /sys/class/backlight
        return { none: true };
      }
    }
    return { level: curPct };
  } catch {
    return { none: true };
  }
}

// --- Grabación de pantalla en Niri / Wayland (gameBar -> wf-recorder) --------------------------

let recorderProc = null;

async function gameBar(what) {
  let videosDir;
  try {
    videosDir = app.getPath('videos');
  } catch {
    videosDir = path.join(os.homedir(), 'Videos');
  }
  const dir = path.join(videosDir, 'Captures');
  fs.mkdirSync(dir, { recursive: true });

  // Si ya hay una grabación activa con wf-recorder, detenerla limpiamente (SIGINT guarda el MP4)
  if (recorderProc) {
    try {
      recorderProc.kill('SIGINT');
    } catch {
      // ignore
    }
    recorderProc = null;
    return { ok: true };
  }

  if (what === 'clip') {
    // En Wayland sin replay buffer activo en segundo plano, grabamos un clip rápido de 15s o notificamos
    const hasWf = await execBin('which', ['wf-recorder'], 2000);
    if (!hasWf.ok) return { off: true };
    const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
    const file = path.join(dir, `Capri Clip ${stamp}.mp4`);
    const child = spawn('wf-recorder', ['-f', file], { stdio: 'ignore' });
    setTimeout(() => {
      try { child.kill('SIGINT'); } catch {}
    }, 15000);
    return { ok: true };
  }

  if (what === 'record') {
    const hasWf = await execBin('which', ['wf-recorder'], 2000);
    if (!hasWf.ok) return { off: true };
    const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
    const file = path.join(dir, `Capri ${stamp}.mp4`);
    recorderProc = spawn('wf-recorder', ['-f', file], { stdio: 'ignore' });
    recorderProc.on('exit', () => {
      recorderProc = null;
    });
    recorderProc.on('error', () => {
      recorderProc = null;
    });
    return { ok: true };
  }

  return { ok: false };
}

module.exports = {
  outputs,
  useOutput,
  mic,
  radio,
  usbDrives,
  eject,
  brightness,
  gameBar,
};
