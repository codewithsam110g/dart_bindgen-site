// Browser checks for Wobbly planet; scripts/demos-e2e.mjs says how they are run.
export const ready = "!!(document.querySelector('#stage canvas') && /vertices/.test(document.querySelector('#note').textContent))";

// The planet's picture as a data URL, taken in the frame that has just been drawn.
const picture = (page) =>
  page.eval("new Promise((resolve) => requestAnimationFrame(() => resolve(document.querySelector('#stage canvas').toDataURL())))");

export async function interact(page, { sleep }) {
  const box = await page.box("#stage");
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x + box.width * 0.62, y: box.y + box.height * 0.4 });
  await sleep(500);
}

export async function check(page, { sleep }) {
  const vertices = () => page.eval("Number(document.querySelector('#note').textContent.match(/^(\\d+) vertices/)[1])");
  const first = await vertices();
  if (first !== 2160) throw new Error(`detail 5 should give 2160 vertices, the page says ${first}`);
  const a = await picture(page);
  await sleep(400);
  const b = await picture(page);
  if (a.length < 5000) throw new Error(`the canvas looks empty (${a.length} bytes as a picture)`);
  if (a === b) throw new Error("the planet did not change between two frames");
  await page.eval("(() => { const r = document.querySelector('#detail'); r.value = 2; r.dispatchEvent(new Event('input', { bubbles: true })); })()");
  const coarse = await vertices();
  if (coarse !== 540) throw new Error(`detail 2 should give 540 vertices, the page says ${coarse}`);
  const out = await page.eval("document.querySelector('#detail-out').textContent");
  if (out !== "2") throw new Error(`the detail readout says ${out}`);
  await sleep(300);
  const c = await picture(page);
  if (c.length < 5000) throw new Error("the canvas went empty after changing the detail");
  return `2160 vertices at detail 5, 540 at detail 2, the picture changes from frame to frame (${a.length} bytes)`;
}
