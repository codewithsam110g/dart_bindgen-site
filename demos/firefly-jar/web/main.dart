// Firefly jar: catch the fireflies before they blink out. pixi.js is a
// JavaScript library. Its Dart bindings were generated from its TypeScript
// declarations; this file is ordinary Dart.
import 'dart:js_interop';
import 'dart:js_interop_unsafe';
import 'dart:math';

import 'package:bindgen_pixi_js/index.dart';
import 'package:web/web.dart' as web;

const width = 360.0;
const height = 480.0;
final random = Random();

web.Element find(String selector) => web.document.querySelector(selector)!;

void setText(String selector, Object value) =>
    find(selector).textContent = '$value';

String token(String name) =>
    web.window.getComputedStyle(find('#stage')).getPropertyValue(name).trim();

// Graphics.fill is overloaded by its parameter types, so the generator keeps
// numbers: fill_2 takes a colour and an alpha. This is the only place that uses
// the numbered name.
Graphics disc(Graphics g, double radius, String colour, double alpha) {
  g.circle(0, 0, radius);
  return g.fill_2(colour.toJS, alpha);
}

// pixi.js declares Container and Application as an interface plus a class of
// the same name, and the bindings keep the two halves as separate types:
// Container and Container_2, Application and Application_2. Both describe one
// JavaScript object, so the program views it through the half that has the
// member it needs.
typedef Node = Container_2<JSAny?>;

class Firefly {
  Firefly(this.shape)
    : x = 40 + random.nextDouble() * (width - 80),
      y = height - 60 - random.nextDouble() * 120,
      angle = random.nextDouble() * 2 * pi,
      life = 4000 + random.nextDouble() * 3000,
      phase = random.nextDouble() * 2 * pi;

  final Graphics shape;
  late final node = shape as Node;
  double x, y, angle, life, phase;
  double age = 0;
  bool caught = false;

  // Alive until it is caught or its time is up, then it fades for half a
  // second.
  bool get gone => age > life + 500 || (caught && age > fadeFrom + 300);
  double fadeFrom = 0;
  bool get missed => !caught && age > life;
}

void main() async {
  final app = Application_2<JSAny?>();
  // init is asynchronous in pixi.js 8: a JavaScript Promise, awaited as a
  // Future.
  await app
      .init(
        {
              'width': width,
              'height': height,
              'backgroundAlpha': 0,
              'antialias': true,
              'resolution': web.window.devicePixelRatio,
              'autoDensity': true,
            }.jsify()
            as ApplicationOptions,
      )
      .toDart;
  final stage = app.stage as Node;
  find('#stage').append(app.canvas as web.HTMLCanvasElement);
  // Lets the PixiJS devtools extension find the application.
  web.window.setProperty('__PIXI_APP__'.toJS, app);

  // The jar: an outline drawn once.
  final jar = Graphics()
    ..roundRect(14, 14, width - 28, height - 28, 36)
    ..stroke({'width': 3, 'color': token('--jar'), 'alpha': 0.55}.jsify());
  stage.addChild(jar);

  final fireflies = <Firefly>[];
  var caught = 0, missed = 0;

  void spawn() {
    final shape = Graphics();
    disc(shape, 20, token('--glow'), 0.18);
    disc(shape, 5, token('--firefly'), 1);
    (shape as FederatedOptions)
      ..eventMode = 'static'
      ..cursor = 'pointer'.toJS;
    final firefly = Firefly(shape);
    void onCatch(JSAny? _) {
      if (firefly.caught || firefly.missed) return;
      firefly.caught = true;
      firefly.fadeFrom = firefly.age;
      setText('#caught', ++caught);
    }

    shape.on('pointerdown'.toJS, onCatch.toJS);
    stage.addChild(shape);
    fireflies.add(firefly);
  }

  void tick(Ticker ticker) {
    final ms = ticker.deltaMS.toDouble();
    for (final f in fireflies) {
      f.age += ms;
      f.angle += (random.nextDouble() - 0.5) * 0.25;
      f.x = (f.x + cos(f.angle) * ms * 0.03).clamp(36, width - 36);
      f.y = (f.y + sin(f.angle) * ms * 0.03 - ms * 0.004).clamp(
        36,
        height - 36,
      );
      final blink = 0.55 + 0.45 * sin(f.age / 220 + f.phase);
      final fade = f.caught
          ? 1 - (f.age - f.fadeFrom) / 300
          : f.age > f.life
          ? 1 - (f.age - f.life) / 500
          : 1.0;
      f.node
        ..x = f.x
        ..y = f.y
        ..alpha = (blink * fade).clamp(0, 1)
        ..scale.set(f.caught ? 1 + (f.age - f.fadeFrom) / 150 : 1);
      if (f.missed && f.age - ms <= f.life) setText('#missed', ++missed);
    }
    fireflies.removeWhere((f) {
      if (f.gone) stage.removeChild(f.shape);
      return f.gone;
    });
    while (fireflies.where((f) => !f.caught && !f.missed).length < 6) {
      spawn();
    }
  }

  (app as Application).ticker.add(tick.toJS);

  find('#catch-one').addEventListener(
    'click',
    ((web.Event _) {
      final alive = fireflies.where((f) => !f.caught && !f.missed);
      if (alive.isEmpty) return;
      final oldest = alive.reduce((a, b) => a.age > b.age ? a : b);
      oldest.caught = true;
      oldest.fadeFrom = oldest.age;
      setText('#caught', ++caught);
    }).toJS,
  );
  find('#restart').addEventListener(
    'click',
    ((web.Event _) {
      for (final f in fireflies) {
        stage.removeChild(f.shape);
      }
      fireflies.clear();
      caught = missed = 0;
      setText('#caught', 0);
      setText('#missed', 0);
    }).toJS,
  );
  setText('#note', 'Click or tap a firefly to catch it.');
}
