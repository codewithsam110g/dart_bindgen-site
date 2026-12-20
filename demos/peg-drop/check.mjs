// Browser checks for Peg drop; scripts/demos-e2e.mjs says how they are run.
export const ready = "document.querySelector('#stage canvas')";

// Drops pieces with the Drop button and by clicking the board.
export async function interact(page, { sleep }) {
  for (let i = 0; i < 8; i++) {
    await page.eval("document.querySelector('#drop').click()");
    await sleep(120);
  }
  await page.eval("document.querySelector('input[value=block]').click()");
  await page.eval("document.querySelector('#stage').dispatchEvent(new MouseEvent('click', { clientX: 150, clientY: 200, bubbles: true }))");
  await page.eval("document.querySelector('input[value=hexagon]').click()");
  await page.eval("document.querySelector('#stage').dispatchEvent(new MouseEvent('click', { clientX: 250, clientY: 200, bubbles: true }))");
}

export async function check(page, helpers) {
  await interact(page, helpers);
  await page.waitFor("Number(document.querySelector('#score').textContent) > 0", 30000);
  const played = await page.eval("({ score: Number(document.querySelector('#score').textContent), dropped: Number(document.querySelector('#dropped').textContent) })");
  if (played.dropped !== 10) throw new Error(`dropped counter says ${played.dropped}, expected 10`);
  await page.eval("document.querySelector('#reset').click()");
  const after = await page.eval("document.querySelector('#score').textContent + '/' + document.querySelector('#dropped').textContent");
  if (after !== "0/0") throw new Error(`Reset left score/dropped at ${after}`);
  return `${played.dropped} dropped, score ${played.score}, reset to 0/0`;
}
