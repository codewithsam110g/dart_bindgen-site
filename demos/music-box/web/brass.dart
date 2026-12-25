// The music box as it looks: a brass disc, its pins and a steel comb, drawn on a
// canvas. Light comes from the upper left, so sides are below and right.
import 'dart:js_interop';
import 'dart:math';

import 'package:web/web.dart' as web;

typedef Spot = Point<double>; // dart:math's Point, a place or a direction
typedef Pin = ({int ring, int step});

const size = 640.0; // the picture is 640 units wide and high
const middle = Spot(300, 318);
const steps = 32, step = 2 * pi / steps; // holes in one ring
const inner = 84.0, between = 18.6; // the first ring, and from ring to ring
const edge = 270.0;
const motor =
    0.62; // how fast the clockwork turns the disc, in radians a second

// Eight rings are notes that all sound well together, from the middle outwards;
// the last two are drums.
const notes = ['C4', 'D4', 'F4', 'G4', 'A4', 'C5', 'D5', 'F5'];
const rings = 10;

// Where each ring has its pins. The first two tunes are traditional.
const discs = {
  'auld': [
    [30], [], [0, 3, 4, 11, 16, 19], [8, 12], [6, 14, 20], [22], [24], [], //
    [2, 10, 18, 26], [0, 8, 16, 24],
  ],
  'jasmine': [
    [], [], [], [], [0, 2, 22], [3, 8, 10, 12, 16, 18, 20, 23, 28], //
    [4, 7, 11, 24, 26], [5, 6],
    [4, 12, 20, 28], [0, 16],
  ],
  'rain': [
    [0, 10, 16],
    [6, 26],
    [3, 13, 19, 29],
    [8, 24],
    [5, 14, 21],
    [2, 11, 18, 27],
    [7, 23, 30], [15, 31], //
    [1, 4, 6, 9, 12, 14, 17, 20, 22, 25, 28, 30], [0, 11, 16, 27],
  ],
  'empty': [<int>[]],
};

double radius(int ring) => inner + ring * between;
Spot polar(double angle, double length) =>
    Spot(cos(angle) * length, sin(angle) * length);

// The hole nearest to a place on a disc that is turned by this
// angle.
Pin? holeAt(Spot p, double angle) {
  final ring = ((p.magnitude - inner) / between).round();
  if (ring < 0 || ring >= rings || p.magnitude > edge) return null;
  final turned = angle - atan2(p.y, p.x);
  return (ring: ring, step: (turned / step).round() % steps);
}

class Brass {
  Brass(this.stage) {
    stage.append(canvas);
    resize();
  }

  final web.HTMLElement stage;
  final canvas = web.HTMLCanvasElement(), plate = web.HTMLCanvasElement();
  late final pen = canvas.getContext('2d') as web.CanvasRenderingContext2D;

  void resize() {
    final dots = stage.clientWidth * min(web.window.devicePixelRatio, 2);
    canvas.width = canvas.height = dots.round();
    drawPlate(dots / size);
  }

  void disc(web.CanvasRenderingContext2D pen, Spot at, double r, String paint) {
    pen
      ..beginPath()
      ..arc(at.x, at.y, r, 0, 2 * pi)
      ..fillStyle = paint.toJS
      ..fill();
  }

  // Grooves and holes never change, so they are drawn once and then turned.
  void drawPlate(double scale) {
    plate.width = plate.height = (edge * 2 * scale).round();
    final pen = plate.getContext('2d') as web.CanvasRenderingContext2D
      ..scale(scale, scale)
      ..translate(edge, edge)
      ..strokeStyle = '#c08f28'.toJS;
    for (var ring = 0; ring < rings; ring++) {
      pen
        ..beginPath()
        ..arc(0, 0, radius(ring), 0, 2 * pi)
        ..stroke();
      for (var i = 0; i < steps; i++) {
        final hole = polar(-i * step, radius(ring));
        disc(pen, hole, i % 8 == 0 ? 5 : 3.9, '#5e3a14');
      }
    }
  }

  void bar(List<Spot> corners, String paint) {
    pen.beginPath();
    for (final corner in corners) {
      pen.lineTo(corner.x, corner.y);
    }
    pen
      ..closePath()
      ..fillStyle = paint.toJS
      ..fill();
  }

  void drawComb(List<double> bends) {
    // Low notes have long teeth. All of them end on the line from the middle to
    // the right, where the pins come past.
    double foot(double x) => 118 - (x - inner) * 0.3;
    for (final (away, paint, light) in [
      (7.0, '#8a6318', '#8a6318'),
      (3.0, '#54636d', '#54636d'),
      (0.0, '#c3d0d6', '#e6eef0'),
    ]) {
      final off = middle + Spot(away * 0.75, away);
      for (final (ring, bend) in bends.indexed) {
        final x = radius(ring), tip = bend;
        final wide = 6.6 - ring * 0.2;
        bar([
          off + Spot(x - wide, foot(x) + 4),
          off + Spot(x - 4 + tip * 0.4, tip),
          off + Spot(x + 4 + tip * 0.4, tip),
          off + Spot(x + wide, foot(x) + 4),
        ], tip.abs() > 0.8 ? light : paint);
      }
      bar([
        off + Spot(inner - 14, foot(inner - 14)),
        off + Spot(edge + 40, foot(edge + 40)),
        off + Spot(edge + 40, foot(edge + 40) + 30),
        off + Spot(inner - 14, foot(inner - 14) + 30),
      ], light);
    }
    for (final x in [inner + 4, inner + 100, edge + 22]) {
      final screw = middle + Spot(x, foot(x) + 15);
      disc(pen, screw + const Spot(1, 1.6), 7, '#54636d');
      disc(pen, screw, 7, '#e3b23c');
      pen
        ..lineWidth = 2
        ..strokeStyle = '#7d5a14'.toJS
        ..beginPath()
        ..moveTo(screw.x - 4, screw.y - 3)
        ..lineTo(screw.x + 4, screw.y + 3)
        ..stroke();
    }
  }

  void draw(double angle, Set<Pin> pins, Pin? near, List<double> bends) {
    final scale = canvas.width / size;
    pen
      ..setTransform(scale.toJS, 0, 0, scale, 0, 0)
      ..clearRect(0, 0, size, size);
    disc(pen, middle + const Spot(9, 13), edge + 3, '#54301b');
    disc(pen, middle + const Spot(3, 5), edge, '#94691a');
    disc(pen, middle, edge, '#e3b23c');
    // What brass does in the light: bright wedges that stay where they are
    // while the disc turns.
    for (final (from, wide) in [
      (3.6, 0.5),
      (4.3, 0.12),
      (0.5, 0.42),
      (1.1, 0.1),
    ]) {
      pen
        ..beginPath()
        ..moveTo(middle.x, middle.y)
        ..arc(middle.x, middle.y, edge - 5, from, from + wide)
        ..fillStyle = '#efcc6b'.toJS
        ..fill();
    }
    pen
      ..save()
      ..translate(middle.x, middle.y)
      ..rotate(angle)
      ..drawImage(plate, -edge, -edge, edge * 2, edge * 2)
      ..restore();
    if (near case final hole?) {
      final at = polar(angle - hole.step * step, radius(hole.ring));
      disc(pen, middle + at, 8, pins.contains(hole) ? '#7d5a14' : '#fff6d8');
    }
    for (final pin in pins) {
      final at = middle + polar(angle - pin.step * step, radius(pin.ring));
      disc(pen, at + const Spot(3, 4), 6.4, '#7d5a14');
      disc(pen, at, 6.4, '#a82e20');
      disc(
        pen,
        at - const Spot(1.2, 1.8),
        6,
        pin.ring < 8 ? '#e2503c' : '#f6f0df',
      );
    }
    // The spindle in the middle.
    disc(pen, middle + const Spot(4, 6), 40, '#94691a');
    disc(pen, middle, 40, '#c3d0d6');
    disc(pen, middle, 27, '#e6eef0');
    bar([
      for (var i = 0; i < 6; i++) middle + polar(angle + i * pi / 3, 14),
    ], '#54636d');
    drawComb(bends);
  }
}
