// Wobbly planet: a small world made of soft clay, and a moon to throw at it.
// three.js is a JavaScript library. Its Dart bindings were generated from its
// TypeScript declarations; this file is ordinary Dart.
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_types_three/index.dart';
import 'package:web/web.dart' as web;

import 'clay.dart';
import 'moon.dart';

web.Element find(String selector) => web.document.querySelector(selector)!;

void setText(String selector, Object value) =>
    find(selector).textContent = '$value';

int slider(String selector) =>
    int.parse((find(selector) as web.HTMLInputElement).value);

void main() {
  final WebGLRenderer renderer;
  try {
    renderer = WebGLRenderer(
      WebGLRendererParameters(antialias: true, alpha: true),
    );
  } catch (_) {
    setText(
      '#note',
      'This browser could not start WebGL, which three.js needs.',
    );
    return;
  }
  final stage = find('#stage') as web.HTMLElement;
  stage.append(renderer.domElement);
  // BasicShadowMap draws shadows with a hard edge.
  renderer.shadowMap
    ..enabled = true
    ..type = BasicShadowMap;
  final calm = web.window
      .matchMedia('(prefers-reduced-motion: reduce)')
      .matches;
  final random = Random();

  final scene = Scene();
  final camera = PerspectiveCamera(40, 1, 0.1, 20)..position.z = 5.1;
  final sun = DirectionalLight('#fff1d6'.toJS, 3.2)
    ..position.set(-3, 3, 3.4)
    ..castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0003;
  sun.shadow.camera
    ..left = -2.2
    ..right = 2.2
    ..top = 2.2
    ..bottom = -2.2;
  // Lights, meshes and the scene are all Object3Ds, so one add takes them all.
  scene
    ..add(HemisphereLight('#cfe4ff'.toJS, '#1c2a4a'.toJS, 1.5))
    ..add(sun);

  final planet = ClayPlanet(Terrain(random), slider('#detail'));
  final moon = Moon(planet, calm: calm, say: (text) => setText('#note', text));
  scene
    ..add(planet.mesh)
    ..add(moon.mesh);

  void resize(web.Event _) {
    final size = stage.clientWidth;
    renderer.setPixelRatio(min(web.window.devicePixelRatio, 2));
    renderer.setSize(size, size, false);
  }

  resize(web.Event('resize'));
  web.window.addEventListener('resize', resize.toJS);

  // From the corner of the board to three.js's -1 to 1. offsetX is a double in
  // package:web; clientX is an int there, although browsers send fractions.
  Vector2 place(web.PointerEvent event) => Vector2(
    event.offsetX / stage.clientWidth * 2 - 1,
    1 - event.offsetY / stage.clientHeight * 2,
  );

  // The line of sight through the pointer, and where it meets a ball around the
  // planet's middle. Past the edge of the ball it gives the nearest point.
  final raycaster = Raycaster();
  final middle = Vector3(0, 0, 0);
  (Vector3, bool) aim(Vector2 at, double radius) {
    raycaster.setFromCamera(at, camera);
    final hit = raycaster.ray.intersectSphere(
      Sphere(middle, radius),
      Vector3(),
    );
    if (hit != null) return (hit, true);
    return (raycaster.ray.closestPointToPoint(middle, Vector3()), false);
  }

  // Where the pointer touches the planet, in the planet's own coordinates. It
  // is worked out on every frame, so the dent stays under the pointer while the
  // planet turns.
  Vector3? touched(Vector2 at) {
    final (point, onPlanet) = aim(at, 1.06);
    return onPlanet ? planet.under(point) : null;
  }

  // Drag the planet to spin it, press it to push it in, or pick up the moon.
  final up = Vector3(0, 1, 0), side = Vector3(1, 0, 0);
  final idle = calm ? 0.0 : 0.16;
  var spin = idle, tip = 0.0;
  Vector2? pointer;
  var pressed = false, moved = 0.0;

  bool overMoon(Vector2 at) {
    final gap = moon.mesh.position.clone().project(camera);
    final away = Point(gap.x - at.x, gap.y - at.y).magnitude;
    final hidden =
        moon.mesh.position.z < 0 && Point(gap.x, gap.y).magnitude < 0.55;
    return !hidden && away < max(0.13, 44 / stage.clientWidth);
  }

  void onDown(web.PointerEvent event) {
    pointer = place(event);
    moon.held = overMoon(pointer!);
    pressed = !moon.held;
    moved = 0;
    if (moon.held) moon.say('Now throw it.');
    stage.setPointerCapture(event.pointerId);
  }

  void onMove(web.PointerEvent event) {
    pointer = place(event);
    stage.classList.toggle('over-moon', moon.held || overMoon(pointer!));
    if (!pressed) return;
    moved += event.movementX.abs() + event.movementY.abs();
    if (moved < 6) return;
    spin = event.movementX * 0.4;
    tip = event.movementY * 0.4;
  }

  void onUp(web.PointerEvent event) {
    if (moon.held) moon.letGo(moon.speed.clone());
    if (pressed && moved < 6) {
      final at = touched(place(event));
      if (at != null) planet.hit(Hit(at, 0.24));
    }
    pressed = false;
    if (event.pointerType != 'mouse') pointer = null;
  }

  stage
    ..addEventListener('pointerdown', onDown.toJS)
    ..addEventListener('pointermove', onMove.toJS)
    ..addEventListener('pointerup', onUp.toJS)
    ..addEventListener('pointercancel', onUp.toJS)
    ..addEventListener('pointerleave', ((web.Event _) => pointer = null).toJS);

  void onClick(String selector, void Function() action) =>
      find(selector)
          .addEventListener('click', ((web.Event _) => action()).toJS);

  onClick('#throw', () {
    final along = Vector3()
        .crossVectors(moon.mesh.position, moon.axis)
        .normalize();
    moon.letGo(along.multiplyScalar(0.9 + random.nextDouble()));
  });
  onClick('#new', () {
    planet
      ..terrain = Terrain(random)
      ..hits.clear()
      ..build(slider('#detail'));
  });
  find('#detail').addEventListener(
    'input',
    ((web.Event _) => planet.build(slider('#detail'))).toJS,
  );

  double? last;
  var visible = true;

  void frame(double ms) {
    if (!visible) return;
    final dt = min((ms - (last ?? ms)) / 1000, 0.04);
    last = ms;
    final softness = slider('#wobble') / 100;

    planet.mesh
      ..rotateOnWorldAxis(up, spin * dt)
      ..rotateOnWorldAxis(side, tip * dt)
      ..updateMatrixWorld();
    final slow = exp(-dt * 2.2);
    spin = idle + (spin - idle) * slow;
    tip *= slow;

    final at = pointer;
    final spinning = pressed && moved >= 6;
    final under = at == null || moon.held || spinning ? null : touched(at);
    if (under != null) planet.spot = under;
    planet.push(under == null ? 0 : (pressed ? 1 : 0.3), softness, dt);

    if (moon.held && at != null) {
      // In the hand the moon slides over a ball around the planet. How fast it
      // moves there is how fast it leaves the hand.
      final before = moon.mesh.position.clone();
      moon.mesh.position.lerp(aim(at, 1.5).$1, 1 - exp(-dt * 26));
      final now = moon.mesh.position.clone().sub(before).multiplyScalar(1 / dt);
      if (dt > 0) moon.speed.lerp(now, 1 - exp(-dt * 22));
    } else {
      moon.move(dt / 2);
      moon.move(dt / 2);
    }
    moon.squash *= exp(-dt * 7);
    final wide =
        1 + moon.squash * cos(moon.free * 26) * 0.5 + (moon.held ? 0.12 : 0);
    moon.mesh.scale.set(wide, wide, 2 - wide + (moon.held ? 0.24 : 0));

    planet.shape(ms / 1000, softness, calm: calm);
    renderer.render(scene, camera);
    web.window.requestAnimationFrame(frame.toJS);
  }

  // Nothing runs while the planet is scrolled out of sight.
  void onSight(JSArray<web.IntersectionObserverEntry> entries, JSAny _) {
    final seen = entries.toDart.last.isIntersecting;
    if (seen && !visible) web.window.requestAnimationFrame(frame.toJS);
    visible = seen;
  }

  web.IntersectionObserver(onSight.toJS).observe(stage);
  web.window.requestAnimationFrame(frame.toJS);
}
