// Browser checks for Hexagon map; scripts/demos-e2e.mjs says how they are run.
export const ready = "!!(window.L && window.h3 && document.querySelector('#stage .leaflet-pane') && /land shapes loaded/.test(document.querySelector('#note').textContent))";

const text = (page, id) => page.eval(`document.querySelector('#${id}').textContent`);
const paths = (page) => page.eval("document.querySelectorAll('#stage path.leaflet-interactive').length");

async function pick(page, place) {
  await page.eval(`(() => { const s = document.querySelector('#place'); s.value = ${JSON.stringify(place)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
}

export async function interact(page, { sleep }) {
  await pick(page, "Lisbon");
  await sleep(800);
}

export async function check(page, { sleep }) {
  const land = await paths(page);
  if (land < 100) throw new Error(`the land outline should be drawn as more than 100 shapes, found ${land}`);

  // A place whose coordinates are known: the bindings must agree with h3-js called directly from the page.
  await pick(page, "Chennai");
  await sleep(500);
  const cell = await text(page, "cell");
  const expected = await page.eval("h3.latLngToCell(13.08, 80.27, 2)");
  if (cell !== expected) throw new Error(`Chennai at resolution 2: the page says ${cell}, h3-js says ${expected}`);
  const drawn = (await paths(page)) - land;
  if (drawn !== 7) throw new Error(`a hexagon and its six neighbours make 7 shapes, found ${drawn}`);

  // The resolution slider redraws the same place at a finer grid.
  await page.eval("(() => { const r = document.querySelector('#res'); r.value = 4; r.dispatchEvent(new Event('input', { bubbles: true })); })()");
  const fine = await text(page, "cell");
  const expectedFine = await page.eval("h3.latLngToCell(13.08, 80.27, 4)");
  if (fine !== expectedFine) throw new Error(`resolution 4: the page says ${fine}, h3-js says ${expectedFine}`);
  const cells = await text(page, "cells");
  if (cells !== String(await page.eval("h3.getNumCells(4)"))) throw new Error(`cells on Earth at resolution 4: ${cells}`);

  // A real click on the map gives a point and a cell for it.
  const box = await page.box("#stage");
  await page.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await sleep(300);
  const point = await text(page, "point");
  if (!/^-?\d+\.\d\d, -?\d+\.\d\d$/.test(point)) throw new Error(`the point readout says: ${point}`);
  const clicked = await text(page, "cell");
  if (!/^[0-9a-f]{15}$/.test(clicked)) throw new Error(`the cell readout says: ${clicked}`);
  return `Chennai matches h3-js at resolution 2 (${cell}) and 4 (${fine}), 7 shapes drawn, a click at ${point} gave ${clicked}`;
}
