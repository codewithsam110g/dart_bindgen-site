// Browser checks for Music box; scripts/demos-e2e.mjs says how they are run.
export const ready = "!!(window.Tone && document.querySelector('#stage canvas')?.width && document.querySelector('#auld[aria-pressed=true]'))";
export const settle = 700;

const press = (page, id) => page.eval(`document.querySelector('#${id}').click()`);
const note = (page) => page.eval("document.querySelector('#note').textContent");
const played = (page) => page.eval("window.plucked.slice()");

// A place on the disc, as the page sees it: the disc's middle is at 300, 318 of 640.
async function onDisc(page) {
  const box = await page.box("#stage");
  return (angle, radius) => [box.x + (box.width * (300 + radius * Math.cos(angle))) / 640 + 0.3, box.y + (box.height * (318 + radius * Math.sin(angle))) / 640 + 0.4];
}

// Turns the disc by hand and brings it to a stop.
async function turn(page, sleep, from, by, steps) {
  const at = await onDisc(page);
  await page.mouse("mousePressed", ...at(from, 150));
  for (let i = 1; i <= steps; i++) {
    const [x, y] = at(from + (by * i) / steps, 150);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 });
    await sleep(16);
  }
  await sleep(400);
  const end = at(from + by, 150);
  await page.mouse("mouseReleased", ...end);
}

export async function interact(page) {
  await press(page, "jasmine");
  await press(page, "run");
}

export async function check(page, { sleep }) {
  // Notes every note that Tone.js is asked to play, and for when.
  await page.eval(`(() => {
    window.plucked = [];
    for (const name of ["FMSynth", "MembraneSynth"]) {
      const own = Tone[name].prototype, play = own.triggerAttackRelease;
      own.triggerAttackRelease = function (note, length, time) { plucked.push({ note, time }); return play.call(this, note, length, time); };
    }
  })()`);
  await page.eval("document.querySelector('#speed').value = 2");
  // The number of pins follows every change, and choosing a disc does not start it.
  const pins = {};
  for (const id of ["jasmine", "rain", "empty", "auld"]) {
    await press(page, id);
    pins[id] = parseInt(await note(page)) || await note(page);
  }
  await sleep(400);
  if (pins.jasmine !== 25 || pins.rain !== 39 || !/^An empty disc/.test(pins.empty) || pins.auld !== 22) throw new Error(`pins shown for each disc: ${JSON.stringify(pins)}`);
  if ((await played(page)).length) throw new Error("choosing a disc started it");
  await press(page, "run");
  await page.waitFor("plucked.filter((p) => !['A5', 'C2'].includes(p.note)).length >= 8", 12000);
  const tune = (await played(page)).filter((p) => !["A5", "C2"].includes(p.note));
  const notes = tune.slice(0, 8).map((p) => p.note).join(" ");
  if (notes !== "F4 F4 F4 A4 G4 F4 G4 A4") throw new Error(`Auld Lang Syne should begin F4 F4 F4 A4 G4 F4 G4 A4, it began ${notes}`);
  // The rhythm, once the disc is up to speed: the sixth note comes three steps after the fifth, the
  // seventh one step after the sixth.
  const [a, b, c] = tune.slice(4).map((p) => p.time);
  if (Math.abs((b - a) / (c - b) - 3) > 0.35) throw new Error(`the rhythm is off: ${(b - a).toFixed(3)} s, then ${(c - b).toFixed(3)} s`);

  // The teeth of the comb stay on the comb, also when frames are slow: nothing steel-coloured above it.
  await page.eval("(() => { window.realFrame = requestAnimationFrame; let last = 0; window.requestAnimationFrame = (f) => realFrame(function wait(t) { t - last < 45 ? realFrame(wait) : f((last = t)); }); })()");
  let stray = 0;
  for (let i = 0; i < 20; i++) {
    stray = Math.max(stray, await page.eval(`(() => {
      const c = document.querySelector('#stage canvas'), k = c.width / 640;
      const d = c.getContext('2d').getImageData(380 * k, 120 * k, 200 * k, 150 * k).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 2] > d[i] && d[i + 2] > 200) n++;
      return n;
    })()`));
    await sleep(80);
  }
  await page.eval("window.requestAnimationFrame = window.realFrame");
  if (stray > 20) throw new Error(`the teeth of the comb reach far above it in slow frames (${stray} pixels)`);

  // One pin of our own in an empty disc; turned past the comb and back it is plucked twice more.
  await press(page, "run");
  await press(page, "empty");
  await sleep(1500);
  await page.eval("plucked.length = 0");
  const at = await onDisc(page);
  await page.click(...at(-0.5, 84 + 18.6 * 5));
  if (!/^One pin/.test(await page.eval("document.querySelector('#note').textContent"))) throw new Error("clicking a hole did not put a pin in it");
  await turn(page, sleep, -2, 0.9, 20);
  const forth = (await played(page)).length;
  await turn(page, sleep, -1.1, -0.9, 20);
  const back = await played(page);

  if (forth !== 2 || back.length !== 3 || new Set(back.map((p) => p.note)).size !== 1) throw new Error(`one pin, forth and back: ${forth} then ${back.length} notes, ${JSON.stringify(back.map((p) => p.note))}`);
  return `the tune began ${notes} in the right rhythm; one pin (${back[0].note}) was plucked by hand forwards and backwards; audio ${await page.eval("Tone.getContext().state")}`;
}
