// Sonido corto de aviso, generado con Web Audio (sin archivos de audio).
let context = null;

function audio() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return null;
  context ??= new Context();
  if (context.state === "suspended") context.resume().catch(() => {});
  return context;
}

// El navegador no deja sonar nada hasta que la persona interactúa con la página.
// Se prepara el audio en su primer clic o tecla, por si recargó la página.
export function prepareChime() {
  const unlock = () => {
    try {
      audio();
    } catch {
      // Sin audio la alerta igual se ve en pantalla.
    }
  };
  window.addEventListener("pointerdown", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });
  return () => {
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
}

export function playChime() {
  try {
    const ctx = audio();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Dos notas suaves (la y mi): suena a aviso, no a error.
    [
      [880, 0],
      [1318.5, 0.15],
    ].forEach(([frequency, delay]) => {
      const tone = ctx.createOscillator();
      const volume = ctx.createGain();
      tone.type = "sine";
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, now + delay);
      volume.gain.exponentialRampToValueAtTime(0.2, now + delay + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.5);
      tone.connect(volume).connect(ctx.destination);
      tone.start(now + delay);
      tone.stop(now + delay + 0.55);
    });
  } catch {
    // Sin audio la alerta igual se ve en pantalla.
  }
}
