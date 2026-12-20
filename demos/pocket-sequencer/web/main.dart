// Pocket sequencer: a 16-step drum and bass pattern. Tone.js is a JavaScript
// library. Its Dart bindings were generated from its TypeScript declarations;
// this file is ordinary Dart.
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_tone/index.dart';
import 'package:web/web.dart' as web;

const rows = ['Kick', 'Snare', 'Hat', 'Bass'];
const steps = 16;

// The starting pattern: a kick on every beat, the snare on two and four, a hat
// between the beats, and a bass note now and then.
const pattern = [
  [0, 4, 8, 12],
  [4, 12],
  [2, 6, 10, 14],
  [0, 3, 6, 10, 14],
];

web.Element find(String selector) => web.document.querySelector(selector)!;

void setText(String selector, Object value) =>
    find(selector).textContent = '$value';

void main() {
  // Each instrument is a JavaScript class; MembraneSynth is a Synth, which is a
  // Monophonic, which is an Instrument, and the bindings follow that chain.
  final kick = MembraneSynth()..toDestination();
  final snare = NoiseSynth()..toDestination();
  final hat = MetalSynth()..toDestination();
  final bass = Synth()..toDestination();
  hat.volume.value = (-22).toJS;
  snare.volume.value = (-8).toJS;
  bass.volume.value = (-6).toJS;

  final cells = <List<web.HTMLButtonElement>>[];
  final grid = find('#stage');
  for (var row = 0; row < rows.length; row++) {
    final line = web.HTMLDivElement()..className = 'seq-row';
    line.append(
      web.HTMLSpanElement()
        ..className = 'seq-label'
        ..textContent = rows[row],
    );
    final group = web.HTMLDivElement()..className = 'seq-cells';
    cells.add([
      for (var step = 0; step < steps; step++)
        web.HTMLButtonElement()
          ..type = 'button'
          ..className = 'seq-cell'
          ..ariaLabel = '${rows[row]}, step ${step + 1}'
          ..setAttribute('aria-pressed', '${pattern[row].contains(step)}')
          ..addEventListener(
            'click',
            ((web.Event e) {
              final button = e.currentTarget as web.HTMLButtonElement;
              final on = button.getAttribute('aria-pressed') != 'true';
              button.setAttribute('aria-pressed', '$on');
            }).toJS,
          ),
    ]);
    for (final cell in cells[row]) {
      group.append(cell);
    }
    line.append(group);
    grid.append(line);
  }

  bool isOn(int row, int step) =>
      cells[row][step].getAttribute('aria-pressed') == 'true';

  var step = 0;
  var lastLit = steps - 1;
  var running = false;

  // Tone.js calls this with the time, in audio-clock seconds, at which the step
  // must sound. The sounds are scheduled for that time, so they do not drift.
  void onStep(num time) {
    final when = time.toJS;
    if (isOn(0, step)) kick.triggerAttackRelease('C1'.toJS, '8n'.toJS, when);
    if (isOn(1, step)) snare.triggerAttackRelease('16n'.toJS, when);
    if (isOn(2, step)) hat.triggerAttackRelease('C6'.toJS, '32n'.toJS, when);
    if (isOn(3, step)) {
      bass.triggerAttackRelease(
        ['A1', 'A1', 'C2', 'E1'][step % 4].toJS,
        '8n'.toJS,
        when,
      );
    }
    final shown = step;
    // Draw runs a function when the audio clock reaches that time, so the
    // highlight moves with what you hear.
    getDraw().schedule(
      (() {
        // Tone.js stops its transport a moment after stop(), so a step can
        // still be scheduled after Stop; its highlight is not shown.
        if (!running) return;
        for (var row = 0; row < rows.length; row++) {
          cells[row][lastLit].classList.remove('now');
          cells[row][shown].classList.add('now');
        }
        lastLit = shown;
        setText('#step', shown + 1);
      }).toJS,
      when,
    );
    step = (step + 1) % steps;
  }

  final play = find('#play') as web.HTMLButtonElement;
  var started = false;

  // The audio context may only start after a click, and start() returns a
  // Promise.
  Future<void> toggle() async {
    if (!started) {
      await start().toDart;
      getTransport().scheduleRepeat(onStep.toJS, '16n'.toJS);
      started = true;
    }
    running = !running;
    if (running) {
      step = 0;
      getTransport().start();
    } else {
      getTransport().stop();
      for (final line in cells) {
        line[lastLit].classList.remove('now');
      }
      setText('#step', 'none');
    }
    play
      ..textContent = running ? 'Stop' : 'Play'
      ..setAttribute('aria-pressed', '$running');
    setText(
      '#note',
      running ? 'Playing. Click cells to change the pattern.' : 'Stopped.',
    );
  }

  play.addEventListener(
    'click',
    ((web.Event _) {
      toggle();
    }).toJS,
  );

  find('#bpm').addEventListener(
    'input',
    ((web.Event _) {
      final bpm = (find('#bpm') as web.HTMLInputElement).value;
      getTransport().bpm.value = num.parse(bpm).toJS;
      setText('#bpm-out', bpm);
    }).toJS,
  );
  getTransport().bpm.value = 110.toJS;

  final random = Random();
  find('#shuffle').addEventListener(
    'click',
    ((web.Event _) {
      for (var row = 0; row < rows.length; row++) {
        for (var step = 0; step < steps; step++) {
          final chance = [0.3, 0.2, 0.45, 0.25][row];
          cells[row][step].setAttribute(
            'aria-pressed',
            '${random.nextDouble() < chance}',
          );
        }
      }
    }).toJS,
  );
  find('#clear').addEventListener(
    'click',
    ((web.Event _) {
      for (final line in cells) {
        for (final cell in line) {
          cell.setAttribute('aria-pressed', 'false');
        }
      }
    }).toJS,
  );
}
