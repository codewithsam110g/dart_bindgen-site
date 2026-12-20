// Browser checks for Pocket sequencer; scripts/demos-e2e.mjs says how they are run.
export const ready = "!!(window.Tone && document.querySelectorAll('.seq-cell').length === 64)";

const pressed = (page, row) =>
  page.eval(`[...document.querySelectorAll('.seq-row')[${row}].querySelectorAll('.seq-cell')].map((c, i) => c.getAttribute('aria-pressed') === 'true' ? i : -1).filter((i) => i >= 0)`);

// Starts the sequencer and lets it run for a moment.
export async function interact(page, { sleep }) {
  await page.eval("document.querySelector('#play').click()");
  await page.waitFor("document.querySelector('#step').textContent !== 'none'", 15000);
  await sleep(700);
}

export async function check(page, { sleep }) {
  const kick = await pressed(page, 0);
  if (kick.join(",") !== "0,4,8,12") throw new Error(`the kick row should start on steps 0, 4, 8, 12, it holds ${kick}`);

  // Count the kicks that Tone.js is asked to play, from inside the page.
  await page.eval("(() => { const p = Tone.MembraneSynth.prototype; const original = p.triggerAttackRelease; window.__kicks = 0; p.triggerAttackRelease = function (...a) { window.__kicks++; return original.apply(this, a); }; })()");
  await page.eval("document.querySelector('#play').click()");
  await page.waitFor("Tone.getContext().state === 'running' && Tone.getTransport().state === 'started'", 15000);
  const seen = new Set();
  for (let i = 0; i < 14; i++) {
    seen.add(await page.eval("document.querySelector('#step').textContent"));
    await sleep(160);
  }
  if (seen.size < 5) throw new Error(`the step readout should move, it showed only ${[...seen].join(",")}`);
  const kicks = await page.eval("window.__kicks");
  if (kicks < 2) throw new Error(`two bars of the starting pattern should play the kick at least twice, it played ${kicks} times`);

  // Editing the grid and the tempo reaches Tone.js.
  await page.eval("document.querySelectorAll('.seq-row')[0].querySelectorAll('.seq-cell')[1].click()");
  if ((await pressed(page, 0)).join(",") !== "0,1,4,8,12") throw new Error("clicking a cell should switch the step on");
  await page.eval("(() => { const r = document.querySelector('#bpm'); r.value = 150; r.dispatchEvent(new Event('input', { bubbles: true })); })()");
  const bpm = await page.eval("Tone.getTransport().bpm.value");
  if (Math.round(bpm) !== 150) throw new Error(`the tempo slider should set 150 bpm, Tone.js has ${bpm}`);

  await page.eval("document.querySelector('#play').click()");
  await page.waitFor("Tone.getTransport().state === 'stopped'", 5000);
  if ((await page.eval("document.querySelector('#step').textContent")) !== "none") throw new Error("Stop should clear the step readout");
  await page.eval("document.querySelector('#clear').click()");
  if ((await pressed(page, 0)).length !== 0) throw new Error("Clear should switch every step off");
  return `the step readout moved through ${seen.size} steps, ${kicks} kicks were played, a cell toggled, tempo 150 reached Tone.js, Stop and Clear worked`;
}
