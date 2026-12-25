// Browser checks for Sort race; scripts/demos-e2e.mjs says how they are run.
export const ready = "document.querySelectorAll('#stage canvas[style]').length === 4";
export const settle = 900;

// The heights of the bars of one row, as chart.js holds them.
const heights = (page, row) =>
  page.eval(`Chart.getChart(document.querySelectorAll('#stage canvas')[${row}]).data.datasets[0].data.map(([from, to]) => to - from)`);
const counts = (page) => page.eval("[...document.querySelectorAll('#stage output')].map((o) => parseInt(o.textContent))");
const note = (page) => page.eval("document.querySelector('#note').textContent");
const label = (page) => page.eval("document.querySelector('#start').textContent");
const press = (page, id) => page.eval(`document.querySelector('#${id}').click()`);
const rising = (v) => v.every((h, i) => i === 0 || v[i - 1] <= h + 1e-6);

// Draws one hill across the second row, with the pointer at fractions of a pixel.
async function drawHill(page) {
  const box = await page.box("#stage .row:nth-child(2) canvas");
  const at = (t) => [box.x + box.width * t + 0.3, box.y + box.height * (0.9 - 0.7 * Math.sin(t * Math.PI)) + 0.4];
  await page.mouse("mousePressed", ...at(0.01));
  for (let i = 1; i <= 30; i++) {
    const [x, y] = at(0.01 + (i / 30) * 0.98);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 });
  }
  const drawn = await heights(page, 3);
  await page.mouse("mouseReleased", ...at(0.99));
  return drawn;
}

export async function interact(page) {
  await drawHill(page);
  await press(page, "start");
}

export async function check(page, { sleep }) {
  const drawn = await drawHill(page);
  if (!(drawn[24] > drawn[2] * 2 && drawn[24] > drawn[45] * 2)) throw new Error(`the hill was not drawn in the last row: ${drawn.map(Math.round)}`);
  // Drawing sets the bars and starts nothing.
  await sleep(500);
  if ((await counts(page)).some((n) => n > 0) || (await label(page)) !== "Start") throw new Error("drawing started the sorting");
  await press(page, "start");
  if ((await label(page)) !== "Stop") throw new Error("the button should say Stop while the rows sort");
  await page.waitFor("/first/.test(document.querySelector('#note').textContent)", 8000);
  await press(page, "start");
  if ((await label(page)) !== "Again") throw new Error("the button should say Again after it was stopped");

  // Which one is done first depends on the order.
  const first = {};
  for (const id of ["almost", "upside-down"]) {
    await press(page, id);
    await sleep(200);
    if ((await counts(page)).some((n) => n > 0)) throw new Error(`choosing "${id}" started the sorting`);
    await press(page, "start");
    await page.waitFor("/first/.test(document.querySelector('#note').textContent)", 8000);
    first[id] = (await note(page)).split(" is ")[0];
  }
  if (first.almost !== "Insertion sort" || first["upside-down"] !== "Merge sort") throw new Error(`done first: ${JSON.stringify(first)}`);

  // Upside down, bubble sort has to compare every pair of the 48 bars.
  await page.waitFor("[...document.querySelectorAll('#stage output')][0].textContent === '1128 comparisons'", 12000);
  await sleep(700);
  for (let row = 0; row < 4; row++) {
    if (!rising(await heights(page, row))) throw new Error(`row ${row + 1} is not sorted`);
  }
  return `a hill was drawn, and all four rows ended up sorted; almost sorted, ${first.almost} is first, upside down, ${first["upside-down"]}; comparisons ${await counts(page)}`;
}
