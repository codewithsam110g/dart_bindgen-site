// The pond as it looks: every fish, leaf and crumb is cut out of paper. Light
// comes from the upper left, so cut edges and shadows are below and right.
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_pixi_js/index.dart' hide Point;

typedef Spot = Point<double>; // dart:math's Point, a place or a direction

const size = 640.0; // the pond is drawn on a square of this many units
const middle = Spot(size / 2, size / 2);
final random = Random();

double between(double a, double b) => a + (b - a) * random.nextDouble();
Spot polar(double angle, [double length = 1]) =>
    Spot(cos(angle) * length, sin(angle) * length);
double angleOf(Spot p) => atan2(p.y, p.x);
double turn(double from, double to) =>
    (to - from + pi) % (2 * pi) - pi; // the short way round

// Cutting a shape out of paper. Graphics.fill is overloaded by its parameter
// types, so the generator numbers the overloads: fill_1 takes one style.
Graphics cut(Graphics g, List<Spot> outline, int colour) => g
    .poly(
      [
            for (final p in outline) ...[p.x, p.y],
          ].jsify()
          as JSArray<JSAny?>,
    )
    .fill_1(colour.toJS as FillInput);

int darker(int colour, double by) =>
    ((colour >> 16) * by).round() << 16 |
    ((colour >> 8 & 255) * by).round() << 8 |
    ((colour & 255) * by).round();

void put(Graphics g, Spot at, double angle, [double scale = 1]) {
  g.position.set(at.x, at.y);
  g.rotation = angle;
  g.scale.set(scale);
}

// How far the edge of the pond is from the middle, in each direction.
double shore(double angle, [double by = 1]) {
  final corner = pow(
    pow(cos(angle).abs(), 3) + pow(sin(angle).abs(), 3),
    -1 / 3,
  );
  return 298 *
      by *
      corner *
      (1 + 0.03 * sin(angle * 3 + by * 5) + 0.02 * sin(angle * 5));
}

// The part of one shape that lies on another, both without hollows: a patch
// runs over several plates of a fish and is cut along their edges.
List<Spot> overlap(List<Spot> patch, List<Spot> plate) {
  for (var i = 0; i < plate.length; i++) {
    final a = plate[i], edge = plate[(i + 1) % plate.length] - a;
    double inside(Spot p) => edge.x * (p.y - a.y) - edge.y * (p.x - a.x);
    final kept = <Spot>[];
    for (var j = 0; j < patch.length; j++) {
      final p = patch[j], q = patch[(j + 1) % patch.length];
      final (dp, dq) = (inside(p), inside(q));
      if (dp >= 0) kept.add(p);
      if (dp * dq < 0) kept.add(p + (q - p) * (dp / (dp - dq)));
    }
    patch = kept;
  }
  return patch;
}

// One cut-out: its face, its cut edge below and to the right (the light comes
// from the upper left), and its shadow on the floor of the pond.
class Cutout {
  Cutout(
    List<Spot> outline,
    int colour,
    this.height,
    Container shadows,
    Container on,
  ) : face = cut(Graphics(), outline, colour),
      edge = cut(Graphics(), outline, darker(colour, 0.68)),
      shade = cut(Graphics(), outline, 0x4e8f88) {
    shadows.addChild(shade);
    on
      ..addChild(edge)
      ..addChild(face);
  }

  final Graphics face, edge, shade;
  final double height;

  void place(Spot at, double angle, [double scale = 1, double lift = 0]) {
    put(face, at, angle, scale);
    put(edge, at + const Spot(1.4, 2.2) * scale, angle, scale);
    put(shade, at + const Spot(0.6, 0.8) * (height + lift), angle, scale);
  }

  void remove() {
    for (final g in [face, edge, shade]) {
      g.destroy();
    }
  }
}

const link = 15.0, links = 7;

// Half the width of a koi, measured from the nose along its back.
double girth(double x) {
  final s = x / (link * links);
  if (s < 0.38) return 18 * sqrt(max(0, 1 - pow(1 - s / 0.38, 2)));
  return 5 + 13 * (0.5 + 0.5 * cos(pi * (s - 0.38) / 0.62));
}

const white = 0xfbf5e6, red = 0xe5432d, ink = 0x252833, gold = 0xf4b533;
const blue = 0x6d8fb0, orange = 0xf0792b;
const coats = [
  [white, red, red],
  [ink, red, white],
  [gold, orange, white],
  [white, ink, red],
  [blue, white, orange],
  [orange, white, ink],
  [red, white, white],
];

// A fish of ten pieces: a head and six plates, two side fins and a tail.
class PaperFish {
  PaperFish(List<int> coat, Container shadows) {
    final height = between(16, 30);
    Cutout piece(List<Spot> outline, int colour) =>
        Cutout(outline, colour, height, shadows, body);

    tail = piece(const [
      Spot(-4, -4), Spot(14, -8), Spot(40, -21), Spot(33, -7), //
      Spot(27, 0), Spot(33, 7), Spot(40, 21), Spot(14, 8), Spot(-4, 4),
    ], coat[0]);
    fins = [
      for (final side in [-1.0, 1.0])
        piece([
          const Spot(-5, 0), Spot(4, side * 13), Spot(15, side * 25), //
          Spot(23, side * 21), Spot(20, side * 9), const Spot(7, 0),
        ], coat[0]),
    ];

    // Patches lie across the whole back; each plate gets its own part of them.
    final patches = [
      for (var x = between(2, 14), i = 0; x < 105; x += between(24, 38), i++)
        (Spot(x, between(-11, 11)), between(9, 17), coat[1 + i % 2]),
    ];
    // Drawn from the tail to the head, so each plate covers the next one.
    plates = [
      for (var i = links - 1; i >= 0; i--)
        () {
          final from = i * link, w = girth(from + link);
          final back = [for (var a = 90; a >= -90; a -= 18) a * pi / 180];
          final front = [
            for (var x = -5.0; x < link; x += 2)
              if (from + x >= 0) x,
          ];
          final outline = [
            for (final x in front) Spot(x, girth(from + x)),
            for (final a in back) Spot(link + 6 * cos(a), w * sin(a)),
            for (final x in front.reversed) Spot(x, -girth(from + x)),
          ].reversed.toList();
          final plate = piece(outline, coat[0]);
          for (final (centre, r, colour) in patches) {
            final blob = [
              for (var a = 0; a < 9; a++)
                centre - Spot(from, 0) + polar(a * 2 * pi / 9 + r, r),
            ];
            final part = overlap(blob, outline);
            if (part.length > 2) cut(plate.face, part, colour);
          }
          if (i == 0) {
            for (final side in [-1, 1]) {
              plate.face
                  .circle(8, side * 10.5, 2.3)
                  .fill_1(ink.toJS as FillInput);
            }
          }
          return plate;
        }(),
    ].reversed.toList();
  }

  final body = Container();
  late final Cutout tail;
  late final List<Cutout> fins, plates; // plates run from head to tail
  double tailAngle = 0;

  // Bends the pieces along the spine. A wave runs over it from head to tail,
  // and `swing` says how far the wave has come.
  void bend(
    List<Spot> spine, {
    required double grown,
    required double swing,
    required double vigour,
    required double speed,
    required double turning,
    required double dt,
  }) {
    final bent = [
      for (var i = 0; i <= links; i++)
        () {
          final along = spine[max(0, i - 1)] - spine[max(0, i - 1) + 1];
          final wide = 14 * vigour * grown * (0.12 + pow(i / links, 1.7));
          return spine[i] +
              polar(angleOf(along) + pi / 2, wide * sin(swing - i * 0.78));
        }(),
    ];
    var angle = 0.0;
    for (var i = 0; i < links; i++) {
      angle = angleOf(bent[i + 1] - bent[i]);
      plates[i].place(bent[i], angle, grown);
      if (i == 1) {
        // The side fins fold back at speed and open to brake and to turn.
        final fold = (speed / 160).clamp(0, 1) * 0.8;
        for (final (n, side) in [(0, -1.0), (1, 1.0)]) {
          final row = 0.16 * sin(swing * 0.6 + n) - turning * side * 0.12;
          final root = bent[2] + polar(angle + side * pi / 2, 13 * grown);
          fins[n].place(root, angle - side * (fold + row), grown);
        }
      }
    }
    // The tail is a loose piece of paper: it comes after the body, late.
    tailAngle += turn(tailAngle, angle) * (1 - exp(-dt * 11));
    tailAngle = angle + turn(angle, tailAngle).clamp(-0.9, 0.9);
    tail.place(bent[links], tailAngle, grown);
  }
}

Cutout paperCrumb(Container shadows, Container on) {
  final outline = [
    for (var i = 0; i < 5; i++) polar(i * 2 * pi / 5, between(3, 5.5)),
  ];
  return Cutout(outline, 0xc9762f, 34, shadows, on);
}

Cutout paperLeaf(double radius, Container shadows, Container on) {
  final outline = [
    const Spot(-6, 0),
    for (var a = 0.28; a < 2 * pi - 0.2; a += 0.22) polar(a, radius),
  ];
  final paper = Cutout(outline, 0x3f8f4f, 40, shadows, on);
  // Slits cut along the veins.
  for (var a = 0.8; a < 6; a += 0.67) {
    paper.face
      ..moveTo(cos(a) * radius * 0.22, sin(a) * radius * 0.22)
      ..lineTo(cos(a) * radius * 0.86, sin(a) * radius * 0.86);
  }
  paper.face.stroke({'width': 2.2, 'color': 0x2a6a3c}.jsify());
  return paper;
}

// A ring on the water: it grows and gets thinner until it is gone.
class Ring {
  Ring(this.at, this.reach);
  final Spot at;
  final double reach;
  final line = Graphics();
  double age = 0;

  void grow(double dt) {
    age += dt * 1.3;
    line
      ..clear()
      ..circle(at.x, at.y, 5 + reach * sqrt(age))
      ..stroke({'width': 4 * max(0, 1 - age), 'color': white}.jsify());
  }
}

// A whole sheet with a hole in it, and the shadow it casts on the one below.
void sheet(
  Container floor,
  Container on,
  double hole,
  int colour,
  int shade,
  double height,
) {
  final edge = [
    for (var a = 0.0; a < 2 * pi; a += pi / 60) polar(a, shore(a, hole)),
  ];
  for (final (paper, away, into) in [
    (shade, height, floor),
    (colour, 0.0, on),
  ]) {
    final g = Graphics();
    cut(g, const [
      Spot(-30, -30), Spot(size, -30), Spot(size, size), Spot(-30, size), //
    ], paper);
    final by = middle + const Spot(0.6, 0.8) * away;
    g.poly(
      [
            for (final p in edge) ...[p.x + by.x, p.y + by.y],
          ].jsify()
          as JSArray<JSAny?>,
    );
    g.cut();
    into.addChild(g);
  }
}
