// The board as it looks: painted wood, drawn on a canvas. Light comes from the
// upper left of the picture, so on the board its direction changes as the board
// turns.
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_types_matter_js/index.dart' show Body;
import 'package:web/web.dart' as web;

typedef Spot = Point<double>; // dart:math's Point, a place or a direction

// The picture is 640 units wide and high. The board stands in the middle of it,
// and everything on the board is measured from there.
const size = 640.0;
const halfWidth = 215.0, halfHeight = 285.0, frame = 17.0;
const ballSize = 9.0, pegSize = 7.0;

const paints = ['#d8432f', '#f2b134', '#2d5fa4', '#f8f1e0', '#2f8a5f'];
const darks = ['#8c2417', '#a87412', '#163663', '#b9a988', '#17503a'];
const shadow = '#cfa873';

Spot turned(Spot p, double by) =>
    Spot(p.x * cos(by) - p.y * sin(by), p.x * sin(by) + p.y * cos(by));

class Wood {
  Wood(this.stage) {
    stage.append(canvas);
    resize();
    web.window.addEventListener('resize', resize.toJS);
  }

  final web.HTMLElement stage;
  final canvas = web.HTMLCanvasElement();
  late final pen = canvas.getContext('2d') as web.CanvasRenderingContext2D;
  Spot light = const Spot(0, 0);

  void resize([web.Event? _]) {
    final dots = stage.clientWidth * min(web.window.devicePixelRatio, 2);
    canvas.width = canvas.height = dots.round();
  }

  // The board shrinks a little while it stands across, to fit the picture.
  double zoom(double angle) {
    final (c, s) = (cos(angle).abs(), sin(angle).abs());
    const w = halfWidth + frame, h = halfHeight + frame;
    return min(1, 312 / max(h * c + w * s, w * c + h * s));
  }

  void plank(Spot at, double angle, double w, double h, String paint) {
    pen
      ..save()
      ..translate(at.x, at.y)
      ..rotate(angle)
      ..beginPath()
      ..roundRect(-w / 2, -h / 2, w, h, 4.toJS)
      ..fillStyle = paint.toJS
      ..fill()
      ..restore();
  }

  void round(Spot at, double r, String paint) => pen
    ..beginPath()
    ..arc(at.x, at.y, r, 0, 2 * pi)
    ..fillStyle = paint.toJS
    ..fill();

  void drawBoard() {
    const middle = Spot(0, 0);
    const w = (halfWidth + frame) * 2, h = (halfHeight + frame) * 2;
    plank(light * 16, 0, w, h, '#6f9fb8');
    for (final away in [9.0, 6.0, 3.0]) {
      plank(light * away, 0, w, h, '#15403a');
    }
    plank(middle, 0, w, h, '#227062');
    // The frame is higher than the board and throws a shadow on it.
    plank(middle, 0, halfWidth * 2, halfHeight * 2, shadow);
    pen
      ..save()
      ..beginPath()
      ..rect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2)
      ..clip();
    plank(light * 9, 0, halfWidth * 2, halfHeight * 2, '#f0d8ab');
    pen
      ..lineWidth = 2
      ..strokeStyle = '#e2c18a'.toJS;
    for (var x = -200.0; x < 215; x += 23) {
      final bow = 16 * sin(x * 1.7);
      pen
        ..beginPath()
        ..moveTo(x, 10 - halfHeight)
        ..bezierCurveTo(x + bow, -90, x - bow, 90, x + bow / 2, halfHeight - 10)
        ..stroke();
    }
    pen.restore();
  }

  void drawWheel(Body wheel) {
    final at = Spot(wheel.position.x.toDouble(), wheel.position.y.toDouble());
    final angle = wheel.angle.toDouble();
    final across = wheel.parts.toDart[1].bounds;
    final reach = max(
      across.max.x - across.min.x,
      across.max.y - across.min.y,
    ).toDouble();
    // The planks as long as they are, whichever way they stand.
    final long = reach / max(cos(angle).abs(), sin(angle).abs());
    for (final (away, paint) in [
      (13.0, shadow),
      (6.0, '#6d3f1c'),
      (3.0, '#6d3f1c'),
      (0.0, '#c98645'),
    ]) {
      plank(at + light * away, angle, long, 9, paint);
      plank(at + light * away, angle + pi / 2, long, 9, paint);
    }
    round(at + light * 3, 10, '#8c2417');
    round(at, 10, '#d8432f');
    round(at, 3, '#8c2417');
  }

  void draw(
    double angle,
    List<Body> pegs,
    List<Body> wheels,
    List<Body> balls,
  ) {
    light = turned(const Spot(0.6, 0.8), -angle);
    final scale = canvas.width / size * zoom(angle);
    pen
      ..setTransform(1.toJS, 0, 0, 1, 0, 0)
      ..clearRect(0, 0, canvas.width, canvas.height)
      ..translate(canvas.width / 2, canvas.height / 2)
      ..scale(scale, scale)
      ..rotate(angle);
    drawBoard();

    List<Spot> places(List<Body> bodies) => [
      for (final body in bodies)
        Spot(body.position.x.toDouble(), body.position.y.toDouble()),
    ];
    // All shadows first: no ball throws one on top of another.
    final (pegsAt, ballsAt) = (places(pegs), places(balls));
    pen
      ..save()
      ..beginPath()
      ..rect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2)
      ..clip();
    for (final at in ballsAt) {
      round(at + light * 8, ballSize, shadow);
    }
    pen.restore();
    for (final at in pegsAt) {
      round(at + light * 13, pegSize, shadow);
    }
    wheels.forEach(drawWheel);
    for (final (i, at) in ballsAt.indexed) {
      final paint = balls[i].id.toInt() % paints.length;
      round(at, ballSize, darks[paint]);
      round(at - light * 1.7, ballSize - 1.7, paints[paint]);
      round(at - light * 4.6, 2.1, '#ffffff');
    }
    for (final at in pegsAt) {
      for (var away = 8.0; away > 0; away -= 2) {
        round(at + light * away, pegSize, '#1b2f52');
      }
      round(at, pegSize, '#3c63a5');
    }
  }
}
