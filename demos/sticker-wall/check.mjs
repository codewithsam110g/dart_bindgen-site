// Browser checks for Sticker wall; scripts/demos-e2e.mjs says how they are run.
export const ready = "/^Peel a sticker/.test(document.querySelector('#note').textContent)";
export const settle = 60;

const kept = (page) => page.eval("JSON.parse(localStorage.getItem('sticker-wall') ?? 'null')");
const press = (page, id) => page.eval(`document.querySelector('#${id}').click()`);

// From the picture's own units, 720 by 640, to the page.
async function onDesk(page) {
  const box = await page.box("#stage");
  return (x, y) => [box.x + (box.width * x) / 720 + 0.3, box.y + (box.height * y) / 640 + 0.6];
}

async function carry(page, sleep, from, to, { letGo = true } = {}) {
  const at = await onDesk(page);
  await page.mouse("mousePressed", ...at(...from));
  for (let i = 1; i <= 14; i++) {
    const [x, y] = at(from[0] + ((to[0] - from[0]) * i) / 14, from[1] + ((to[1] - from[1]) * i) / 14);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 });
    await sleep(16);
  }
  if (!letGo) return;
  await sleep(300);
  await page.mouse("mouseReleased", ...at(...to));
}

export async function interact(page, { sleep }) {
  await carry(page, sleep, [303, 583], [330, 110]);
  await carry(page, sleep, [530, 500], [560, 320], { letGo: false });
}

export async function check(page, { sleep }) {
  // A browser that was here before starts with its own stickers, so begin with the first three.
  await page.eval("localStorage.removeItem('sticker-wall')");
  await page.send("Page.reload");
  await sleep(300);
  await page.waitFor(ready, 20000);

  // The banana from the sheet lands where it is let go, turned by the way it was dragged.
  await carry(page, sleep, [190, 503], [300, 130]);
  let wall = await kept(page);
  const banana = wall?.find((s) => s.name === "banana");
  if (wall?.length !== 4 || !banana) throw new Error(`four stickers should be on the lid: ${JSON.stringify(wall)}`);
  if (Math.hypot(banana.x - 300, banana.y - 130) > 45 || Math.abs(banana.angle) < 0.05) throw new Error(`the banana is at ${banana.x.toFixed(0)}, ${banana.y.toFixed(0)}, turned ${banana.angle.toFixed(2)}`);

  // The name tag is pulled over the edge of the lid, and it is gone.
  await carry(page, sleep, [430, 290], [700, 560]);
  wall = await kept(page);
  if (wall.length !== 3 || wall.some((s) => s.name === "name tag")) throw new Error(`the name tag should be gone: ${wall.map((s) => s.name)}`);

  // The saved picture is a PNG of the lid.
  await page.eval("HTMLAnchorElement.prototype.click = function () { window.saved = { name: this.download, href: this.href }; }");
  await press(page, "save");
  const picture = await page.eval("new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve({ name: saved.name, width: i.width, height: i.height, png: saved.href.startsWith('data:image/png') }); i.onerror = reject; i.src = saved.href; })");
  if (!picture.png || picture.width < 1400 || picture.name !== "sticker-wall.png") throw new Error(`the saved picture: ${JSON.stringify(picture)}`);

  // The lid is still like this after a reload, and Clean empties it.
  await page.send("Page.reload");
  await sleep(300);
  await page.waitFor(ready, 20000);
  if ((await kept(page)).length !== 3) throw new Error("the lid was not kept over a reload");
  await press(page, "clean");
  await sleep(100);
  if ((await kept(page)).length !== 0) throw new Error("Clean the lid left something on it");
  return `the banana was stuck at ${banana.x.toFixed(0)}, ${banana.y.toFixed(0)}, the name tag thrown away, a PNG of ${picture.width} by ${picture.height} saved, the lid kept over a reload`;
}
