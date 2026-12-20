// Peg drop: a physics toy. matter-js is a JavaScript library. Its Dart bindings
// were generated from its TypeScript declarations; this file is ordinary Dart.
import 'dart:async';
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_types_matter_js/index.dart';
import 'package:web/web.dart' as web;

const width = 480.0;
const height = 640.0;
const binValues = [100, 25, 5, 1, 5, 25, 100];
final binWidth = width / binValues.length;

final random = Random();
var score = 0;
var dropped = 0;

web.Element find(String selector) => web.document.querySelector(selector)!;

void setText(String selector, Object value) =>
    find(selector).textContent = '$value';

// The page's CSS holds the colours, so the board follows light and dark mode.
String token(String name) =>
    web.window.getComputedStyle(find('#stage')).getPropertyValue(name).trim();

// Options for a body are a plain JavaScript object, built with a typed factory.
// Everything except a piece stays where it is put.
IChamferableBodyDefinition style(String label, {bool sensor = false}) {
  final colour = switch (label) {
    'peg' => '--peg',
    'piece' => '--piece',
    _ => '--rail',
  };
  return IChamferableBodyDefinition(
    label: label,
    isStatic: label != 'piece',
    isSensor: sensor,
    restitution: 0.5,
    render: IBodyRenderOptions(fillStyle: token(colour), visible: !sensor),
  );
}

Body peg(num x, num y) => Bodies.circle(x, y, 5, style('peg'));

Body rail(num x, num y, num w, num h) =>
    Bodies.rectangle(x, y, w, h, style('rail'));

// An invisible strip at the bottom of each bin. It only reports touches.
Body bin(int index) => Bodies.rectangle(
  (index + 0.5) * binWidth,
  height - 20,
  binWidth - 6,
  20,
  style('bin:${binValues[index]}', sensor: true),
);

void main() {
  final engine = Engine.create();
  final world = engine.world;
  final render = Render.create(
    IRenderDefinition(
      engine: engine,
      element: find('#stage') as web.HTMLElement,
      options: IRendererOptions(
        width: width,
        height: height,
        wireframes: false,
        background: 'transparent',
      ),
    ),
  );

  final board = <Body>[
    for (var row = 0; row < 8; row++)
      for (var col = 0; col < (row.isEven ? 8 : 7); col++)
        peg((row.isEven ? 30 : 60) + col * 60, 90 + row * 55),
    for (var i = 1; i < binValues.length; i++)
      rail(i * binWidth, height - 45, 4, 90),
    for (var i = 0; i < binValues.length; i++) bin(i),
    rail(width / 2, height + 10, width, 20),
    rail(-10, height / 2, 20, height * 2),
    rail(width + 10, height / 2, 20, height * 2),
  ];
  Composite.add(world, board.toJS);

  // matter-js calls this Dart function for every new collision. The overload of
  // on for an engine's collisionStart is named after that event.
  void onCollision(IEventCollision<Engine> event) {
    for (final pair in event.pairs.toDart) {
      for (final (a, b) in [
        (pair.bodyA, pair.bodyB),
        (pair.bodyB, pair.bodyA),
      ]) {
        if (!a.label.startsWith('bin:') || b.label != 'piece') continue;
        b.label = 'scored';
        score += int.parse(a.label.substring(4));
        setText('#score', score);
        Timer(const Duration(milliseconds: 400), () {
          Composite.remove(world, b);
        });
      }
    }
  }

  Events.on_collisionStart(engine, 'collisionStart', onCollision.toJS);

  // After each frame, write the value of every bin on the canvas.
  void drawBinValues(JSAny? _) {
    final context = render.context;
    context
      ..font = '600 14px "Recursive Variable", sans-serif'
      ..textAlign = 'center'
      ..fillStyle = token('--rail').toJS;
    for (var i = 0; i < binValues.length; i++) {
      context.fillText('${binValues[i]}', (i + 0.5) * binWidth, height - 8);
    }
  }

  // matter-js declares afterRender twice, so these overloads of on keep their
  // numbers: on_9 is the first one, for a Render.
  Events.on_9(render, 'afterRender', drawBinValues.toJS);

  void drop(double x) {
    final shape = find('input[name=shape]:checked') as web.HTMLInputElement;
    final options = style('piece');
    final piece = switch (shape.value) {
      'block' => Bodies.rectangle(x, 24, 26, 26, options),
      'hexagon' => Bodies.polygon(x, 24, 6, 15, options),
      _ => Bodies.circle(x, 24, 12, options),
    };
    // A value goes in (a Vector for the push), and the body joins the world.
    Body.setVelocity(piece, Vector.create(random.nextDouble() - 0.5, 0));
    Composite.add(world, piece);
    setText('#dropped', ++dropped);
  }

  void dropAtPointer(web.MouseEvent event) {
    final box = render.canvas.getBoundingClientRect();
    final x = (event.clientX - box.left) * width / box.width;
    drop(x.clamp(20, width - 20));
  }

  void dropAtRandom(web.Event _) => drop(30 + random.nextDouble() * 420);

  void reset(web.Event _) {
    for (final body in Composite.allBodies(world).toDart) {
      if (body.label == 'piece' || body.label == 'scored') {
        Composite.remove(world, body);
      }
    }
    score = dropped = 0;
    setText('#score', score);
    setText('#dropped', dropped);
  }

  find('#stage').addEventListener('click', dropAtPointer.toJS);
  find('#drop').addEventListener('click', dropAtRandom.toJS);
  find('#reset').addEventListener('click', reset.toJS);

  Render.run(render);
  // The generated names run_1 and run_2 are the two forms of Runner.run. The
  // declaration also lists run(engine), which matter-js 0.20 no longer accepts.
  Runner.run_1(Runner.create(), engine);
}
