// Browser checks for Beat pad; scripts/demos-e2e.mjs says how they are run.
export const ready = "!!(window.Howl && document.querySelector('.pad') && !document.querySelector('.pad').disabled)";

// The sounds last under half a second, so the photograph is taken at once.
export const settle = 30;

// Presses the Q and D keys, so two pads are lit when the picture is taken.
export async function interact(page) {
  await page.key("q");
  await page.key("d");
}

export async function check(page, { sleep }) {
  await page.key("q");
  if ((await page.eval("document.querySelector('#hits').textContent")) !== "1") throw new Error("pressing Q should play the kick");
  if (!(await page.eval("document.querySelector('[data-sound=kick]').classList.contains('playing')"))) throw new Error("the kick pad should light up while it plays");
  await page.eval("document.querySelector('[data-sound=snare]').click()");
  if ((await page.eval("document.querySelector('#hits').textContent")) !== "2") throw new Error("clicking the snare pad should count a second hit");
  const id = Number(await page.eval("document.querySelector('#last').textContent"));
  if (!(id >= 1)) throw new Error(`the last sound id should be a number, the page says ${id}`);

  // A sound's end event arrives with its id, and the pad goes dark again.
  await page.waitFor("!document.querySelector('[data-sound=kick]').classList.contains('playing') && !document.querySelector('[data-sound=snare]').classList.contains('playing')", 8000);

  // The speed slider writes the rate and the program reads it back through the other overload.
  await page.eval("(() => { const r = document.querySelector('#speed'); r.value = 1.5; r.dispatchEvent(new Event('input', { bubbles: true })); })()");
  const speed = await page.eval("document.querySelector('#speed-out').textContent");
  if (speed !== "1.50") throw new Error(`the speed readout says ${speed}, expected 1.50`);
  const state = await page.eval("Howler.ctx ? Howler.ctx.state : 'no audio context'");
  return `two hits (key and click), sound id ${id}, pads went dark on the end events, speed read back as ${speed}, audio context ${state}`;
}
