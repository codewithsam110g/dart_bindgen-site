// Sticker wall: peel stickers off a sheet and stick them on a laptop lid.
// konva, a JavaScript library, draws them and says which one the pointer is on.
// Its Dart bindings were generated from its TypeScript declarations; this file
// is ordinary Dart.
import 'dart:convert';
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_konva/Group.dart';
import 'package:bindgen_konva/Layer.dart';
import 'package:bindgen_konva/Stage.dart';
import 'package:web/web.dart' as web;

import 'vinyl.dart';

const drawingsUrl = '/demos/sticker-wall/assets/stickers.json';
const mostStickers = 40;
final random = Random();

web.Element find(String selector) => web.document.querySelector(selector)!;
void say(String text) => find('#note').textContent = text;

Future<void> main() async {
  // The drawings are one JSON file. fetch returns a Promise, awaited as a
  // Future; the site's font has to be there before texts are drawn with it.
  final response = await web.window.fetch(drawingsUrl.toJS).toDart;
  final text = (await response.text().toDart).toDart;
  final drawings = {
    for (final Map drawing in jsonDecode(text)) '${drawing['name']}': drawing,
  };
  await web.document.fonts.load('800 16px "Recursive Variable"').toDart;

  final stage = Stage(
    config({'container': 'stage', 'width': width, 'height': height}),
  );
  // A layer is a canvas of its own. A sticker that moves is in the air, so the
  // ones on the lid are not drawn again for it.
  final table = Layer(), wall = Layer(), air = Layer();
  stage
    ..add(table)
    ..add(wall)
    ..add(air);
  layDesk(table);

  void fit([web.Event? _]) {
    final scale = find('#stage').clientWidth / width;
    stage.setAttrs(
      config({
        'width': width * scale,
        'height': height * scale,
        'scaleX': scale,
        'scaleY': scale,
      }),
    );
  }

  fit();
  web.window.addEventListener('resize', fit.toJS);

  final stickers = <Sticker>[];
  Sticker? held;
  Spot grip = const Spot(0, 0); // where it is held, on the sticker itself
  Spot hand = const Spot(0, 0);

  Spot pointer() {
    final p = stage.getPointerPosition()!;
    return Spot(p.x.toDouble(), p.y.toDouble()) *
        (width / find('#stage').clientWidth);
  }

  late final void Function(Sticker sticker, Spot at) pick;

  Sticker stick(String name, Spot at, double angle) {
    final sticker = Sticker(drawings[name]!, at, angle);
    stickers.add(sticker);
    wall.add(sticker.group);
    // konva finds the shape under the pointer, and the event bubbles up to the
    // group it is in. The overloads of `on` differ by their parameters, not by
    // event names, so they keep numbers: on_1 takes an event and a handler.
    void onDown(JSAny _) {
      if (sticker.falling) return;
      hand = pointer();
      final at = turned(hand - sticker.at, -sticker.angle);
      pick(sticker, at.magnitude < 8 ? const Spot(8, -8) : at);
    }

    sticker.group.on_1('pointerdown'.toJS, onDown.toJS);
    return sticker;
  }

  void save() => web.window.localStorage.setItem(
    'sticker-wall',
    jsonEncode([
      for (final s in stickers)
        if (!s.falling) s,
    ]),
  );

  bool onLid(Spot p) => lid.containsPoint(p);

  // Everything that moves. It runs only while something does.
  double? last;
  var ticking = false;
  late final void Function() wake;

  void frame(double ms) {
    ticking = false;
    final dt = ((ms - (last ?? ms - 16)) / 1000).clamp(0.001, 0.04);
    last = ms;
    var moving = false;
    for (final s in [...stickers]) {
      if (s.still) continue;
      if (s == held) {
        // The held point follows the hand and the rest is dragged behind it.
        final arm = turned(grip, s.angle);
        final way = (hand - s.at - arm) * (1 - exp(-dt * 30));
        s.angle +=
            (arm.x * way.y - arm.y * way.x) /
            (arm.magnitude * arm.magnitude + 1500);
        s.at = hand - turned(grip, s.angle) - (hand - s.at - arm - way);
        s.speed = s.speed * 0.8 + way * (0.2 / dt);
        // The corner that comes last curls up most.
        final pace = s.speed.magnitude;
        if (pace > 60) {
          final trailing = atan2(-s.speed.y, -s.speed.x) - s.angle;
          s.corner +=
              ((trailing - s.corner + pi) % (2 * pi) - pi) * (1 - exp(-dt * 7));
        }
        moving = s.ease(1, 0.42 + min(pace / 3500, 0.22), dt) || pace > 2;
      } else if (s.falling) {
        s
          ..speed += Spot(0, 2600 * dt)
          ..at += s.speed * dt
          ..angle += dt * 2.2;
        moving = true;
        s.settle();
        if (s.at.y > height + 90) {
          s.group.destroy();
          stickers.remove(s);
        }
      } else {
        moving = s.ease(0, 0, dt) || moving;
        if (s.still) s.group.moveTo(wall);
      }
    }
    moving ? wake() : last = null;
  }

  wake = () {
    if (ticking) return;
    ticking = true;
    web.window.requestAnimationFrame(frame.toJS);
  };

  pick = (sticker, at) {
    held = sticker;
    grip = at;
    sticker
      ..corner = atan2(at.y, at.x)
      ..speed = const Spot(0, 0)
      ..still = false
      ..group.moveTo(air);
    stickers
      ..remove(sticker)
      ..add(sticker);
    wake();
  };

  void onMove(JSAny _) {
    if (held == null) return;
    hand = pointer();
    wake();
  }

  void onUp(JSAny _) {
    final sticker = held;
    if (sticker == null) return;
    held = null;
    if (onLid(sticker.at)) {
      say('Pull it over the edge of the lid to throw it away.');
    } else {
      sticker.falling = true;
      say('Gone.');
    }
    save();
    wake();
  }

  // The sheet: every sticker once, at two thirds of its size. It never runs out.
  Spot cell(int i) => Spot(
    sheet.left + (i % 6 + 0.5) * sheet.width / 6,
    sheet.top + (i ~/ 6 + 0.5) * sheet.height / 2,
  );
  for (final (i, drawing) in drawings.values.indexed) {
    final place = Group(
      config({'x': cell(i).x, 'y': cell(i).y, 'scaleX': 0.62, 'scaleY': 0.62}),
    );
    void onDown(JSAny _) {
      if (stickers.length >= mostStickers) {
        return say('The lid is full. Pull one off first.');
      }
      hand = pointer();
      pick(stick('${drawing['name']}', hand, 0), const Spot(18, -14));
    }

    table.add(
      place
        ..on_1('pointerdown'.toJS, onDown.toJS)
        ..add(outline(drawing, '#e0cf9f', {'x': 2, 'y': 3}))
        ..add(printed(drawing)),
    );
  }

  stage.on_1('pointermove'.toJS, onMove.toJS);
  web.window
    ..addEventListener('pointerup', onUp.toJS)
    ..addEventListener('pointercancel', onUp.toJS);

  void onClick(String selector, void Function() action) =>
      find(selector)
          .addEventListener('click', ((web.Event _) => action()).toJS);

  Spot somewhere() => Spot(
    lid.left + 80 + random.nextDouble() * (lid.width - 160),
    lid.top + 70 + random.nextDouble() * (lid.height - 140),
  );
  onClick('#stick', () {
    if (stickers.length >= mostStickers) return say('The lid is full.');
    final names = drawings.keys.toList();
    stick(
        names[random.nextInt(names.length)],
        somewhere(),
        random.nextDouble() * 0.7 - 0.35,
      )
      ..lift = 1
      ..peel = 0.6
      ..corner = -0.8;
    save();
    wake();
  });
  onClick('#clean', () {
    for (final (i, s) in stickers.indexed) {
      s
        ..falling = true
        ..still = false
        ..speed = Spot(random.nextDouble() * 200 - 100, -120.0 - i * 25);
    }
    save();
    wake();
  });

  // konva turns the part of the stage with the lid into a PNG.
  onClick('#save', () {
    final scale = find('#stage').clientWidth / width;
    final picture = stage.toDataURL(
      config({
        'x': (lid.left - 14) * scale,
        'y': (lid.top - 10) * scale,
        'width': (lid.width + 34) * scale,
        'height': (lid.height + 28) * scale,
        'pixelRatio': 2 / scale,
      }),
    );
    web.HTMLAnchorElement()
      ..href = picture
      ..download = 'sticker-wall.png'
      ..click();
    say('Saved as sticker-wall.png.');
  });

  // The wall as it was left in this browser, or three stickers to begin with.
  final kept = web.window.localStorage.getItem('sticker-wall');
  if (kept != null) {
    for (final Map s in jsonDecode(kept)) {
      if (!drawings.containsKey(s['name'])) continue;
      final at = Spot((s['x'] as num).toDouble(), (s['y'] as num).toDouble());
      stick('${s['name']}', at, (s['angle'] as num).toDouble());
    }
  } else {
    stick('duck', const Spot(170, 150), -0.18);
    stick('name tag', const Spot(395, 265), 0.12);
    stick('semicolon', const Spot(585, 130), 0.2);
  }
  say('Peel a sticker off the sheet and put it on the lid.');
}
