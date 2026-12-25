// Sort race: draw an order across the bars, and four sorting algorithms
// written in Dart put it right, side by side. chart.js, a JavaScript library,
// draws the bars through generated bindings.
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_chart_js/types.dart' hide Point;
import 'package:web/web.dart' as web;

import 'enamel.dart';
import 'sorting.dart';

const comparisonsPerFrame = 3; // the same for every row

// The bindings give chart.js's dataset options a placeholder, because its
// declarations build them with conditional types. These are the two properties
// the program uses, in a type of our own.
extension type Dataset._(JSObject _) implements JSObject {
  external set data(JSArray<JSArray<JSNumber>> value);
  external set backgroundColor(JSArray<JSString> value);
}

web.Element find(String selector) => web.document.querySelector(selector)!;
void say(String text) => find('#note').textContent = text;

class Row {
  Row(this.name, this.sort, this.element) {
    final canvas = element.querySelector('canvas') as web.HTMLCanvasElement;
    chart = Chart<JSAny?, JSAny?, JSAny?>(
      canvas,
      {
        'type': 'bar',
        'data': {
          'labels': [for (var i = 0; i < bars; i++) '$i'],
          'datasets': [<String, Object?>{}],
        },
        'options': {
          'animation': false,
          'maintainAspectRatio': false,
          'events': <String>[],
          'plugins': {
            'legend': {'display': false},
            'tooltip': {'enabled': false},
          },
          'scales': {
            'x': {'display': false},
            'y': {'display': false, 'min': 0, 'max': bars + 7},
          },
          'layout': {
            'padding': {'right': 4},
          },
          'datasets': {
            'bar': {'categoryPercentage': 1, 'barPercentage': 0.72},
          },
        },
        // chart.js calls these two Dart functions before and after it draws
        // the bars, and they give the bars a side and a shine.
        'plugins': [
          {
            'id': 'enamel',
            'beforeDatasetsDraw': drawSides.toJS,
            'afterDatasetsDraw': drawShine.toJS,
          },
        ],
      }.jsify(),
    );
    dataset = chart.data.datasets.toDart.first as Dataset;
  }

  final String name;
  final Sorter sort;
  final web.Element element;
  late final Chart<JSAny?, JSAny?, JSAny?> chart;
  late final Dataset dataset;

  var heights = <double>[];
  Iterator<(int, int)>? steps;
  (int, int)? comparing;
  int count = 0, wave = bars; // a wave runs through a row that is done

  bool get resting => steps == null && wave >= bars + 4;

  void set(List<double> start) {
    heights = [...start];
    steps = comparing = null;
    count = 0;
    wave = bars + 4;
    draw();
  }

  void begin() => steps = sort(heights).iterator;

  // Returns true when this was the last step.
  bool advance() {
    final steps = this.steps;
    if (steps == null) {
      wave += 2;
      draw();
      return false;
    }
    for (var i = 0; i < comparisonsPerFrame; i++) {
      if (steps.moveNext()) {
        comparing = steps.current;
        count++;
        continue;
      }
      this.steps = comparing = null;
      wave = -3;
      break;
    }
    draw();
    return this.steps == null;
  }

  // Bars that are compared hop up, and so do the ones under the wave.
  void draw() {
    double hop(int i) => comparing?.$1 == i || comparing?.$2 == i
        ? 6
        : max(0, 5 - (i - wave).abs() * 1.5);
    dataset
      ..data = [
        for (final (i, height) in heights.indexed)
          [hop(i).toJS, (hop(i) + height).toJS].toJS,
      ].toJS
      ..backgroundColor = [for (final h in heights) paint(h).toJS].toJS;
    chart.update('none'.toJS);
    element.querySelector('output')!.textContent = '$count comparisons';
  }
}

void main() {
  final elements = web.document.querySelectorAll('#stage .row');
  final rows = [
    for (final (i, MapEntry(:key, :value)) in sorters.entries.indexed)
      Row(key, value, elements.item(i) as web.Element),
  ];
  final clicks = Clicks();
  final random = Random();
  var order = [for (var i = 1; i <= bars; i++) i * 1.0]..shuffle(random);
  var running = false, done = 0;

  // One place decides what the button says and does.
  void setRunning(bool on) {
    running = on;
    find('#start').textContent = on
        ? 'Stop'
        : rows.any((row) => row.count > 0)
        ? 'Again'
        : 'Start';
  }

  // Puts the order into all four rows and leaves them there.
  void show() {
    done = 0;
    for (final row in rows) {
      row.set(order);
    }
    setRunning(false);
    say('Press Start and all four rows sort this order.');
  }

  void frame(double _) {
    if (!running) return;
    for (final row in rows) {
      if (row.resting) continue;
      final looked = row.comparing?.$2 ?? row.wave;
      if (looked >= 0 && looked < bars) clicks.play(row.heights[looked]);
      if (!row.advance()) continue;
      if (++done == 1) {
        say('${row.name} is done first, after ${row.count} comparisons.');
      }
    }
    if (rows.every((row) => row.resting)) return setRunning(false);
    web.window.requestAnimationFrame(frame.toJS);
  }

  void start() {
    show(); // from the same order again, however far the rows had come
    for (final row in rows) {
      row.begin();
    }
    say('Every row makes $comparisonsPerFrame comparisons a frame.');
    setRunning(true);
    web.window.requestAnimationFrame(frame.toJS);
  }

  // Drawing: the pointer sets the height of every bar it passes, in all rows.
  final stage = find('#stage') as web.HTMLElement;
  (int, double)? before;

  (int, double) under(web.PointerEvent event, web.Element canvas) {
    final box = canvas.getBoundingClientRect();
    final at = stage.getBoundingClientRect();
    final x = event.offsetX - (box.left - at.left);
    final y = event.offsetY - (box.top - at.top);
    return (
      (x / box.width * bars).floor().clamp(0, bars - 1),
      ((1 - y / box.height) * (bars + 7)).clamp(1, bars).toDouble(),
    );
  }

  web.Element? canvas;
  void draw(web.PointerEvent event) {
    final (i, height) = under(event, canvas!);
    final (from, was) = before ?? (i, height);
    for (var k = min(i, from); k <= max(i, from); k++) {
      final part = i == from ? 1.0 : (k - from) / (i - from);
      order[k] = was + (height - was) * part;
    }
    before = (i, height);
    show();
  }

  void onDown(web.PointerEvent event) {
    // The row under the pointer; the lines between rows belong to the next one.
    canvas = null;
    final y = event.offsetY + stage.getBoundingClientRect().top;
    for (final row in rows) {
      final box = row.element.getBoundingClientRect();
      if (y >= box.top && y <= box.bottom) canvas = row.chart.canvas;
    }
    if (canvas == null) return;
    stage.setPointerCapture(event.pointerId);
    draw(event);
  }

  void onMove(web.PointerEvent event) {
    if (before != null) draw(event);
  }

  void onUp(web.Event _) => before = null;

  stage
    ..addEventListener('pointerdown', onDown.toJS)
    ..addEventListener('pointermove', onMove.toJS)
    ..addEventListener('pointerup', onUp.toJS)
    ..addEventListener('pointercancel', onUp.toJS);

  void onClick(String selector, void Function() action) =>
      find(selector)
          .addEventListener('click', ((web.Event _) => action()).toJS);
  void ready(String selector, void Function(List<double> order) arrange) =>
      onClick(selector, () {
        order = [for (var i = 1; i <= bars; i++) i * 1.0];
        arrange(order);
        show();
      });

  ready('#shuffled', (order) => order.shuffle(random));
  ready('#upside-down', (order) => order.setAll(0, [...order.reversed]));
  ready('#almost', (order) {
    for (var i = 0; i < 5; i++) {
      final at = random.nextInt(bars - 4);
      swap(order, at, at + 1 + random.nextInt(3));
    }
  });
  onClick('#start', () {
    if (!running) return start();
    setRunning(false);
    say('Stopped. Again starts from the same order.');
  });
  onClick('#sound', () {
    clicks.audio = clicks.audio == null ? web.AudioContext() : null;
    find('#sound').textContent = clicks.audio == null
        ? 'Sound off'
        : 'Sound on';
  });
  show();
}
