const patterns = {
  habit: [1],
  payment: [0.84, 0.84],
  card: [1, 0.75, 1],
  income: [1.5, 2],
  reward: [1, 1.25, 1.5],
  streak: [1, 1.25, 1.5, 2],
};
const historyKey = "kakebo.played";

export function silent({ quiet, start, end }, time) {
  if (!quiet) return false;
  return start < end ? time >= start && time < end : time >= start || time < end;
}

export function pending(items, history, now) {
  if (now - history.last < 60000) return [];
  return items.filter((item) => !history.ids.includes(item.id));
}

export function setupAlerts(saved, save) {
  const settings = {
    sound: true, vibrate: false, volume: 45,
    quiet: true, start: "22:00", end: "08:00",
    ...saved,
  };
  const controls = document.querySelector("#sense-audio");
  const status = document.querySelector("#sense-status");
  let context, sample, unread = [], busy = false;
  for (const input of controls.querySelectorAll("input")) {
    const name = input.name;
    const checkbox = input.type === "checkbox";
    if (checkbox) input.checked = settings[name];
    else input.value = settings[name];
    if (name === "vibrate" && !navigator.vibrate) {
      input.disabled = true;
      input.checked = settings.vibrate = false;
      input.parentElement.append(" (no disponible)");
    }
    input.onchange = () => {
      if (!input.validity.valid) {
        input.value = settings[name];
        return;
      }
      settings[name] = checkbox ? input.checked : input.value;
      status.textContent = "";
      save();
    };
  }

  async function play(tone, preview) {
    const rates = patterns[tone];
    const buzz = settings.vibrate && navigator.vibrate(
      rates.length > 1 ? [60, 80, 60] : 60,
    );
    if (!settings.sound || !Number(settings.volume)) return buzz;
    try {
      context ??= new AudioContext();
      await context.resume();
      sample ??= await fetch("assets/aviso.wav")
        .then((response) => response.arrayBuffer())
        .then((bytes) => context.decodeAudioData(bytes));
      if (document.hidden || (!preview && inQuietHours())) return buzz;
      const gain = context.createGain();
      gain.gain.value = settings.volume / 100;
      gain.connect(context.destination);
      const start = context.currentTime;
      rates.forEach((rate, index) => {
        const source = context.createBufferSource();
        source.buffer = sample;
        source.playbackRate.value = rate;
        source.connect(gain);
        source.start(start + index * (tone === "income" ? 0.09 : 0.17));
      });
      return true;
    } catch {
      status.textContent = "No se pudo reproducir el sonido. Revisa los permisos de audio.";
      return buzz;
    }
  }

  function inQuietHours() {
    return silent(settings, new Date().toTimeString().slice(0, 5));
  }
  async function notify(event) {
    if (busy || document.hidden || !unread.length || inQuietHours() ||
        controls.contains(event.target) || event.target.closest("#sense-options")) return;
    busy = true;
    try {
      const history = JSON.parse(localStorage.getItem(historyKey)) || { ids: [], last: 0 };
      const batch = pending(unread, history, Date.now());
      if (!batch.length || !(await play(batch[0].tone, false))) return;
      localStorage.setItem(historyKey, JSON.stringify({
        ids: history.ids.concat(batch.map((item) => item.id)).slice(-200),
        last: Date.now(),
      }));
      document.removeEventListener("click", notify);
    } catch {
      document.removeEventListener("click", notify);
      document.querySelector("#sense-error").hidden = false;
    } finally {
      busy = false;
    }
  }
  document.addEventListener("click", notify);
  document.querySelector("#sense-test").onclick = async () => {
    status.textContent = "";
    if (await play(unread[0]?.tone || "habit", true)) {
      status.textContent ||= "Prueba enviada.";
    } else {
      status.textContent ||= "Activa el sonido con volumen o la vibración para probar.";
    }
  };
  return { settings, update(items) { unread = items; } };
}
