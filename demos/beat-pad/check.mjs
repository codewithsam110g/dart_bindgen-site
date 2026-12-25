// Browser checks for Beat pad; scripts/demos-e2e.mjs says how they are run.
export const ready = "!!(window.Howl && document.querySelector('.pad') && !document.querySelector('.pad').disabled)";

// A pad stays down for a tenth of a second, so the photograph is taken at once.
export const settle = 20;

const marks = (page) => page.eval("document.querySelectorAll('#strip i').length / 3");
const down = (page, sound) => page.eval(`document.querySelector('[data-sound="${sound}"]').classList.contains('down')`);
const press = (page, id) => page.eval(`document.querySelector('${id}').click()`);

export async function interact(page) {
  const pad = await page.box("[data-sound=clap]");
  await page.mouse("mousePressed", pad.x + pad.width / 2, pad.y + pad.height / 2);
}

export async function check(page, { sleep }) {
  // Counts what howler is asked to play.
  await page.eval("(() => { window.played = []; const play = Howl.prototype.play; Howl.prototype.play = function (name) { played.push(name); return play.call(this, name); }; })()");
  const ready = await marks(page);
  if (ready < 20) throw new Error(`the ready-made loop should be on the strip, it has ${ready} marks`);

  // A pad plays its own sound and starts nothing else.
  await page.key("w");
  await sleep(700);
  if ((await page.eval("played.join()")) !== "snare") throw new Error(`one key should play one sound, howler played ${await page.eval("played.join()")}`);

  // Take the ready-made layers off, so that only what is played here is in the loop.
  while ((await marks(page)) > 0) await press(page, "#undo");
  await page.eval("(() => { const t = document.querySelector('#tempo'); t.value = 140; })()");
  await press(page, "#record");
  const box = await page.box("[data-sound=bell]");
  await page.mouse("mousePressed", box.x + box.width / 2 + 0.3, box.y + box.height / 2 + 0.6);
  if (!(await down(page, "bell"))) throw new Error("the pad did not go down under the pointer");
  await page.mouse("mouseReleased", box.x + box.width / 2, box.y + box.height / 2);
  if (await down(page, "bell")) throw new Error("the pad stayed down after the pointer let go");
  await sleep(500);
  await page.key("a");
  await press(page, "#record");
  if ((await marks(page)) !== 2) throw new Error(`two strokes should make two marks, there are ${await marks(page)}`);

  // Two bars at 140 beats a minute last 3.4 s, so both strokes come back within that time, once each round.
  const before = await page.eval("played.length");
  await page.waitFor("document.querySelector('[data-sound=bell]').classList.contains('down')", 5000).catch(() => undefined);
  await page.waitFor(`played.length >= ${before + 4}`, 9000);
  const loop = (await page.eval("played")).slice(before, before + 4);
  if (loop.filter((name) => name === "bell").length !== 2 || loop.filter((name) => name === "clap").length !== 2) throw new Error(`the loop played ${loop}`);

  await press(page, "#undo");
  if ((await marks(page)) !== 0) throw new Error("the last layer did not come off");
  await sleep(200);
  const silent = await page.eval("played.length");
  await sleep(3600);
  if ((await page.eval("played.length")) !== silent) throw new Error("an empty loop still plays");
  return `${ready} marks in the ready-made loop; two recorded strokes came back twice (${loop}); the layer came off and it was silent`;
}
