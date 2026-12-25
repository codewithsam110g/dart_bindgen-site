// The moon as it flies. In calm orbit it is led around a ring; once it is thrown
// only gravity moves it, with a little help.
import 'dart:math';

import 'package:bindgen_types_three/index.dart';

import 'clay.dart';

const moonSize = 0.16;
const pull = 5.4; // gravity: a moon at 1.5 goes round in five seconds

class Moon {
  Moon(this.planet, {required this.calm, required this.say}) {
    mesh.position.set(1.5, 0.5, 0.2);
  }

  final ClayPlanet planet;
  final bool calm;
  final void Function(String text) say;
  final mesh = Mesh(
    IcosahedronGeometry(moonSize, 2),
    clay({'color': colour('moon').getHex()}),
  )..castShadow = true;

  final axis = Vector3(-0.25, 0.9, 0.36).normalize(); // of the calm ring
  final speed = Vector3();
  var held = false;
  var led = 1.0; // 1 is led around the ring, 0 is free
  var free = 0.0, turned = 0.0, squash = 0.0;
  var bounces = 0, rounds = 0;

  void letGo(Vector3 velocity) {
    held = false;
    led = free = turned = 0;
    bounces = rounds = 0;
    speed.copy(velocity);
    speed.z *= 0.3; // mostly across the picture, where it can be followed
    speed.clampLength(0, 2.2);
    say('The moon is falling.');
  }

  void land(Vector3 out, double force) {
    final at = planet.under(mesh.position.clone());
    planet.hit(
      Hit(at, min(0.3, force * 0.12), depth: (force * 0.13).clamp(0.05, 0.3)),
    );
    squash = min(0.45, force * 0.22);
    mesh.quaternion.setFromUnitVectors(Vector3(0, 0, 1), out);
    if (bounces++ == 0) {
      say(switch (rounds) {
        0 => 'Straight down. Throw it sideways and it goes round.',
        1 => 'Once round the planet, then down.',
        _ => '$rounds times round the planet, then down.',
      });
    }
  }

  void move(double dt) {
    final before = mesh.position.clone();
    final out = before.clone().normalize();
    final far = before.length().toDouble();
    free += dt;
    // A moon that has come down is fetched after two seconds, one that is still
    // flying after half a minute.
    if (led < 1 && free > (bounces > 0 ? 2 : 30)) {
      led = min(1, led + dt * 0.5);
      if (led == 1) say('Pick up the moon and throw it.');
    }

    speed.addScaledVector(out, -pull / (far * far) * (1 - led) * dt);
    // Helping hands: a moon that goes round fast enough is eased onto a round
    // orbit, and one that goes far is kept inside the picture and in front.
    final rise = speed.dot(out).toDouble();
    final along = speed.clone().addScaledVector(out, -rise);
    final around = along.length().toDouble();
    if (around > 1.2 && bounces == 0) {
      along
        ..setLength(sqrt(pull / far))
        ..addScaledVector(out, (1.5 - far) * 1.5);
      speed.lerp(along, (1 - exp(-dt * 2.5)) * (1 - led));
    }
    if (far > 1.7) speed.addScaledVector(out, -(far - 1.7) * 5 * dt);
    speed.z += (0.2 - before.z) * 2.5 * (1 - led) * dt;
    if (led > 0) {
      final ring = Vector3().crossVectors(axis, out).normalize();
      ring
        ..multiplyScalar(calm ? 0.0 : 0.62)
        ..addScaledVector(out, (1.52 - far) * 1.6)
        ..addScaledVector(axis, -before.dot(axis) * 1.6);
      speed.lerp(ring, 1 - exp(-dt * 3 * led));
    }
    mesh.position.addScaledVector(speed, dt);

    // The ground under it: bounce, but give most of the push to the planet.
    final p = planet.under(mesh.position.clone());
    final ground = 1 + planet.terrain.groundUp(p.x, p.y, p.z) + moonSize * 0.8;
    if (mesh.position.length() < ground) {
      mesh.position.setLength(ground);
      final down = -speed.dot(out).toDouble();
      if (down > 0) speed.addScaledVector(out, down * 1.62);
      speed.multiplyScalar(0.86);
      if (led < 0.5 && (down > 0.35 || bounces == 0)) land(out, down);
    }
    if (led == 0 && bounces == 0) {
      turned += mesh.position.angleTo(before);
      if (turned ~/ (2 * pi) > rounds) {
        rounds++;
        say(rounds == 1 ? 'Once round.' : '$rounds times round.');
      }
    }
  }
}
