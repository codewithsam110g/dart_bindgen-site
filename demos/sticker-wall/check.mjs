// Browser checks for Sticker wall; scripts/demos-e2e.mjs says how they are run.
export const ready = "window.Konva && Konva.stages.length === 1 && document.querySelector('#stage canvas') && document.querySelector('#layout').value.length > 0";

const layout = (page) => page.eval("JSON.parse(document.querySelector('#layout').value)");

// A point (as fractions of the stage) at least 80 units away from every sticker, so that a click there
// stamps a new one instead of selecting an old one or grabbing its resize handles.
async function emptySpot(page, candidates) {
  const taken = (await layout(page)).children.map((child) => [child.attrs.x, child.attrs.y]);
  const free = candidates.find(([u, v]) => taken.every(([x, y]) => Math.hypot(x - u * 480, y - v * 360) > 80));
  if (!free) throw new Error("no empty spot left on the wall for a click");
  return free;
}

// Stamps a circle, a square and two stars, so the wall has something on it.
export async function interact(page, { sleep }) {
  await page.eval("document.querySelector('#sticker-circle').click()");
  await page.eval("document.querySelector('#stamp').click()");
  await page.eval("document.querySelector('#sticker-square').click()");
  await page.eval("document.querySelector('#stamp').click()");
  await page.eval("document.querySelector('#sticker-star').click()");
  const box = await page.box("#stage");
  const spots = [0.3, 0.7, 0.5, 0.15, 0.85].flatMap((u) => [0.3, 0.65, 0.5, 0.2, 0.8].map((v) => [u, v]));
  for (let stamped = 2; stamped < 4; stamped++) {
    const [u, v] = await emptySpot(page, spots);
    await page.click(box.x + box.width * u, box.y + box.height * v);
    await page.waitFor(`JSON.parse(document.querySelector('#layout').value).children.length === ${stamped + 1}`, 5000);
  }
  await sleep(300);
}

export async function check(page, helpers) {
  await interact(page, helpers);
  const wall = await layout(page);
  const count = Number(await page.eval("document.querySelector('#count').textContent"));
  if (count !== 4 || wall.children.length !== 4) throw new Error(`expected 4 stickers, the page says ${count} and the layout holds ${wall.children.length}`);
  const kinds = wall.children.map((child) => child.className).sort().join(",");
  if (kinds !== "Circle,Rect,Star,Star") throw new Error(`unexpected stickers: ${kinds}`);

  // Drag the last star to the right; the layout must record the move (a dragend that bubbled to the stage).
  const box = await page.box("#stage");
  const last = wall.children.at(-1).attrs;
  const scale = box.width / 480;
  const fromX = box.x + last.x * scale;
  const fromY = box.y + last.y * scale;
  const toward = last.x > 240 ? -70 : 70;
  await page.drag(fromX, fromY, fromX + toward, fromY + 20);
  await page.waitFor("(() => { const c = JSON.parse(document.querySelector('#layout').value).children; return c.length === 4; })()");
  const moved = (await layout(page)).children[3];
  if (moved.className !== "Star" || Math.abs(moved.attrs.x - last.x) < 20) throw new Error(`the dragged star did not move in the layout (x was ${last.x})`);

  // Round trip: clear, load the saved text back, and the same four stickers return.
  const saved = await page.eval("document.querySelector('#layout').value");
  await page.eval("document.querySelector('#clear').click()");
  if ((await page.eval("document.querySelector('#count').textContent")) !== "0") throw new Error("Clear did not empty the wall");
  await page.eval(`(() => { document.querySelector('#layout').value = ${JSON.stringify(saved)}; document.querySelector('#load').click(); })()`);
  if ((await page.eval("document.querySelector('#count').textContent")) !== "4") throw new Error("loading the saved layout did not bring back four stickers");
  await page.eval("(() => { document.querySelector('#layout').value = 'not json'; document.querySelector('#load').click(); })()");
  const note = await page.eval("document.querySelector('#note').textContent");
  if (!/not a saved layout/.test(note)) throw new Error(`bad text should be refused, the page says: ${note}`);
  return `4 stickers (${kinds}), a star dragged by ${Math.round(Math.abs(moved.attrs.x - last.x))} units, saved layout cleared and loaded back, bad text refused`;
}
