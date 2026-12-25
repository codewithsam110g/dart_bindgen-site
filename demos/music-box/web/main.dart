// Music box: a brass disc with holes. A pin in a hole plucks a tooth of the
// comb when the disc carries it past. Tone.js, a JavaScript library, makes the
// sound. Its Dart bindings were generated from its TypeScript declarations;
// this file is ordinary Dart.
import 'dart:async';
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_tone/index.dart' as tone;
import 'package:bindgen_tone/instrument/Instrument.dart' show Instrument;
import 'package:web/web.dart' as web;

import 'brass.dart';

web.Element find(String selector) => web.document.querySelector(selector)!;
void say(String text) => find('#note').textContent = text;

// One tooth of the comb, with an instrument of its own.
class Tooth {
  Tooth(this.ring);
  final int ring;
  double bend = 0, speed = 0;

  // The instruments are JavaScript classes, and the bindings follow their
  // chain: FMSynth and MembraneSynth are Instruments too. Their options are
  // partial objects, which Dart has no type for, so they are maps.
  late final Instrument instrument = switch (ring) {
    8 => tone.FMSynth(
      {
        'harmonicity': 1.4,
        'modulationIndex': 6,
        'envelope': {'attack': 0.001, 'decay': 0.05, 'sustain': 0},
        'volume': -12,
      }.jsify()!,
    ),
    9 => tone.MembraneSynth(
      {'octaves': 4, 'pitchDecay': 0.03, 'volume': -8}.jsify()!,
    ),
    _ => tone.FMSynth(
      {
        'harmonicity': 4,
        'modulationIndex': 2.2,
        'envelope': {
          'attack': 0.001,
          'decay': 1.4,
          'sustain': 0,
          'release': 0.6,
        },
        'modulationEnvelope': {'attack': 0.001, 'decay': 0.25, 'sustain': 0},
        'volume': -14,
      }.jsify()!,
    ),
  }..toDestination();

  void pluck(double way, double when) {
    speed = way.sign * 260;
    final note = switch (ring) {
      8 => 'A5',
      9 => 'C2',
      _ => notes[ring],
    };
    // Tone.js takes the time at which the note must sound, so it sounds between
    // two frames when the pin passed between two frames.
    instrument.triggerAttackRelease(
      note.toJS,
      (ring < 8 ? 1.2 : 0.05).toJS,
      when.toJS,
    );
  }

  // A stiff spring, worked out in short steps: with a whole slow frame at once
  // it would swing wider every time.
  void swing(double dt) {
    const parts = 12;
    for (var i = 0; i < parts; i++) {
      speed = (speed - bend * 5200 * dt / parts) * exp(-dt / parts * 7);
      bend += speed * dt / parts;
    }
  }
}

void main() {
  final stage = find('#stage') as web.HTMLElement;
  final brass = Brass(stage);

  final teeth = [for (var ring = 0; ring < rings; ring++) Tooth(ring)];
  final pins = <Pin>{};
  var angle = -0.4, speed = 0.0; // of the disc
  var running = false, awake = false, visible = true;
  late final void Function() redraw; // asks for one more frame

  double tempo() =>
      double.parse((find('#speed') as web.HTMLInputElement).value);

  // A browser allows sound only after a click. start() returns a Promise.
  Future<void> wake() async {
    if (awake) return;
    awake = true;
    await tone.start().toDart;
  }

  // Plucks every tooth whose pin went past it while the disc turned this far.
  void turn(double by, double dt) {
    if (by == 0) return;
    for (final pin in pins) {
      final was = (angle - pin.step * step) / (2 * pi);
      final now = was + by / (2 * pi);
      final passed = by > 0
          ? now.floor() - was.floor()
          : was.ceil() - now.ceil();
      if (passed == 0) continue;
      final line = by > 0 ? was.floor() + 1 : was.ceil() - 1;
      final part = ((line - was) / (now - was)).clamp(0, 1);
      if (awake) {
        teeth[pin.ring].pluck(by, tone.now().toDouble() + 0.01 + part * dt);
      }
    }
    angle += by;
  }

  // Worked out from the pins every time, so it is right whatever changed them.
  void count() => say(switch (pins.length) {
    0 => 'An empty disc. Click a hole to put a pin in it.',
    1 => 'One pin in the disc.',
    final n => '$n pins in the disc.',
  });

  // The hand on the disc: it stops it, turns it, or puts in a pin.
  double? grip; // the hand's direction on the disc
  var hand = const Spot(0, 0), travelled = 0.0;
  Pin? near;

  Spot onDisc(web.PointerEvent event) =>
      Spot(event.offsetX, event.offsetY) * (size / stage.clientWidth) - middle;

  void onDown(web.PointerEvent event) {
    unawaited(wake());
    hand = onDisc(event);
    if (hand.magnitude > edge + 12) return;
    stage.setPointerCapture(event.pointerId);
    grip = atan2(hand.y, hand.x);
    travelled = 0;
    near = holeAt(hand, angle);
    redraw();
  }

  void onMove(web.PointerEvent event) {
    final to = onDisc(event);
    travelled += to.distanceTo(hand);
    hand = to;
    if (grip == null)
      near = event.pointerType == 'mouse' ? holeAt(to, angle) : null;
    if (grip != null && travelled > 7) near = null;
    redraw();
  }

  void onUp(web.PointerEvent event) {
    if (grip == null) return;
    grip = null;
    final hole = near;
    if (hole != null && event.type == 'pointerup') {
      if (!pins.remove(hole)) {
        pins.add(hole);
        teeth[hole.ring].pluck(1, tone.now().toDouble() + 0.01);
      }
      count();
    }
    redraw();
  }

  stage
    ..addEventListener('pointerdown', onDown.toJS)
    ..addEventListener('pointermove', onMove.toJS)
    ..addEventListener('pointerup', onUp.toJS)
    ..addEventListener('pointercancel', onUp.toJS)
    ..addEventListener(
      'pointerleave',
      ((web.Event _) {
        near = null;
        redraw();
      }).toJS,
    );

  double? last;
  var ticking = false;

  void frame(double ms) {
    if (!visible) return;
    ticking = false;
    final dt = ((ms - (last ?? ms - 16)) / 1000).clamp(0.001, 0.05);
    last = ms;
    if (grip case final held?) {
      // The disc follows the hand. How fast it goes is how fast it runs on.
      final now = atan2(hand.y, hand.x);
      final by = near == null ? (now - held + pi) % (2 * pi) - pi : 0.0;
      grip = now;
      turn(by, dt);
      speed += (by / dt - speed) * (1 - exp(-dt * 18));
    } else {
      final goal = running ? motor * tempo() : 0.0;
      speed += (goal - speed) * (1 - exp(-dt * (running ? 2.2 : 0.9)));
      turn(speed * dt, dt);
    }
    var still = grip == null && !running && speed.abs() < 0.01;
    for (final tooth in teeth) {
      tooth.swing(dt);
      if (tooth.bend.abs() > 0.05) still = false;
    }
    brass.draw(angle, pins, near, [for (final tooth in teeth) tooth.bend]);
    still ? last = null : redraw();
  }

  redraw = () {
    if (ticking || !visible) return;
    ticking = true;
    web.window.requestAnimationFrame(frame.toJS);
  };

  void resize([web.Event? _]) {
    brass.resize();
    redraw();
  }

  web.window.addEventListener('resize', resize.toJS);

  void onClick(web.Element button, void Function() action) =>
      button.addEventListener(
        'click',
        ((web.Event _) {
          unawaited(wake());
          action();
          redraw();
        }).toJS,
      );

  void run(bool on) {
    running = on;
    find('#run').textContent = on ? 'Stop' : 'Start';
  }

  void take(String name) {
    pins
      ..clear()
      ..addAll([
        for (final (ring, holes) in discs[name]!.indexed)
          for (final hole in holes) (ring: ring, step: hole),
      ]);
    angle = -0.12;
    count();
    for (final other in discs.keys) {
      find('#$other').setAttribute('aria-pressed', '${other == name}');
    }
  }

  onClick(find('#run'), () => run(!running));
  for (final name in discs.keys) {
    onClick(find('#$name'), () {
      take(name);
    });
  }
  onClick(find('#sound'), () {
    final out = tone.getDestination();
    out.mute = !out.mute;
    find('#sound').textContent = out.mute ? 'Sound off' : 'Sound on';
  });

  // Nothing runs while the box is scrolled out of sight.
  void onSight(JSArray<web.IntersectionObserverEntry> entries, JSAny _) {
    visible = entries.toDart.last.isIntersecting;
    ticking = false;
    last = null;
    redraw();
  }

  web.IntersectionObserver(onSight.toJS).observe(stage);
  take('auld');
  redraw();
}
