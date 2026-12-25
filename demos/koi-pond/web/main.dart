// Koi pond: fish cut from paper, jointed like puppets, that learn to trust you.
// pixi.js is a JavaScript library. Its Dart bindings were generated from its
// TypeScript declarations; this file is ordinary Dart.
import 'dart:js_interop';
import 'dart:js_interop_unsafe';
import 'dart:math';

import 'package:bindgen_pixi_js/index.dart' hide Point;
import 'package:web/web.dart' as web;

import 'paper.dart';
import 'pond.dart';

void main() async {
  final board = find('#stage');
  final app = Application<JSAny?>();
  // init is asynchronous in pixi.js 8: a JavaScript Promise, awaited as a
  // Future.
  await app
      .init(
        {
              'width': size,
              'height': size,
              'backgroundAlpha': 0,
              'antialias': true,
              'resolution': 2,
            }.jsify()
            as ApplicationOptions,
      )
      .toDart;
  // The canvas is typed by the renderer's type parameter, which Dart cannot
  // spell, so the bindings name it with a placeholder and it is cast here.
  board.append(app.canvas as web.HTMLCanvasElement);
  // Lets the PixiJS devtools extension find the application.
  web.window.setProperty('__PIXI_APP__'.toJS, app);

  final pond = Pond();
  final layers = [
    pond.floor,
    pond.shadows,
    pond.water,
    pond.surface,
    pond.bank,
  ];
  for (final layer in layers) {
    app.stage.addChild(layer);
  }
  final deepest = cut(Graphics(), const [
    Spot(0, 0), Spot(size, 0), Spot(size, size), Spot(0, size), //
  ], 0x79bfb2);
  pond.floor.addChild(deepest);
  sheet(pond.floor, pond.floor, 0.56, 0x97d1c0, 0x5fa69b, 8);
  sheet(pond.floor, pond.floor, 0.8, 0xb7e1cd, 0x79b9ab, 9);
  sheet(pond.floor, pond.bank, 1, 0x1f4a3b, 0x74ad9d, 16);
  for (final (x, y, radius) in [
    (150.0, 170.0, 62.0),
    (235.0, 105.0, 38.0),
    (505.0, 470.0, 56.0),
    (430.0, 545.0, 34.0),
  ]) {
    pond.leaves.add(Leaf(Spot(x, y), radius, pond));
  }

  void add() {
    final coat = coats[pond.fish.length % coats.length];
    final a = pond.fish.length * 2.4; // spread around the middle
    final at = middle + polar(a, between(110, 210));
    pond.fish.add(Fish(pond, coat, at, between(0.75, 1.1)));
  }

  for (var i = 0; i < 5; i++) {
    add();
  }

  // pixi.js calls these with its own events; `global` is in pond units.
  Leaf? held;
  Spot grip = middle, lastCrumb = middle;
  var pouring = false;
  Spot spot(FederatedPointerEvent event) =>
      Spot(event.global.x.toDouble(), event.global.y.toDouble());

  void onDown(FederatedPointerEvent event) {
    final at = pond.pointer = spot(event);
    for (final leaf in pond.leaves) {
      if (leaf.at.distanceTo(at) > leaf.radius) continue;
      held = leaf;
      final arm = at - leaf.at;
      grip = polar(angleOf(arm) - leaf.angle, arm.magnitude);
      return;
    }
    pouring = true;
    lastCrumb = at;
    pond.tap(at);
  }

  void onMove(FederatedPointerEvent event) {
    final at = pond.pointer = spot(event);
    if (!pouring || lastCrumb.distanceTo(at) < 42) return;
    lastCrumb = at;
    pond.feed(at, 1);
  }

  void onUp(FederatedPointerEvent event) {
    held = null;
    pouring = false;
    if (event.pointerType != 'mouse') pond.pointer = null;
  }

  app.stage
    ..eventMode = 'static'
    ..hitArea = (app.screen as IHitArea)
    ..on('pointerdown'.toJS, onDown.toJS)
    ..on('globalpointermove'.toJS, onMove.toJS)
    ..on('pointerup'.toJS, onUp.toJS)
    ..on('pointerupoutside'.toJS, onUp.toJS)
    ..on('pointerleave'.toJS, ((JSAny _) => pond.pointer = null).toJS);

  void onClick(String selector, void Function() action) =>
      find(selector)
          .addEventListener('click', ((web.Event _) => action()).toJS);
  onClick('#feed', () => pond.feed(middle, 6));
  onClick('#clap', () {
    pond.splash(middle, 400);
  });
  onClick('#more', () {
    if (pond.fish.length < 9) add();
    (find('#more') as web.HTMLButtonElement).disabled = pond.fish.length > 8;
  });

  void tick(Ticker ticker) {
    final dt = min(ticker.deltaMS / 1000, 0.04);
    final hand = pond.pointer;
    if (hand != null) held?.pull(grip, hand, dt);
    pond.tick(dt);
  }

  app.ticker.add(tick.toJS);

  // Nothing runs while the pond is scrolled out of sight: neither the pond's
  // ticker nor the one pixi.js keeps for its own events.
  void onSight(JSArray<web.IntersectionObserverEntry> entries, JSAny _) {
    final seen = entries.toDart.last.isIntersecting;
    for (final ticker in [app.ticker, Ticker.system]) {
      seen ? ticker.start() : ticker.stop();
    }
  }

  web.IntersectionObserver(onSight.toJS).observe(board);
}
