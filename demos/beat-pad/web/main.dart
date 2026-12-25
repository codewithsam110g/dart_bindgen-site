// Beat pad: a sampler with eight rubber pads that records what you play into a
// loop of two bars. howler.js, a JavaScript library, plays the sounds. Its Dart
// bindings were generated from its TypeScript declarations; this file is
// ordinary Dart.
import 'dart:async';
import 'dart:js_interop';

import 'package:bindgen_types_howler/index.dart';
import 'package:web/web.dart' as web;

import 'loop.dart';

// All eight sounds are in one file, 400 ms each, in the order of the pads.
const soundsUrl = '/demos/beat-pad/assets/pad-sounds.wav';
const slot = 400;
const paints = [
  '#e2483d', '#f39a2b', '#f6d04d', '#b9d65a', //
  '#5cc08a', '#4fb3d9', '#8d8be8', '#ef86b6',
];

web.Element find(String selector) => web.document.querySelector(selector)!;
void say(String text) => find('#note').textContent = text;

void main() {
  final pads = [
    for (final pad in find('#pads').children.items)
      pad as web.HTMLButtonElement,
  ];
  final strip = find('#strip') as web.HTMLElement;
  final tempo = find('#tempo') as web.HTMLInputElement;
  final record = find('#record'), run = find('#run');
  for (final (i, pad) in pads.indexed) {
    pad.style.setProperty('--ink-of', paints[i]);
  }

  final layers = readyLayers();
  var running = false, recording = false, position = 0.0; // in steps

  // Worked out from the loop every time, so it is right whatever changed.
  void tell() {
    final count = layers.where((layer) => layer.isNotEmpty).length;
    say(
      recording
          ? 'Everything you play now stays in the loop.'
          : switch (count) {
              0 => 'The loop is empty. Press Record and play your own.',
              1 => 'One layer in the loop.',
              _ => '$count layers in the loop.',
            },
    );
  }

  // The sprite table says where each sound starts and how long it lasts, in
  // milliseconds.
  final sprite = {
    for (final (i, pad) in pads.indexed) pad.dataset['sound']: [i * slot, slot],
  };
  final howl = Howl(
    HowlOptions(
      src: <JSString>[soundsUrl.toJS].toJS,
      sprite: sprite.jsify() as SoundSpriteDefinitions,
      onload: ((JSAny? _) {
        for (final pad in pads) {
          pad.disabled = false;
        }
        tell();
      }).toJS,
      onloaderror: ((JSAny? _, JSAny? _) {
        say('The sounds could not be loaded.');
      }).toJS,
    ),
  );

  // The strip holds the loop three times, so that it is never empty at either
  // side of the needle.
  void drawStrip() {
    strip.textContent = '';
    for (final stroke in layers.expand((layer) => layer)) {
      for (var round = 0; round < 3; round++) {
        final mark = web.HTMLElement.i();
        mark.className = stroke.fresh ? 'fresh' : '';
        mark.style
          ..setProperty('--ink-of', paints[stroke.pad])
          ..left = '${(round + stroke.step / steps) * 100 / 3}%'
          ..top = '${4 + stroke.pad * 11.8}%'
          ..opacity = '${0.4 + stroke.force * 0.6}';
        strip.append(mark);
      }
    }
  }

  void moveStrip() {
    final left = (0.25 - 1 - position / steps) * 100 / 3;
    strip.style.transform = 'translateX($left%)';
  }

  void press(web.Element button, bool down) =>
      button.setAttribute('aria-pressed', '$down');

  void sound(int pad, double force) {
    // play gives back the number of this one sound, and volume takes it: its
    // overload with two numbers is the one for a single sound.
    final id = howl.play(pads[pad].dataset['sound'].toJS);
    howl.volume_3(force, id);
  }

  // The loop presses the pads by itself, for a moment.
  final lifts = <int, Timer>{};
  void playback(Stroke stroke) {
    sound(stroke.pad, stroke.force);
    final classes = pads[stroke.pad].classList..add('down');
    lifts[stroke.pad]?.cancel();
    lifts[stroke.pad] = Timer(
      const Duration(milliseconds: 95),
      () => classes.remove('down'),
    );
  }

  double? last;
  var visible = true;

  void frame(double ms) {
    if (!running || !visible) return;
    final passed = (ms - (last ?? ms)).clamp(0, 100) / 1000;
    last = ms;
    final before = position;
    position += passed * int.parse(tempo.value) / 60 * 4;
    for (final stroke in layers.expand((layer) => [...layer])) {
      for (final step in [stroke.step, stroke.step + steps]) {
        if (step < before || step >= position) continue;
        stroke.fresh ? stroke.fresh = false : playback(stroke);
      }
    }
    if (position >= steps) {
      position -= steps;
      drawStrip();
    }
    moveStrip();
    web.window.requestAnimationFrame(frame.toJS);
  }

  void start() {
    if (running) return;
    running = true;
    last = null;
    press(run, true);
    run.textContent = 'Stop';
    web.window.requestAnimationFrame(frame.toJS);
  }

  void keep(bool on) {
    recording = on;
    press(record, on);
    if (on) {
      layers.add([]);
      start();
    } else {
      if (layers.lastOrNull?.isEmpty ?? false) layers.removeLast();
    }
    tell();
  }

  void hit(int pad) {
    if (pads[pad].disabled) return;
    lifts[pad]?.cancel();
    pads[pad].classList.add('down');
    sound(pad, 1);
    if (recording) {
      // The nearest sixteenth, which may be the first one of the next round.
      final step = position.round();
      layers.last.add(
        Stroke(step % steps, pad, 1, fresh: step >= position && step < steps),
      );
      drawStrip();
    }
  }

  void letGo(int pad) => pads[pad].classList.remove('down');

  for (final (i, pad) in pads.indexed) {
    pad
      ..addEventListener('pointerdown', ((web.Event _) => hit(i)).toJS)
      // Enter and the space bar arrive as a click without a pointer.
      ..addEventListener(
        'click',
        ((web.MouseEvent event) {
          if (event.detail != 0) return;
          hit(i);
          Timer(const Duration(milliseconds: 95), () => letGo(i));
        }).toJS,
      );
    for (final end in ['pointerup', 'pointerleave', 'pointercancel']) {
      pad.addEventListener(end, ((web.Event _) => letGo(i)).toJS);
    }
  }

  void onKey(String type, void Function(int pad) action) =>
      web.document.addEventListener(
        type,
        ((web.KeyboardEvent event) {
          if (event.repeat || event.ctrlKey || event.metaKey) return;
          final key = event.key.toLowerCase();
          final pad = pads.indexWhere((pad) => pad.dataset['key'] == key);
          if (pad >= 0) action(pad);
        }).toJS,
      );
  onKey('keydown', hit);
  onKey('keyup', letGo);

  void onClick(String selector, void Function() action) =>
      find(selector)
          .addEventListener('click', ((web.Event _) => action()).toJS);

  onClick('#record', () => keep(!recording));
  onClick('#run', () {
    if (!running) return start();
    if (recording) keep(false);
    running = false;
    press(run, false);
    run.textContent = 'Start';
  });
  onClick('#undo', () {
    if (layers.isNotEmpty) layers.removeLast();
    if (recording) layers.add([]);
    drawStrip();
    tell();
  });
  var muted = false;
  onClick('#sound', () {
    Howler.mute(muted = !muted);
    find('#sound').textContent = muted ? 'Sound off' : 'Sound on';
  });

  // The loop rests while the sampler is scrolled out of sight.
  void onSight(JSArray<web.IntersectionObserverEntry> entries, JSAny _) {
    final seen = entries.toDart.last.isIntersecting;
    if (seen && !visible) {
      last = null;
      web.window.requestAnimationFrame(frame.toJS);
    }
    visible = seen;
  }

  web.IntersectionObserver(onSight.toJS).observe(find('#stage'));
  drawStrip();
  moveStrip();
}

extension on web.HTMLCollection {
  List<web.Element> get items => [for (var i = 0; i < length; i++) item(i)!];
}
