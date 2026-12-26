// The sound for a new order: two short notes made in the browser, so there
// is no file to load. A browser plays sound only after a press on the page.

let context: AudioContext | undefined;

/** Whether the page has been pressed, so sound may play. */
export const pressedBefore = () =>
  typeof navigator !== "undefined" &&
  navigator.userActivation?.hasBeenActive === true;

/**
 * Gets sound ready. Call it from a press. False where the browser has no
 * sound or still holds it back.
 */
export async function unlockSound() {
  try {
    context ??= new AudioContext();
    if (context.state !== "running") await context.resume();
    return context.state === "running";
  } catch {
    return false;
  }
}

/** Plays the two notes once. Silent until `unlockSound` has succeeded. */
export function ring() {
  const audio = context;
  if (audio?.state !== "running") return;
  const start = audio.currentTime;
  for (const [index, pitch] of [880, 1175].entries()) {
    const note = audio.createOscillator();
    const volume = audio.createGain();
    const at = start + index * 0.22;
    note.frequency.value = pitch;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.4, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
    note.connect(volume).connect(audio.destination);
    note.start(at);
    note.stop(at + 0.21);
  }
}
