// Browser checks for Firefly jar; scripts/demos-e2e.mjs says how they are run.
export const ready = "!!(window.__PIXI_APP__ && document.querySelector('#stage canvas') && __PIXI_APP__.stage.children.length >= 7)";

// The fireflies' places on the page, from the scene the program built (the jar is the first child).
const fireflies = (page) =>
  page.eval(`(() => {
    const canvas = document.querySelector('#stage canvas').getBoundingClientRect();
    const k = canvas.width / 360;
    return __PIXI_APP__.stage.children.slice(1).filter((c) => c.alpha > 0.5).map((c) => ({ x: canvas.left + c.x * k, y: canvas.top + c.y * k }));
  })()`);

export async function interact(page, { sleep }) {
  await sleep(1500);
  const box = await page.box("#stage");
  const [target] = await fireflies(page);
  await page.click(target.x, target.y);
  await sleep(600);
}

export async function check(page, { sleep }) {
  await sleep(600);
  await page.box("#stage");
  // Click until a firefly is hit: a blinking firefly can be dim at the moment it is chosen, so a miss is retried.
  let tries = 0;
  while (Number(await page.eval("document.querySelector('#caught').textContent")) < 1) {
    if (++tries > 12) throw new Error("clicking fireflies caught none in 12 tries");
    const [target] = await fireflies(page);
    if (target) await page.click(target.x, target.y);
    await sleep(250);
  }
  await page.eval("document.querySelector('#catch-one').click()");
  const caught = Number(await page.eval("document.querySelector('#caught').textContent"));
  if (caught < 2) throw new Error(`Catch one should raise the count to 2, it is ${caught}`);
  await page.waitFor("Number(document.querySelector('#missed').textContent) >= 1", 20000);
  const missed = Number(await page.eval("document.querySelector('#missed').textContent"));
  await page.eval("document.querySelector('#restart').click()");
  const after = await page.eval("document.querySelector('#caught').textContent + '/' + document.querySelector('#missed').textContent");
  if (after !== "0/0") throw new Error(`Restart left caught/missed at ${after}`);
  return `caught ${caught} (one by mouse, one by button), missed ${missed} after waiting, restart back to 0/0`;
}
