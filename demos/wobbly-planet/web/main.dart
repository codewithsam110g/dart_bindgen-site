// Wobbly planet: a small world made of jelly. three.js is a JavaScript
// library. Its Dart bindings were generated from its TypeScript declarations;
// this file is ordinary Dart.
import 'dart:js_interop';
import 'dart:math';
import 'dart:typed_data';

import 'package:bindgen_types_three/index.dart';
import 'package:web/web.dart' as web;

web.Element find(String selector) => web.document.querySelector(selector)!;

void setText(String selector, Object value) =>
    find(selector).textContent = '$value';

int slider(String selector) =>
    int.parse((find(selector) as web.HTMLInputElement).value);

// The page's CSS holds the colours.
Color colour(String name) {
  final style = web.window.getComputedStyle(find('#stage'));
  return Color(style.getPropertyValue('--$name').trim().toJS);
}

// Hills and seas are a few waves added up over the sphere. New phases make a
// new planet.
class Terrain {
  Terrain(Random random)
    : waves = [
        for (final (size, pitch) in [(0.5, 1.7), (0.35, 3.1), (0.2, 6.3)])
          for (var i = 0; i < 3; i++)
            (
              size,
              pitch * (0.8 + random.nextDouble() * 0.4),
              i,
              random.nextDouble() * 2 * pi,
            ),
      ];

  final List<(double, double, int, double)> waves;

  double heightAt(double x, double y, double z) {
    var h = -0.12;
    for (final (size, pitch, axis, phase) in waves) {
      final (a, b) = [(x, y), (y, z), (z, x)][axis];
      h += size * sin(a * pitch + phase) * cos(b * pitch - phase);
    }
    return h;
  }

  String groundAt(double h, double y) => switch (h) {
    _ when y.abs() > 0.9 => 'snow',
    < -0.25 => 'deep',
    < 0 => 'sea',
    < 0.07 => 'sand',
    < 0.42 => 'land',
    < 0.7 => 'hill',
    _ => 'snow',
  };
}

// A ring that runs around the planet from where it was poked.
class Ripple {
  Ripple(this.from);
  final Vector3 from;
  double age = 0;
}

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
  final calm = web.window
      .matchMedia('(prefers-reduced-motion: reduce)')
      .matches;
  final random = Random();

  final scene = Scene();
  final camera = PerspectiveCamera(40, 1, 0.1, 20);
  camera.position.z = 4.5;
  // Lights, meshes and the scene are all Object3Ds, so one add takes them all.
  scene
    ..add(HemisphereLight('#cfe4ff'.toJS, '#1c2a4a'.toJS, 1.5))
    ..add(DirectionalLight('#fff1d6'.toJS, 3.2)..position.set(-3, 2.4, 3.4));

  // Most of three.js's parameter types have no typed factory in the bindings,
  // so the options are a map turned into a JavaScript object.
  final clay = MeshStandardMaterial(
    {'flatShading': true, 'vertexColors': true, 'roughness': 0.8}.jsify()
        as MeshStandardMaterialParameters,
  );
  final moonDust = MeshStandardMaterial(
    {'flatShading': true, 'color': '#d9d2c5', 'roughness': 1}.jsify()
        as MeshStandardMaterialParameters,
  );

  var terrain = Terrain(random);
  var geometry = IcosahedronGeometry(1, slider('#detail'));
  final planet = Mesh(geometry, clay)..rotation.z = 0.35;
  final moon = Mesh(IcosahedronGeometry(0.13, 2), moonDust);
  scene
    ..add(planet)
    ..add(moon);

  // Every corner of every triangle: the direction it lies in, how far out it
  // rests, and where it is now.
  var corners = Float32List(0), rest = Float32List(0), now = Float32List(0);

  void build() {
    final old = planet.geometry as BufferGeometry;
    geometry = IcosahedronGeometry(1, slider('#detail'));
    final position = geometry.getAttribute('position'.toJS) as BufferAttribute;
    corners = Float32List.fromList((position.array as JSFloat32Array).toDart);
    now = Float32List.fromList(corners);
    rest = Float32List(corners.length ~/ 3);
    final colours = Float32List(corners.length);
    final palette = {
      for (final name in ['deep', 'sea', 'sand', 'land', 'hill', 'snow'])
        name: colour(name),
    };
    for (var i = 0; i < corners.length; i += 9) {
      var h = 0.0, y = 0.0;
      for (var c = i; c < i + 9; c += 3) {
        final up = terrain.heightAt(corners[c], corners[c + 1], corners[c + 2]);
        rest[c ~/ 3] = 1 + max(0, up) * 0.17; // the sea is flat
        h += up / 3;
        y += corners[c + 1] / 3;
      }
      // One colour for the three corners of a triangle keeps its edges crisp.
      final paint = palette[terrain.groundAt(h, y)]!;
      for (var c = i; c < i + 9; c += 3) {
        colours[c] = paint.r.toDouble();
        colours[c + 1] = paint.g.toDouble();
        colours[c + 2] = paint.b.toDouble();
      }
    }
    geometry.setAttribute(
      'color'.toJS,
      Float32BufferAttribute(colours.toJS, 3),
    );
    planet.geometry = geometry;
    old.dispose();
    final triangles = corners.length ~/ 9;
    setText('#note', '$triangles triangles, moved by Dart on every frame.');
  }

  build();

  void resize(web.Event _) {
    final size = stage.clientWidth;
    renderer.setPixelRatio(min(web.window.devicePixelRatio, 2));
    renderer.setSize(size, size, false);
  }

  resize(web.Event('resize'));
  web.window.addEventListener('resize', resize.toJS);

  // Where the pointer touches the planet, in the planet's own coordinates.
  // They are worked out again on every frame, so the dent stays under the
  // pointer while the planet turns.
  final reach = Mesh(SphereGeometry(1.06, 24, 16), clay);
  final raycaster = Raycaster();
  Vector2? pointer;

  Vector3? touched(Vector2 at) {
    reach.updateMatrixWorld();
    raycaster.setFromCamera(at, camera);
    final hits = raycaster.intersectObject(reach).toDart;
    if (hits.isEmpty) return null;
    return planet.worldToLocal(hits.first.point).normalize();
  }

  // From the corner of the board to three.js's -1 to 1. offsetX is a double in
  // package:web; clientX is an int there, although browsers send fractions.
  Vector2 place(web.PointerEvent event) => Vector2(
    event.offsetX / stage.clientWidth * 2 - 1,
    1 - event.offsetY / stage.clientHeight * 2,
  );

  final ripples = <Ripple>[];
  void poke(Vector2 at) {
    final from = touched(at);
    if (from != null) ripples.add(Ripple(from));
  }

  // Drag to spin the planet; a press that does not move is a poke.
  final up = Vector3(0, 1, 0), side = Vector3(1, 0, 0);
  final idle = calm ? 0.0 : 0.16;
  var spin = idle, tip = 0.0;
  var dragging = false, moved = 0.0;

  void onDown(web.PointerEvent event) {
    dragging = true;
    moved = 0;
    stage.setPointerCapture(event.pointerId);
  }

  void onMove(web.PointerEvent event) {
    pointer = place(event);
    if (!dragging) return;
    moved += event.movementX.abs() + event.movementY.abs();
    if (moved < 6) return;
    spin = event.movementX * 0.4;
    tip = event.movementY * 0.4;
  }

  void onUp(web.PointerEvent event) {
    if (dragging && moved < 6) poke(place(event));
    dragging = false;
    if (event.pointerType != 'mouse') pointer = null;
  }

  stage
    ..addEventListener('pointerdown', onDown.toJS)
    ..addEventListener('pointermove', onMove.toJS)
    ..addEventListener('pointerup', onUp.toJS)
    ..addEventListener(
      'pointercancel',
      ((web.Event _) => dragging = false).toJS,
    )
    ..addEventListener('pointerleave', ((web.Event _) => pointer = null).toJS);

  find('#poke').addEventListener(
    'click',
    ((web.Event _) => poke(Vector2(-0.12, 0.1))).toJS,
  );
  find('#new').addEventListener(
    'click',
    ((web.Event _) {
      terrain = Terrain(random);
      build();
    }).toJS,
  );
  find('#detail').addEventListener(
    'input',
    ((web.Event _) {
      setText('#detail-out', slider('#detail'));
      build();
    }).toJS,
  );
  find('#wobble').addEventListener(
    'input',
    ((web.Event _) => setText('#wobble-out', slider('#wobble'))).toJS,
  );

  var dent = 0.0, speed = 0.0; // a spring: it overshoots, so the jelly wobbles
  var spot = Vector3(0, 0, 1);
  double? last;

  void frame(double ms) {
    final dt = min((ms - (last ?? ms)) / 1000, 0.05);
    last = ms;
    final t = ms / 1000;
    final softness = slider('#wobble') / 100;

    planet
      ..rotateOnWorldAxis(up, spin * dt)
      ..rotateOnWorldAxis(side, tip * dt)
      ..updateMatrixWorld();
    final slow = exp(-dt * 2.2);
    spin = idle + (spin - idle) * slow;
    tip *= slow;

    final at = pointer;
    final under = at == null || (dragging && moved >= 6) ? null : touched(at);
    if (under != null) spot = under;
    speed += ((under == null ? 0 : 1) - dent) * 160 * dt;
    speed *= exp(-dt * (13 - softness * 9));
    dent += speed * dt;

    final sx = spot.x.toDouble(), sy = spot.y.toDouble();
    final sz = spot.z.toDouble();
    final rings = [
      for (final r in ripples)
        (
          r.from.x.toDouble(),
          r.from.y.toDouble(),
          r.from.z.toDouble(),
          (r.age += dt) * 1.9,
          0.24 * exp(-r.age * 1.1) * (0.4 + softness),
        ),
    ];
    ripples.removeWhere((r) => r.age > 3);
    final breath = calm ? 0.0 : 0.035 * softness;

    for (var i = 0; i < corners.length; i += 3) {
      final x = corners[i], y = corners[i + 1], z = corners[i + 2];
      final near = 1 - (x * sx + y * sy + z * sz); // 0 under the pointer
      var r = rest[i ~/ 3];
      r += breath * sin(x * 2 + t * 1.6) * sin(y * 2.4 + t * 1.2);
      r -= dent * (0.46 * exp(-near * 20) - 0.15 * exp(-near * 6));
      for (final (rx, ry, rz, front, size) in rings) {
        final away = acos((x * rx + y * ry + z * rz).clamp(-1, 1)) - front;
        r += size * exp(-away * away * 34) * cos(away * 13);
      }
      now[i] = x * r;
      now[i + 1] = y * r;
      now[i + 2] = z * r;
    }
    final position = geometry.getAttribute('position'.toJS) as BufferAttribute;
    position.copyArray(now.toJS);
    position.needsUpdate = true;

    final orbit = calm ? 0.9 : t * 0.35;
    moon.position.set(cos(orbit) * 1.38, sin(orbit) * 0.5, sin(orbit) * 1.6);
    moon.rotation.y = orbit * 2;
    renderer.render(scene, camera);
    web.window.requestAnimationFrame(frame.toJS);
  }

  web.window.requestAnimationFrame(frame.toJS);
}
