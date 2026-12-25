// Browser checks for Koi pond; scripts/demos-e2e.mjs says how they are run.
export const ready = "!!(window.__PIXI_APP__ && document.querySelector('#stage canvas') && __PIXI_APP__.stage.children[2].children.length >= 5)";
export const settle = 700;

// Where things are, read from the scene the program built. The third layer holds the fish, whose
// last piece is the head; the fourth holds crumbs, rings and leaves, whose faces follow their edges.
const heads = (page) => page.eval("__PIXI_APP__.stage.children[2].children.map((fish) => { const h = fish.children.at(-1); return { x: h.x, y: h.y, size: h.scale.x }; })");
const leaf = (page) => page.eval("(() => { const l = __PIXI_APP__.stage.children[3].children.filter((g) => g.width > 90); return { x: l.at(-1).x, y: l.at(-1).y, turned: l.at(-1).rotation }; })()");
const note = (page) => page.eval("document.querySelector('#note').textContent");
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// The pond's own time. It takes at most 40 ms per frame, so on a machine that draws few frames (a CI
// runner without a graphics chip) the fish are slower than the clock on the wall.
const startClock = (page) =>
  page.eval("(() => { window.pondTime = 0; __PIXI_APP__.ticker.add((ticker) => { window.pondTime += Math.min(ticker.deltaMS, 40); }); })()");
const pondTime = (page) => page.eval("window.pondTime");
async function pondWait(page, sleep, ms) {
  const end = (await pondTime(page)) + ms;
  const limit = Date.now() + 60000;
  while ((await pondTime(page)) < end) {
    if (Date.now() > limit) throw new Error("the pond stands still: no frames for a minute");
    await sleep(20);
  }
}

// Pond units to a place on the page, with a fraction, as real pointers have.
async function toPage(page) {
  const box = await page.box("#stage");
  return (p) => [box.x + (p.x * box.width) / 640 + 0.3, box.y + (p.y * box.height) / 640 + 0.6];
}

// A place in the water away from every fish and from the leaves.
async function openWater(page) {
  const fish = await heads(page);
  let best;
  for (let x = 220; x <= 420; x += 20) {
    for (let y = 220; y <= 420; y += 20) {
      const room = Math.min(...fish.map((f) => far(f, { x, y })));
      if (!best || room > best.room) best = { x, y, room };
    }
  }
  return best;
}

async function feedOnce(page) {
  const at = await toPage(page);
  const spot = await openWater(page);
  if (spot.room > 130) await page.click(...at(spot));
}

export async function interact(page, { sleep }) {
  for (let i = 0; i < 2; i++) {
    await feedOnce(page);
    await sleep(500);
  }
}

export async function check(page, { sleep }) {
  const at = await toPage(page);
  const size = (fish) => fish.reduce((sum, f) => sum + f.size, 0);

  // Crumbs are eaten, and who eats them grows and in the end trusts the pointer.
  const before = await heads(page);
  await startClock(page);
  while (!/trust you/.test(await note(page))) {
    if ((await pondTime(page)) > 25000) throw new Error(`no fish trusts the pointer after 25 s of feeding: "${await note(page)}"`);
    await feedOnce(page);
    await pondWait(page, sleep, 500);
  }
  const fed = await heads(page);
  if (!(size(fed) > size(before) + 0.08)) throw new Error("the fish ate but did not grow");

  // A clap sends them away fast.
  await page.eval("document.querySelector('#clap').click()");
  await pondWait(page, sleep, 250);
  const fled = await heads(page);
  const moved = Math.max(...fled.map((f, i) => far(f, fed[i])));
  if (moved < 30) throw new Error(`after a clap the fastest fish moved ${moved.toFixed(0)} units in a quarter of a second`);

  // A leaf comes along when it is dragged at its edge, and turns.
  const old = await leaf(page);
  const grip = { x: old.x - 22, y: old.y };
  await page.drag(...at(grip), ...at({ x: grip.x - 60, y: grip.y - 90 }), 12);
  await pondWait(page, sleep, 500);
  const now = await leaf(page);
  if (far(old, now) < 15) throw new Error(`the leaf was dragged but moved only ${far(old, now).toFixed(1)} units`);

  await page.eval("document.querySelector('#more').click()");
  const count = (await heads(page)).length;
  if (count !== before.length + 1) throw new Error(`there should be ${before.length + 1} fish, there are ${count}`);
  return `the fish grew and one trusts the pointer, a clap moved one ${moved.toFixed(0)} units, a leaf was dragged ${far(old, now).toFixed(0)} units`;
}
