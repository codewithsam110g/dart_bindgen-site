// The pond as it behaves: what the fish want, how they swim, and how the leaves
// drift.
import 'dart:math';

import 'package:bindgen_pixi_js/index.dart' show Container;
import 'package:web/web.dart' as web;

import 'paper.dart';

final calm = web.window.matchMedia('(prefers-reduced-motion: reduce)').matches;

web.Element find(String selector) => web.document.querySelector(selector)!;

class Fish {
  Fish(this.pond, this.coat, this.at, this.grown)
    : heading = random.nextDouble() * 2 * pi {
    spine = [for (var i = 0; i <= links; i++) at - polar(heading, i * link)];
    pond.water.addChild(paper.body);
  }

  final Pond pond;
  late final paper = PaperFish(coat, pond.shadows);
  final List<int> coat;
  late List<Spot> spine;

  Spot at; // the nose
  double heading, grown, speed = 30, turning = 0;
  double swing = between(0, 6), vigour = 0.3;
  double trust = 0, fear = 0, hiding = 0, beat = 0;
  bool beating = false;
  late Spot goal = at; // reached at once, so it picks a new one

  bool get tame => trust >= 1;
  double distanceTo(Spot p) =>
      spine.map((joint) => joint.distanceTo(p)).reduce(min);

  void scare(Spot from) {
    fear = 1;
    hiding = between(1.4, 3);
    trust = max(0, trust - 0.34);
    // A frightened fish bends away first: the head turns, the body follows.
    heading += turn(heading, angleOf(at - from)) * 0.6;
    speed = 330;
  }

  // Where it wants to go, and how fast.
  (Spot, double) wish(double dt) {
    if (hiding > 0) {
      hiding -= dt;
      final leaf = pond.leaves.reduce(
        (a, b) => a.at.distanceTo(at) < b.at.distanceTo(at) ? a : b,
      );
      final away = leaf.at.distanceTo(spine[3]);
      return (leaf.at - at, away < leaf.radius * 0.5 ? 6 : 110);
    }
    Crumb? food;
    for (final crumb in pond.crumbs) {
      final far = crumb.at.distanceTo(at);
      if (crumb.fall > 0 || far > 210 + trust * 400) continue;
      if (food == null || far < food.at.distanceTo(at)) food = crumb;
    }
    if (food != null) {
      final far = food.at.distanceTo(at);
      return (food.at - at, far < 60 ? 190 : 100 + 60 * trust);
    }
    final hand = pond.pointer;
    if (tame && hand != null) {
      final far = hand.distanceTo(at);
      return (hand - at, (far - 26).clamp(4, 130));
    }
    if (goal.distanceTo(at) < 50 || random.nextDouble() < dt / 9) {
      final a = random.nextDouble() * 2 * pi;
      goal = middle + polar(a, shore(a) * sqrt(random.nextDouble()) * 0.85);
    }
    return (goal - at, beating ? 78 : 26);
  }

  void swim(double dt) {
    // A few strokes, then a glide.
    if ((beat -= dt) < 0) {
      beating = !beating;
      beat = beating ? between(0.7, 1.6) : between(0.6, 1.8);
    }
    var (Spot way, double pace) = wish(dt);
    way = polar(angleOf(way));
    for (final other in pond.fish) {
      final gap = at - other.spine[1];
      if (other == this || gap.magnitude > 80) continue;
      way += gap * (0.75 / max(8, gap.magnitude)); // room, please
    }
    final fromMiddle = at - middle;
    final edge = shore(angleOf(fromMiddle)) - fromMiddle.magnitude;
    if (edge < 60) way -= fromMiddle * ((60 - edge) / 60 / 200);

    final off = turn(heading, angleOf(way));
    fear = max(0, fear - dt * 1.4);
    if (fear > 0) pace = 340 * fear + 40;
    pace *= max(0.3, cos(off)); // slow down for a tight corner
    turning += ((off * 5).clamp(-3.4, 3.4) - turning) * (1 - exp(-dt * 7));
    heading += turning * dt;
    final push = pace > speed;
    speed += (pace - speed) * (1 - exp(-dt * (push ? 4 : 1.1)));
    at += polar(heading, speed * dt * (calm ? 0.6 : 1));

    // Bodies do not overlap at the head: both give way.
    for (final other in pond.fish) {
      if (other == this) continue;
      for (var i = 0; i < 5; i++) {
        final gap = at - other.spine[i], room = 15 * (grown + other.grown);
        if (gap.magnitude > room || gap.magnitude < 0.1) continue;
        final give = gap * ((1 - room / gap.magnitude) * -0.12);
        at += give;
        i == 0 ? other.at -= give : other.spine[i] -= give;
      }
    }

    // The spine follows the head: each joint is dragged by the one before it,
    // and bends only so far.
    final step = link * grown;
    spine[0] = at;
    var before = heading;
    for (var i = 1; i <= links; i++) {
      var angle = angleOf(spine[i - 1] - spine[i]);
      angle = before + turn(before, angle).clamp(-0.5, 0.5);
      spine[i] = spine[i - 1] - polar(angle, step);
      before = angle;
    }

    // On top of that a wave runs from head to tail, wide when it works hard.
    final effort = push ? 0.35 + speed / 210 : 0.12 + turning.abs() * 0.06;
    vigour += (min(1.25, effort) - vigour) * (1 - exp(-dt * 5));
    swing += dt * (3.2 + min(speed, 260) * 0.075);
    paper.bend(
      spine,
      grown: grown,
      swing: swing,
      vigour: vigour,
      speed: speed,
      turning: turning,
      dt: dt,
    );
  }
}

class Crumb {
  Crumb(this.at, Pond pond) {
    paper = paperCrumb(pond.shadows, pond.surface);
    place(0);
  }

  final Spot at;
  late final Cutout paper;
  double fall = between(0.2, 0.42); // seconds until it lands

  void place(double dt) {
    fall = max(0, fall - dt);
    paper.place(at - Spot(0, fall * 190), at.x, 1 + fall * 2, fall * 260);
  }
}

class Leaf {
  Leaf(this.at, this.radius, Pond pond) {
    paper = paperLeaf(radius, pond.shadows, pond.surface);
  }

  final double radius;
  late final Cutout paper;
  Spot at, speed = const Spot(0, 0);
  double angle = random.nextDouble() * 6, spin = 0;

  // Dragged at its edge, a leaf turns as it comes along.
  void pull(Spot grip, Spot hand, double dt) {
    final arm = polar(angleOf(grip) + angle, grip.magnitude);
    final force = hand - (at + arm);
    speed += force * (dt * 34);
    speed *= exp(-dt * 5);
    spin += (arm.x * force.y - arm.y * force.x) * dt * 40 / (radius * radius);
  }

  void drift(double dt, List<Leaf> others) {
    speed *= exp(-dt * 0.9);
    spin *= exp(-dt * 1.4);
    for (final other in others) {
      final gap = at - other.at, room = radius + other.radius + 3;
      if (other == this || gap.magnitude > room) continue;
      final push = gap * ((room - gap.magnitude) / gap.magnitude * dt * 14);
      speed += push;
      other.speed -= push;
    }
    final out = at - middle;
    final over = out.magnitude + radius * 0.7 - shore(angleOf(out));
    if (over > 0) speed -= out * (over / out.magnitude * dt * 22);
    at += speed * dt;
    angle += spin * dt;
    paper.place(at, angle);
  }
}

class Pond {
  final floor = Container(), shadows = Container(), water = Container();
  final surface = Container(), bank = Container();
  final fish = <Fish>[];
  final leaves = <Leaf>[];
  final crumbs = <Crumb>[];
  final rings = <Ring>[];
  Spot? pointer;

  void ring(Spot at, double reach) {
    final ring = Ring(at, reach)..grow(0);
    rings.add(ring);
    surface.addChildAt(ring.line, 0);
  }

  void feed(Spot at, int count) {
    for (var i = 0; i < count && crumbs.length < 40; i++) {
      final spot = at + polar(between(0, 6), between(0, count * 5));
      final out = spot - middle;
      // Nothing for the bank, where no fish can reach it.
      if (out.magnitude > shore(angleOf(out)) - 14) continue;
      crumbs.add(Crumb(spot, this));
    }
  }

  // A tap next to a shy fish frightens it, anywhere else it brings crumbs.
  void tap(Spot at) {
    final shy = fish.where((f) => !f.tame && f.distanceTo(at) < 26);
    if (shy.isEmpty) return feed(at, 3);
    splash(at, 130);
  }

  void splash(Spot at, double reach) {
    ring(at, reach);
    for (final f in fish) {
      if (f.distanceTo(at) < reach) f.scare(at);
    }
  }

  // Worked out from the fish every time, so it is right whatever happened.
  void count() {
    final tame = fish.where((f) => f.tame).length;
    final text = tame == 0
        ? '${fish.length} fish, all of them shy. Drop some crumbs on the water.'
        : '$tame of ${fish.length} fish trust you and follow your pointer.';
    final note = find('#note');
    if (note.textContent != text) note.textContent = text;
  }

  void tick(double dt) {
    count();
    for (final f in fish) {
      f.swim(dt);
      if (f.hiding > 0) continue;
      for (final crumb in crumbs) {
        if (crumb.fall > 0 || crumb.at.distanceTo(f.at) > 9 * f.grown) continue;
        crumb.paper.remove();
        crumbs.remove(crumb);
        f.grown = min(1.5, f.grown + 0.035);
        f.trust += 0.34;
        f.speed *= 0.4;
        break;
      }
    }
    for (final crumb in crumbs) {
      if (crumb.fall == 0) continue;
      crumb.place(dt);
      if (crumb.fall == 0) ring(crumb.at, 22);
    }
    for (final leaf in leaves) {
      leaf.drift(dt, leaves);
    }
    for (final ring in rings) {
      ring.grow(dt);
    }
    rings.removeWhere((ring) {
      if (ring.age >= 1) ring.line.destroy();
      return ring.age >= 1;
    });
  }
}

