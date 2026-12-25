// Browser checks for Find the city; scripts/demos-e2e.mjs says how they are run.
export const ready = "/^Where is /.test(document.querySelector('#city').textContent) && document.querySelectorAll('#map .leaflet-ink-pane path').length > 100";
export const settle = 1300;

const note = (page) => page.eval("document.querySelector('#note').textContent");
const tiles = (page) => page.eval("document.querySelectorAll('#map path.hex').length");

async function clickMap(page, fx, fy) {
  const box = await page.box("#map");
  await page.click(box.x + box.width * fx + 0.3, box.y + box.height * fy + 0.6);
}

export async function interact(page, { sleep }) {
  await clickMap(page, 0.62, 0.62);
  await sleep(300);
  await clickMap(page, 0.45, 0.35);
}

export async function check(page, { sleep }) {
  // Notes every call the program makes to h3-js: where the click was, and which places were compared.
  await page.eval(`(() => {
    window.calls = [];
    const [cell, far] = [h3.latLngToCell, h3.greatCircleDistance];
    h3.latLngToCell = (lat, lng, res) => { calls.push({ lat, lng, res }); return cell(lat, lng, res); };
    h3.greatCircleDistance = (a, b, unit) => { const km = far(a, b, unit); calls.push({ from: [...a], to: [...b], km }); return km; };
  })()`);
  await clickMap(page, 0.2, 0.75);
  await sleep(200);
  const said = await note(page);
  const [distance] = await page.eval("calls.filter((c) => c.km)");
  const shown = Number(/([\d,]+) km away, to the (north|south|east|west)/.exec(said)?.[1].replace(",", ""));
  // The haversine formula, worked out here and not by h3-js.
  const r = (d) => (d * Math.PI) / 180;
  const [[la1, lo1], [la2, lo2]] = [distance.from, distance.to];
  const a = Math.sin(r(la2 - la1) / 2) ** 2 + Math.cos(r(la1)) * Math.cos(r(la2)) * Math.sin(r(lo2 - lo1) / 2) ** 2;
  const km = 2 * 6371 * Math.asin(Math.sqrt(a));
  if (Math.abs(km - shown) > km * 0.01 + 2) throw new Error(`the page says "${said}", the distance is ${km.toFixed(0)} km`);
  if ((await tiles(page)) !== 1) throw new Error("the first guess should lay one hexagon");

  let found = false;
  for (let i = 0; i < 5 && !found; i++) {
    await sleep(900);
    await clickMap(page, 0.3 + i * 0.1, 0.4);
    found = /There it is|This is/.test(await note(page));
  }
  if (!found) throw new Error(`six guesses should end the round: "${await note(page)}"`);
  const laid = await tiles(page);
  await clickMap(page, 0.5, 0.5);
  if ((await tiles(page)) !== laid) throw new Error("a click after the end still laid a hexagon");
  const sizes = await page.eval("calls.filter((c) => c.res !== undefined).map((c) => c.res)");

  const city = await page.eval("document.querySelector('#city').textContent");
  await page.eval("document.querySelector('#next').click()");
  await sleep(200);
  const other = await page.eval("document.querySelector('#city').textContent");
  if (other === city || (await tiles(page)) !== 0) throw new Error("Another city did not start a new round");
  return `the first guess was ${shown} km away as the haversine formula says, the round ended with ${laid} hexagons, grid sizes used ${[...new Set(sizes)]}`;
}
