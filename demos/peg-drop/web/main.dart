// Peg drop: a wooden board full of balls that pours like an hourglass when it
// is turned. matter-js, a JavaScript library, works out how the balls fall. Its
// Dart bindings were generated from its TypeScript declarations; this file is
// ordinary Dart.
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_types_matter_js/index.dart';
import 'package:web/web.dart' as web;

import 'wood.dart';

const ballsAtFirst = 40, mostBalls = 60;
const step = 1 / 60; // matter-js wants equal steps, whatever the screen does
final random = Random();

// Pegs and wheels lie the same way whichever end is up, so each place is used
// twice: as it is, and across the middle of the board.
const pegPlaces = [
  Spot(0, -185), Spot(75, -190), Spot(150, -175), Spot(40, -125), //
  Spot(115, -110), Spot(160, -45), Spot(-150, -20),
];
const wheelPlaces = [
  (Spot(0, 0), 48.0),
  (Spot(-115, -125), 38.0),
  (Spot(115, 125), 38.0),
];

web.Element find(String selector) => web.document.querySelector(selector)!;

Spot place(Vector v) => Spot(v.x.toDouble(), v.y.toDouble());

// Two short tones that die at once: something wooden was hit.
class Knocks {
  web.AudioContext? audio; // a browser allows sound only after a click
  bool on = true;
  double last = 0;

  void wake() => (audio ??= web.AudioContext()).resume();

  void play(double pitch, double force) {
    final audio = this.audio;
    if (audio == null || !on || audio.currentTime - last < 0.012) return;
    final now = last = audio.currentTime;
    for (final (part, loud) in [(1.0, 0.16), (2.76, 0.06)]) {
      final gain = audio.createGain();
      gain.gain.setValueAtTime(loud * force, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      final tone = audio.createOscillator()..frequency.value = pitch * part;
      tone.connect(gain);
      gain.connect(audio.destination);
      tone
        ..start(now)
        ..stop(now + 0.08);
    }
  }
}

void main() {
  final stage = find('#stage') as web.HTMLElement;
  final wood = Wood(stage);
  final engine = Engine.create();
  final knocks = Knocks();

  // Options are a plain JavaScript object, built with a typed factory, so a
  // misspelled option is an error before the program runs.
  final fixed = IChamferableBodyDefinition(isStatic: true, friction: 0);
  final pegs = [
    for (final p in pegPlaces)
      for (final at in [p, p * -1])
        Bodies.circle(at.x, at.y, pegSize, fixed as IBodyDefinition),
  ];
  // A wheel is one body made of two crossed planks. A constraint without length
  // is the nail that it turns on.
  Body wheel(Spot at, double radius) {
    final planks = [
      Bodies.rectangle(at.x, at.y, radius * 2, 7),
      Bodies.rectangle(at.x, at.y, 7, radius * 2),
    ];
    return Body.create(
      IChamferableBodyDefinition(
        parts: planks.toJS,
        friction: 0,
        frictionAir: 0.001,
        density: 0.0006,
      ) as IBodyDefinition,
    );
  }

  final wheels = [for (final (at, radius) in wheelPlaces) wheel(at, radius)];
  Composite.add(
    engine.world,
    [
      for (final side in [-1, 1]) ...[
        Bodies.rectangle(side * (halfWidth + 50), 0, 100, 900, fixed),
        Bodies.rectangle(0, side * (halfHeight + 50), 900, 100, fixed),
      ],
      ...pegs,
      ...wheels,
    ].toJS,
  );
  for (final (i, wheel) in wheels.indexed) {
    final (at, _) = wheelPlaces[i];
    final nail = Constraint.create(
      IConstraintDefinition(
        pointA: Vector.create(at.x, at.y),
        bodyB: wheel,
        length: 0,
        stiffness: 1,
      ),
    );
    Composite.add(engine.world, nail);
  }

  final balls = <Body>[];
  void drop(Spot at) {
    final ball = Bodies.circle(
      at.x.clamp(20 - halfWidth, halfWidth - 20),
      at.y.clamp(20 - halfHeight, halfHeight - 20),
      ballSize,
      IBodyDefinition(restitution: 0.25, friction: 0, frictionAir: 0.006),
    );
    balls.add(ball);
    Composite.add(engine.world, ball);
    // More would not pour any better: the oldest one goes.
    if (balls.length > mostBalls) {
      Composite.remove(engine.world, balls.removeAt(0));
    }
  }

  // matter-js calls this Dart function for every new collision.
  void onCollision(IEventCollision<Engine> event) {
    for (final pair in event.pairs.toDart) {
      final (a, b) = (pair.bodyA, pair.bodyB);
      final force = (place(a.velocity) - place(b.velocity)).magnitude / 9;
      if (force < 0.14) continue;
      final peg = pegs.where((peg) => peg == a || peg == b).firstOrNull;
      if (peg != null) {
        knocks.play(620 - place(peg.position).y, min(force, 1));
      } else if (a.isStatic != b.isStatic) {
        knocks.play(230, min(force, 1) * 0.5);
      }
    }
  }

  // The board turns, and gravity stays where it is.
  var angle = 0.0, turning = 0.0, rest = 0.0;
  void advance() {
    engine.gravity.x = sin(angle) * 1.8;
    engine.gravity.y = cos(angle) * 1.8;
    // A ball that balances on a peg or a wheel gets a nudge to the side.
    for (final ball in balls) {
      final down = place(ball.position).y * engine.gravity.y.sign;
      if (ball.speed > 0.5 || down > 205 || turning.abs() > 1) continue;
      final aside = random.nextDouble() * 4 - 2;
      final now = ball.velocity;
      Body.setVelocity(ball, Vector.create(now.x + aside, now.y));
    }
    Engine.update(engine, step * 1000);
  }

  // The balls already lie at the bottom when the board is seen first.
  for (var i = 0; i < ballsAtFirst; i++) {
    drop(Spot(i % 12 * 34 - 187, 150.0 + i ~/ 12 * 30));
  }
  for (var i = 0; i < 150; i++) {
    advance();
  }
  Events.on_collisionStart(engine, 'collisionStart', onCollision.toJS);

  // One gesture: a drag turns the board, wherever it begins. A tap drops balls.
  Spot? hand; // from the middle of the board
  var travelled = 0.0;

  // offsetX is a double in package:web; clientX is an int there, although
  // browsers send fractions.
  Spot under(web.PointerEvent event) =>
      Spot(event.offsetX, event.offsetY) * (size / stage.clientWidth) -
      const Spot(size / 2, size / 2);

  void onDown(web.PointerEvent event) {
    knocks.wake();
    stage.setPointerCapture(event.pointerId);
    hand = under(event);
    travelled = 0;
  }

  void onMove(web.PointerEvent event) {
    final before = hand;
    if (before == null) return;
    final now = hand = under(event);
    travelled += now.distanceTo(before);
    // Close to the middle a small move would be half a turn.
    if (travelled < 8 || now.magnitude < 30) return;
    final by = atan2(now.y, now.x) - atan2(before.y, before.x);
    final way = (by + pi) % (2 * pi) - pi;
    angle += way;
    turning = turning * 0.6 + way * 24;
  }

  void onUp(web.PointerEvent event) {
    final at = hand;
    hand = null;
    if (at != null && travelled < 8 && event.type == 'pointerup') {
      final spot = turned(at * (1 / wood.zoom(angle)), -angle);
      for (var i = -1; i <= 1; i++) {
        drop(spot + Spot(i * 19.0, i.isEven ? 0 : random.nextDouble() * 12));
      }
      return;
    }
    // The board comes to rest on whichever end is nearer.
    rest = ((angle + turning * 0.12) / pi).round() * pi;
  }

  stage
    ..addEventListener('pointerdown', onDown.toJS)
    ..addEventListener('pointermove', onMove.toJS)
    ..addEventListener('pointerup', onUp.toJS)
    ..addEventListener('pointercancel', onUp.toJS);
  void onClick(String selector, void Function() action) =>
      find(selector)
          .addEventListener('click', ((web.Event _) => action()).toJS);
  onClick('#turn', () {
    knocks.wake();
    rest += pi;
  });
  onClick('#sound', () {
    knocks.on = !knocks.on;
    find('#sound').textContent = knocks.on ? 'Sound on' : 'Sound off';
  });

  double? last;
  var owed = 0.0, visible = true;
  void frame(double ms) {
    if (!visible) return;
    owed += min((ms - (last ?? ms)) / 1000, 0.05);
    last = ms;
    for (; owed >= step; owed -= step) {
      if (hand == null || travelled < 8) {
        turning += ((rest - angle) * 34 - turning * 8.5) * step;
        angle += turning * step;
      }
      advance();
    }
    wood.draw(angle, pegs, wheels, balls);
    web.window.requestAnimationFrame(frame.toJS);
  }

  // Nothing runs while the board is scrolled out of sight.
  void onSight(JSArray<web.IntersectionObserverEntry> entries, JSAny _) {
    final seen = entries.toDart.last.isIntersecting;
    if (seen && !visible) web.window.requestAnimationFrame(frame.toJS);
    visible = seen;
  }

  web.IntersectionObserver(onSight.toJS).observe(stage);
  web.window.requestAnimationFrame(frame.toJS);
}
