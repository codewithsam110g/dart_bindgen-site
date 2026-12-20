// Wobbly planet: a sphere whose surface moves under your pointer. three.js is a
// JavaScript library. Its Dart bindings were generated from its TypeScript
// declarations; this file is ordinary Dart.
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

String token(String name) =>
    web.window.getComputedStyle(find('#stage')).getPropertyValue(name).trim();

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
  find('#stage').append(renderer.domElement);

  final scene = Scene();
  final camera = PerspectiveCamera(40, 1, 0.1, 20);
  camera.position.z = 4.2;
  // Lights, the mesh and the scene are all Object3Ds, so one add takes them
  // all.
  scene
    ..add(AmbientLight('#ffffff'.toJS, 1.2))
    ..add(DirectionalLight('#ffffff'.toJS, 2.6)..position.set(2, 3, 4));

  final sea = Color(token('--sea').toJS);
  final land = Color(token('--land').toJS);
  final peak = Color(token('--peak').toJS);
  // Most of three.js's parameter types have no typed factory in the bindings,
  // so the options are a map turned into a JavaScript object.
  final material = MeshStandardMaterial(
    {'flatShading': true, 'vertexColors': true, 'roughness': 0.75}.jsify()
        as MeshStandardMaterialParameters,
  );

  // Each vertex is moved from where it started, so the starting positions are
  // kept.
  late BufferGeometry geometry;
  late Mesh planet;
  var base = Float32List(0);
  var positions = Float32List(0);
  var colors = Float32List(0);

  void build() {
    final detail = slider('#detail');
    geometry = IcosahedronGeometry(1, detail);
    final position = geometry.getAttribute('position'.toJS) as BufferAttribute;
    base = Float32List.fromList((position.array as JSFloat32Array).toDart);
    positions = Float32List(base.length);
    colors = Float32List(base.length);
    geometry.setAttribute('color'.toJS, Float32BufferAttribute(colors.toJS, 3));
    // A number read from JavaScript is a double under dart2wasm, so make it an
    // int.
    final count = position.count.toInt();
    setText('#note', '$count vertices in ${count ~/ 3} triangles.');
  }

  build();
  planet = Mesh(geometry, material);
  scene.add(planet);

  void resize(web.Event _) {
    final size = find('#stage').clientWidth;
    renderer.setPixelRatio(min(web.window.devicePixelRatio, 2));
    renderer.setSize(size, size, false);
  }

  resize(web.Event('resize'));
  web.window.addEventListener('resize', resize.toJS);

  // Where the pointer is on the near side of the sphere, or nowhere.
  double px = 0, py = 0, pz = 0, push = 0;
  void onMove(web.PointerEvent event) {
    final box = find('#stage').getBoundingClientRect();
    final u = (event.clientX - box.left) / box.width * 2 - 1;
    final v = 1 - (event.clientY - box.top) / box.height * 2;
    final flat = 1 - (u * u + v * v) * 0.45;
    px = u * 0.85;
    py = v * 0.85;
    pz = sqrt(max(flat, 0));
    push = 1;
  }

  find('#stage').addEventListener('pointermove', onMove.toJS);
  find('#stage')
      .addEventListener('pointerleave', ((web.Event _) => push = 0).toJS);

  for (final id in ['detail', 'waves']) {
    find('#$id').addEventListener(
      'input',
      ((web.Event _) {
        setText('#$id-out', slider('#$id'));
        if (id == 'detail') {
          final old = geometry;
          build();
          planet.geometry = geometry;
          old.dispose();
        }
      }).toJS,
    );
  }

  void frame(double ms) {
    final t = ms / 1000;
    final waves = slider('#waves') / 100 * 0.3;
    for (var i = 0; i < base.length; i += 3) {
      final x = base[i], y = base[i + 1], z = base[i + 2];
      final dx = x - px, dy = y - py, dz = z - pz;
      var h = sin(x * 3 + t) * sin(y * 3 + t * 1.3) * sin(z * 3 + t * 0.7);
      h = h * waves + push * 0.22 * exp(-(dx * dx + dy * dy + dz * dz) * 6);
      final r = 1 + h;
      positions[i] = x * r;
      positions[i + 1] = y * r;
      positions[i + 2] = z * r;
      final colour = r > 1.12 ? peak : (r > 1.0 ? land : sea);
      colors[i] = colour.r.toDouble();
      colors[i + 1] = colour.g.toDouble();
      colors[i + 2] = colour.b.toDouble();
    }
    for (final (name, data) in [('position', positions), ('color', colors)]) {
      final attribute = geometry.getAttribute(name.toJS) as BufferAttribute;
      attribute.copyArray(data.toJS);
      attribute.needsUpdate = true;
    }
    planet.rotation.y = t * 0.12;
    renderer.render(scene, camera);
    web.window.requestAnimationFrame(frame.toJS);
  }

  web.window.requestAnimationFrame(frame.toJS);
}
