// The planet as clay: its seas and hills, and the surface that dents, ripples
// and keeps craters for a while.
import 'dart:js_interop';
import 'dart:math';
import 'dart:typed_data';

import 'package:bindgen_types_three/index.dart';
import 'package:web/web.dart' as web;

// The page's CSS holds the colours.
Color colour(String name) {
  final style = web.window.getComputedStyle(
    web.document.querySelector('#stage')!,
  );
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

  // How high the ground rises; the sea is flat.
  double groundUp(num x, num y, num z) =>
      max(0, heightAt(x * 1.0, y * 1.0, z * 1.0)) * 0.17;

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

// A place on the planet that was hit: a ring runs around the planet from it,
// and a crater stays for a while.
class Hit {
  Hit(Vector3 at, this.size, {this.depth = 0})
    : x = at.x.toDouble(),
      y = at.y.toDouble(),
      z = at.z.toDouble();

  final double x, y, z, size, depth;
  double age = 0;

  // The crater opens at once and fills up again in about twelve seconds.
  double get hole => depth * min(1, age * 12) * (1 - age / 12).clamp(0, 1);
}

// Most of three.js's parameter types have no typed factory in the bindings, so
// the options are a map turned into a JavaScript object.
MeshStandardMaterial clay(Map<String, Object> look) => MeshStandardMaterial(
  {'flatShading': true, 'roughness': 0.85, ...look}.jsify()
      as MeshStandardMaterialParameters,
);

class ClayPlanet {
  ClayPlanet(this.terrain, int detail) {
    build(detail);
  }

  Terrain terrain;
  var geometry = IcosahedronGeometry(1, 1);
  late final mesh = Mesh(geometry, clay({'vertexColors': true}))
    ..rotation.z = 0.35
    ..receiveShadow = true;

  // Every corner of every triangle: the direction it lies in, how far out it
  // rests, and where it is now.
  var corners = Float32List(0), rest = Float32List(0), now = Float32List(0);
  final hits = <Hit>[];

  // How far the surface is pushed in under the pointer: a spring, so it
  // overshoots and the clay wobbles.
  var dent = 0.0, dentSpeed = 0.0;
  var spot = Vector3(0, 0, 1);

  // Another place on the globe, in the planet's own coordinates.
  Vector3 under(Vector3 place) => mesh.worldToLocal(place).normalize();

  void hit(Hit hit) {
    hits.add(hit);
    if (hits.length > 7) hits.removeAt(0);
  }

  void build(int detail) {
    final old = mesh.geometry as BufferGeometry;
    geometry = IcosahedronGeometry(1, detail);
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
        final (cx, cy, cz) = (corners[c], corners[c + 1], corners[c + 2]);
        rest[c ~/ 3] = 1 + terrain.groundUp(cx, cy, cz);
        h += terrain.heightAt(cx, cy, cz) / 3;
        y += cy / 3;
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
    mesh.geometry = geometry;
    old.dispose();
  }

  void push(double depth, double softness, double dt) {
    dentSpeed += (depth - dent) * 160 * dt;
    dentSpeed *= exp(-dt * (13 - softness * 9));
    dent += dentSpeed * dt;
    for (final hit in hits) {
      hit.age += dt;
    }
    hits.removeWhere((hit) => hit.age > (hit.depth > 0 ? 12 : 3));
  }

  void shape(double t, double softness, {required bool calm}) {
    final sx = spot.x.toDouble(), sy = spot.y.toDouble();
    final sz = spot.z.toDouble();
    final breath = calm ? 0.0 : 0.035 * softness;
    for (var i = 0; i < corners.length; i += 3) {
      final x = corners[i], y = corners[i + 1], z = corners[i + 2];
      final near = 1 - (x * sx + y * sy + z * sz); // 0 under the pointer
      var r = rest[i ~/ 3];
      r += breath * sin(x * 2 + t * 1.6) * sin(y * 2.4 + t * 1.2);
      r -= dent * (0.46 * exp(-near * 20) - 0.15 * exp(-near * 6));
      for (final hit in hits) {
        final cosine = x * hit.x + y * hit.y + z * hit.z;
        // The crater, with a rim around it.
        final hole = hit.hole;
        if (hole > 0 && cosine > 0.8) {
          final d = (1 - cosine) * 34;
          r -= hole * (1.25 - d * 0.8) * exp(-d * 0.8);
        }
        if (hit.age > 3) continue;
        final away = acos(cosine.clamp(-1, 1)) - hit.age * 1.9;
        r +=
            hit.size *
            exp(-hit.age * 1.1 - away * away * 34) *
            cos(away * 13) *
            (0.4 + softness);
      }
      now[i] = x * r;
      now[i + 1] = y * r;
      now[i + 2] = z * r;
    }
    final position = geometry.getAttribute('position'.toJS) as BufferAttribute;
    position.copyArray(now.toJS);
    position.needsUpdate = true;
  }
}
