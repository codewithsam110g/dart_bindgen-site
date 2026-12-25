// Browser checks for Peg drop; scripts/demos-e2e.mjs says how they are run.
export const ready = "!!document.querySelector('#stage canvas')?.width";
export const settle = 0;

// The program calls Matter.Engine.update on every step, so the engine can be noted from there. How
// far each ball is down, from -285 at the upper end to 285 at the lower one, whichever end that is.
const listen = (page) =>
  page.eval(`(() => {
    if (window.depths) return;
    const update = Matter.Engine.update;
    Matter.Engine.update = (engine, ...rest) => { window.engine = engine; bodies().filter((b) => b.parts.length > 1).forEach((b, i) => (turns[i] = Math.max(turns[i], Math.abs(b.angle - (starts[i] ??= b.angle))))); return update(engine, ...rest); };
    window.turns = [0, 0, 0];
    window.starts = [];
    window.bodies = () => Matter.Composite.allBodies(engine.world);
    window.depths = () => bodies().filter((b) => !b.isStatic && b.circleRadius).map((b) => b.position.y * Math.sign(engine.gravity.y));
    window.turnedBy = () => Math.atan2(engine.gravity.x, engine.gravity.y);
  })()`);
const waiting = (page) => page.eval("depths().filter((d) => d < 285 - 80).length");

async function onBoard(page) {
  const box = await page.box("#stage");
  return (x, y) => [box.x + box.width * (0.5 + x / 640) + 0.3, box.y + box.height * (0.5 + y / 640) + 0.6];
}

export async function interact(page, { sleep }) {
  await sleep(300);
  await page.eval("document.querySelector('#turn').click()");
  await sleep(1350);
}

export async function check(page, { sleep }) {
  await listen(page);
  await sleep(200);
  const at = await onBoard(page);
  const first = await page.eval("depths().length");
  if (first !== 40 || (await waiting(page)) !== 0) throw new Error(`40 balls should lie at the bottom: ${first} balls, ${await waiting(page)} not down`);

  // It pours: after every turn all the balls are down again within four seconds.
  const times = [];
  for (let turn = 0; turn < 5; turn++) {
    await page.eval("document.querySelector('#turn').click()");
    const start = Date.now();
    await sleep(500);
    if ((await waiting(page)) < 20) throw new Error("the balls should be at the top after a turn");
    while ((await waiting(page)) > 0) {
      if (Date.now() - start > 4000) throw new Error(`turn ${turn + 1}: ${await waiting(page)} balls are still up after four seconds: ${await page.eval("JSON.stringify(bodies().filter((b) => !b.isStatic && b.circleRadius && b.position.y * Math.sign(engine.gravity.y) < 205).map((b) => [Math.round(b.position.x), Math.round(b.position.y)]))")}`);
      await sleep(40);
    }
    times.push(((Date.now() - start) / 1000).toFixed(1));
  }
  const spun = await page.eval("turns.filter((angle) => angle > 0.5).length");
  if (spun !== 3) throw new Error(`the balls should have turned all three wheels, they turned ${spun}`);

  // A tap drops three balls and does not turn the board.
  await page.click(...at(60, -230));
  await sleep(100);
  if ((await page.eval("depths().length")) !== 43) throw new Error("a tap should drop three balls");

  // A drag turns the board with the hand and drops nothing, even when it begins on a peg.
  const before = await page.eval("turnedBy()");
  await page.mouse("mousePressed", ...at(150, -175));
  for (let i = 1; i <= 12; i++) {
    const a = -0.862 + i * 0.1;
    const [x, y] = at(230 * Math.cos(a), 230 * Math.sin(a));
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 });
    await sleep(16);
  }
  await sleep(100);
  const by = (await page.eval("turnedBy()")) - before;
  const way = Math.abs(Math.atan2(Math.sin(by), Math.cos(by)));
  await page.mouse("mouseReleased", ...at(230 * Math.cos(0.338), 230 * Math.sin(0.338)));
  if (Math.abs(way - 1.2) > 0.12) throw new Error(`the hand turned by 1.2, the board by ${way.toFixed(2)}`);
  if ((await page.eval("depths().length")) !== 43) throw new Error("dragging dropped a ball");
  return `40 balls poured through five times, in ${times.join(", ")} s; all three wheels turned; the board followed the hand by ${way.toFixed(2)}`;
}
