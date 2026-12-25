// The stickers as they look: printed vinyl with a die-cut edge that peels off at
// a corner, and the slabs of the laptop, the desk and the sheet.
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_konva/Group.dart';
import 'package:bindgen_konva/Layer.dart';
import 'package:bindgen_konva/Shape.dart';
import 'package:bindgen_konva/shapes/Path.dart';
import 'package:bindgen_konva/shapes/Rect.dart';
import 'package:bindgen_konva/shapes/Text.dart';

typedef Spot = Point<double>; // dart:math's Point, a place or a direction

// The picture is 720 units wide and 640 high: the lid above, the sheet below.
const width = 720.0, height = 640.0;
const lid = Rectangle(20.0, 16.0, 680.0, 414.0);
const sheet = Rectangle(20.0, 458.0, 680.0, 166.0);
const reach = 72.0; // no sticker is larger than this, from its middle

double degrees(double angle) => angle * 180 / pi;
Spot turned(Spot p, double by) =>
    Spot(p.x * cos(by) - p.y * sin(by), p.x * sin(by) + p.y * cos(by));

// konva reads its settings from plain objects. Most of its config types have no
// typed factory in the bindings, so the objects are built from maps.
T config<T extends JSObject>(Map<String, Object?> values) =>
    values.jsify() as T;

Rect slab(Rectangle<double> r, double away, double round, String paint) => Rect(
  config({
    'x': r.left + away * 0.6,
    'y': r.top + away,
    'width': r.width,
    'height': r.height,
    'cornerRadius': round,
    'fill': paint,
    'listening': false,
  }),
);

// The outline of a sticker with its die-cut edge, in one colour.
Path outline(
  Map drawing,
  String paint, [
  Map<String, Object> more = const {},
]) => Path(
  config({
    'data': drawing['cut'],
    'fill': paint,
    'stroke': paint,
    'strokeWidth': 11,
    'lineJoin': 'round',
    ...more,
  }),
);

// The printed side. Paths and texts are both Shapes in the bindings, as they
// are in konva. It is drawn once and kept as a picture.
Group printed(Map drawing) {
  final group = Group()..add(outline(drawing, '#ffffff'));
  for (final Map part in drawing['parts']) {
    final Shape shape = part.containsKey('text')
        ? Text(
            config({
              'fontFamily': 'Recursive Variable, sans-serif',
              'fontStyle': '800',
              'align': 'center',
              'verticalAlign': 'middle',
              'width': 160,
              'height': 40,
              'offsetX': 80,
              'offsetY': 20,
              ...part,
            }),
          )
        : Path(config({'lineCap': 'round', 'lineJoin': 'round', ...part}));
    group.add(shape);
  }
  return group..cache(config({'pixelRatio': 3}));
}

class Sticker {
  Sticker(this.drawing, this.at, this.angle) {
    // A corner that is peeled off shows its white back, mirrored at the fold.
    // Three groups, one inside the other, do that: turn to the fold, mirror,
    // and turn back.
    front.add(frontTurn..add(printed(drawing)));
    mirror.add(backTurn..add(outline(drawing, '#dedbd0')));
    backTurn.add(
      outline(drawing, '#eceae2', {'strokeWidth': 8, 'fillEnabled': true}),
    );
    back.add(mirror);
    group
      ..add(shade)
      ..add(front)
      ..add(back);
    settle();
  }

  final Map drawing;
  Spot at; // its middle
  double angle;
  double lift = 0, peel = 0, corner = 0; // corner: where the fold looks to
  bool falling = false, still = false; // still: lying flat, nothing to do
  Spot speed = const Spot(0, 0);

  final group = Group();
  final front = Group(), back = Group(), mirror = Group();
  final frontTurn = Group(), backTurn = Group();
  late final shade = outline(drawing, '#10131a', {'opacity': 0.34});

  // Moves lift and peel towards a goal. Returns false when nothing changes any
  // more.
  bool ease(double toLift, double toPeel, double dt) {
    final part = 1 - exp(-dt * 15);
    lift += (toLift - lift) * part;
    peel += (toPeel - peel) * part;
    settle();
    final moving =
        (lift - toLift).abs() > 0.005 || (peel - toPeel).abs() > 0.005;
    still = !moving && toLift == 0;
    return moving;
  }

  void settle() {
    final fold = reach - peel * reach * 1.25;
    final around = degrees(corner);
    final flat = peel < 0.02;
    group.setAttrs(
      config({
        'x': at.x,
        'y': at.y,
        'rotation': degrees(angle),
        'scaleX': 1 + lift * 0.09,
        'scaleY': 1 + lift * 0.09,
      }),
    );
    final away = turned(const Spot(0.6, 0.8) * (2 + lift * 15), -angle);
    shade.setAttrs(config({'x': away.x, 'y': away.y}));
    // Both sides are cut off at the fold.
    final clip = {
      'rotation': around,
      'clipX': -200,
      'clipY': -200,
      'clipWidth': flat ? 400 : 200 + fold,
      'clipHeight': 400,
    };
    front.setAttrs(config(clip));
    back.setAttrs(config({...clip, 'visible': !flat}));
    mirror.setAttrs(config({'x': fold * 2, 'scaleX': -1}));
    for (final turn in [frontTurn, backTurn]) {
      turn.setAttrs(config({'rotation': -around}));
    }
  }

  Map<String, Object> toJson() => {
    'name': '${drawing['name']}',
    'x': at.x,
    'y': at.y,
    'angle': angle,
  };
}

// The laptop and the sheet, from below to above.
void layDesk(Layer table) {
  final hinge = Rectangle(lid.left + 150, lid.bottom - 6, 380.0, 16.0);
  for (final (part, away, round, paint) in [
    (hinge, 8.0, 4.0, '#c8743f'),
    (hinge, 0.0, 4.0, '#3a414c'),
    (lid, 15.0, 22.0, '#c8743f'),
    (lid, 6.0, 22.0, '#59626f'),
    (lid, 0.0, 22.0, '#97a3b1'),
    (sheet, 7.0, 3.0, '#c8743f'),
    (sheet, 0.0, 3.0, '#fff3d0'),
  ]) {
    table.add(slab(part, away, round, paint));
  }
}
