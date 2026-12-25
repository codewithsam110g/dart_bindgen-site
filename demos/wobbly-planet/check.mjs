// Browser checks for Wobbly planet; scripts/demos-e2e.mjs says how they are run.
export const ready = "!!(document.querySelector('#stage canvas') && document.querySelector('#stage canvas').width > 100)";
export const settle = 350;

const note = (page) => page.eval("document.querySelector('#note').textContent");

// The picture that has just been drawn, 160 pixels wide: the moon (the only strong yellow) as a
// place on the page, and the whole picture as numbers to compare.
const look = (page) =>
  page.eval(`new Promise((resolve) => requestAnimationFrame(() => {
    const canvas = document.querySelector('#stage canvas');
    const small = Object.assign(document.createElement('canvas'), { width: 160, height: 160 });
    const pen = small.getContext('2d');
    pen.drawImage(canvas, 0, 0, 160, 160);
    const d = pen.getImageData(0, 0, 160, 160).data;
    let n = 0, x = 0, y = 0, drawn = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 200) drawn++;
      if (d[i + 3] > 200 && d[i] > 90 && d[i] > d[i + 2] * 1.9 && d[i + 1] > d[i + 2] * 1.5 && d[i] > d[i + 1]) { n++; x += (i / 4) % 160; y += Math.floor(i / 640); }
    }
    const box = canvas.getBoundingClientRect();
    resolve({ drawn, moon: n > 60 ? { x: box.x + (x / n / 160) * box.width, y: box.y + (y / n / 160) * box.height } : null });
  }))`);

const move = (page, x, y, down) =>
  page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: down ? "left" : "none", buttons: down ? 1 : 0 });

// Waits for the moon to come out, picks it up, carries it to a place on the board and throws it.
async function throwMoon(page, sleep, [fx, fy], [vx, vy]) {
  const box = await page.box("#stage");
  let moon = null;
  for (let i = 0; i < 100 && !/Now throw/.test(await note(page)); i++) {
    ({ moon } = await look(page));
    if (moon) {
      await move(page, moon.x, moon.y);
      await page.mouse("mousePressed", moon.x, moon.y);
      if (/Now throw/.test(await note(page))) break;
      await page.mouse("mouseReleased", moon.x, moon.y);
    }
    await sleep(120);
  }
  if (!moon) throw new Error("the moon was not found in the picture");
  const to = { x: box.x + box.width * fx + 0.4, y: box.y + box.height * fy + 0.7 };
  for (let i = 1; i <= 10; i++) {
    await move(page, moon.x + ((to.x - moon.x) * i) / 10, moon.y + ((to.y - moon.y) * i) / 10, true);
    await sleep(16);
  }
  await sleep(250);
  for (let i = 1; i <= 6; i++) {
    await move(page, to.x + vx * i, to.y + vy * i, true);
    await sleep(16);
  }
  await page.mouse("mouseReleased", to.x + vx * 6, to.y + vy * 6);
}

export async function interact(page, { sleep }) {
  await throwMoon(page, sleep, [0.36, 0.36], [0, 0]);
  await page.waitFor("/down/.test(document.querySelector('#note').textContent)", 5000);
}

export async function check(page, { sleep }) {
  const { drawn } = await look(page);
  if (drawn < 4000) throw new Error(`the planet covers only ${drawn} of 25600 pixels`);

  // Let go over the middle, the moon falls straight down.
  await throwMoon(page, sleep, [0.45, 0.45], [0, 0]);
  await page.waitFor("/^Straight down/.test(document.querySelector('#note').textContent)", 6000);

  // Thrown sideways, it goes all the way round. A throw can miss, as it can by hand, so there are three.
  const said = [];
  for (let i = 0; i < 3 && said.at(-1) !== "Once round."; i++) {
    await sleep(2500);
    await throwMoon(page, sleep, [0.12, 0.55], [0, -20]);
    await page.waitFor("/round|down/.test(document.querySelector('#note').textContent)", 8000).catch(() => undefined);
    said.push(await note(page));
  }
  if (said.at(-1) !== "Once round.") throw new Error(`three sideways throws, and none went round: ${said.join(" / ")}`);

  // A coarser planet and a new one are still drawn.
  await page.eval("(() => { const r = document.querySelector('#detail'); r.value = 2; r.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#new').click(); })()");
  await sleep(200);
  const after = await look(page);
  if (after.drawn < 4000) throw new Error("the planet is gone after changing the detail");
  return `a dropped moon landed, one thrown sideways went once round (throw ${said.length}), a new planet was drawn`;
}
