// Browser checks for Sort race; scripts/demos-e2e.mjs says how they are run.
export const ready = "window.Chart && Chart.getChart('chart-a') && Chart.getChart('chart-b') && document.querySelector('#algo-b').options.length === 4";

// Starts a race and leaves it half way, which is the state worth photographing.
export async function interact(page, { sleep }) {
  await page.eval("document.querySelector('#race').click()");
  await sleep(1400);
}

export async function check(page) {
  // A short race: 16 bars, bubble sort against quick sort.
  await page.eval("(() => { const r = document.querySelector('#size'); r.value = 16; r.dispatchEvent(new Event('input', { bubbles: true })); })()");
  await page.eval("document.querySelector('#race').click()");
  await page.waitFor("/won|tie/.test(document.querySelector('#result').textContent)", 30000);
  const result = await page.eval("document.querySelector('#result').textContent");
  const a = Number(await page.eval("document.querySelector('#steps-a').textContent"));
  const b = Number(await page.eval("document.querySelector('#steps-b').textContent"));
  if (!(b < a)) throw new Error(`quick sort (${b} steps) should beat bubble sort (${a} steps)`);
  if (!/^Quick sort won/.test(result)) throw new Error(`the result line says: ${result}`);
  for (const id of ["a", "b"]) {
    const bars = await page.eval(`Chart.getChart('chart-${id}').data.datasets[0].data`);
    const sorted = bars.every((value, i) => i === 0 || bars[i - 1] <= value);
    if (!sorted || bars.length !== 16) throw new Error(`chart ${id} does not hold 16 sorted bars: ${bars.join(",")}`);
  }
  return `bubble sort ${a} steps, quick sort ${b} steps, both charts end sorted (${result})`;
}
