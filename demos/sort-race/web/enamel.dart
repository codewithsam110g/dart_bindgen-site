// What makes the bars enamel: the paints, a dark side and a shine, and the click
// they give.
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_chart_js/types.dart' hide Point;
import 'package:web/web.dart' as web;

import 'sorting.dart' show bars;

// The colour follows the height, along one ramp of enamel paints.
const ramp = [
  (0x24, 0x2c, 0x78),
  (0x1c, 0x86, 0xc0),
  (0x1f, 0xa3, 0x73),
  (0xf5, 0xbb, 0x20),
  (0xe0, 0x3f, 0x2c),
];

String paint(double height) {
  final at = (height / bars).clamp(0, 0.999) * (ramp.length - 1);
  final (a, b) = (ramp[at.floor()], ramp[at.floor() + 1]);
  int mix(int from, int to) => (from + (to - from) * (at % 1)).round();
  return 'rgb(${mix(a.$1, b.$1)}, ${mix(a.$2, b.$2)}, ${mix(a.$3, b.$3)})';
}

// The bars as chart.js drew them. The bindings type them as the common base
// class of everything a chart draws, so this names what a bar has.
extension type Bar._(JSObject _) implements JSObject {
  external double get x;
  external double get y;
  external double get width;
  external double get base;
}

// chart.js calls these two before and after it draws the bars.
void drawSides(Chart chart, JSAny _, JSAny _) => eachBar(
  chart,
  '#1c2350',
  (bar, w) => (bar.x - w / 2 + w / 3, bar.y + w / 3, w, bar.base - bar.y),
);
void drawShine(Chart chart, JSAny _, JSAny _) => eachBar(
  chart,
  '#ffffff88',
  (bar, w) => (bar.x - w / 2 + 1.5, bar.y + 2, 1.5, bar.base - bar.y - 5),
);

void eachBar(
  Chart chart,
  String colour,
  (double, double, double, double) Function(Bar bar, double width) shape,
) {
  chart.ctx.fillStyle = colour.toJS;
  final drawn = chart.getDatasetMeta(0) as ChartMetaCommon;
  for (final element in drawn.data.toDart) {
    final bar = element as Bar;
    final (x, y, w, h) = shape(bar, bar.width);
    if (h > 0) chart.ctx.fillRect(x, y, w, h);
  }
}

// Soft clicks, higher for a taller bar. Off until they are asked for.
class Clicks {
  web.AudioContext? audio;

  void play(double height) {
    final audio = this.audio;
    if (audio == null) return;
    final now = audio.currentTime;
    final gain = audio.createGain();
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    final tone = audio.createOscillator()
      ..type = 'triangle'
      ..frequency.value = 180 * pow(2, height / bars * 3);
    tone.connect(gain);
    gain.connect(audio.destination);
    tone
      ..start(now)
      ..stop(now + 0.06);
  }
}
