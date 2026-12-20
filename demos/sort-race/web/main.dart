// Sort race: two sorting algorithms written in Dart race on the same bars.
// chart.js, a JavaScript library, draws them through generated bindings.
import 'dart:js_interop';
import 'dart:math';

// The entry file types.dart does not export Chart yet (a generator defect), so
// this imports the file that declares it.
import 'package:bindgen_chart_js/types/index.dart';
import 'package:web/web.dart' as web;

// Each algorithm is a generator: it sorts the list in place and yields the two
// positions it is looking at, so the page can draw the list between steps.
typedef Sorter = Iterable<(int, int)> Function(List<int> v);

void swap(List<int> v, int i, int j) {
  final t = v[i];
  v[i] = v[j];
  v[j] = t;
}

Iterable<(int, int)> bubble(List<int> v) sync* {
  for (var end = v.length - 1; end > 0; end--) {
    for (var i = 0; i < end; i++) {
      yield (i, i + 1);
      if (v[i] > v[i + 1]) swap(v, i, i + 1);
    }
  }
}

Iterable<(int, int)> insertion(List<int> v) sync* {
  for (var i = 1; i < v.length; i++) {
    for (var j = i; j > 0; j--) {
      yield (j - 1, j);
      if (v[j - 1] <= v[j]) break;
      swap(v, j - 1, j);
    }
  }
}

Iterable<(int, int)> selection(List<int> v) sync* {
  for (var i = 0; i < v.length - 1; i++) {
    var low = i;
    for (var j = i + 1; j < v.length; j++) {
      yield (low, j);
      if (v[j] < v[low]) low = j;
    }
    swap(v, i, low);
  }
}

Iterable<(int, int)> quick(List<int> v, [int lo = 0, int? high]) sync* {
  final hi = high ?? v.length - 1;
  if (lo >= hi) return;
  var p = lo;
  for (var i = lo; i < hi; i++) {
    yield (i, hi);
    if (v[i] < v[hi]) swap(v, i, p++);
  }
  swap(v, p, hi);
  yield* quick(v, lo, p - 1);
  yield* quick(v, p + 1, hi);
}

const algorithms = <String, Sorter>{
  'Bubble sort': bubble,
  'Insertion sort': insertion,
  'Selection sort': selection,
  'Quick sort': quick,
};

// The declarations for a chart.js dataset are a placeholder in the bindings, so
// this is a three-line type of our own for the two properties we change.
extension type Dataset._(JSObject _) implements JSObject {
  external set data(JSArray<JSNumber> value);
  external set backgroundColor(JSArray<JSString> value);
}

web.Element find(String selector) => web.document.querySelector(selector)!;

void setText(String selector, Object value) =>
    find(selector).textContent = '$value';

String token(String name) =>
    web.window.getComputedStyle(find('#stage')).getPropertyValue(name).trim();

class Racer {
  Racer(this.lane) {
    chart = Chart<JSAny?, JSAny?, JSAny?>(
      find('#chart-$lane') as web.HTMLCanvasElement,
      {
        'type': 'bar',
        'data': {
          'labels': <String>[],
          'datasets': [<String, Object?>{}],
        },
        'options': {
          'animation': false,
          'responsive': true,
          'maintainAspectRatio': false,
          'events': <String>[],
          'plugins': {
            'legend': {'display': false},
            'tooltip': {'enabled': false},
          },
          'scales': {
            'x': {'display': false},
            'y': {'display': false, 'min': 0},
          },
          'datasets': {
            'bar': {
              'categoryPercentage': 1,
              'barPercentage': 0.85,
              'borderWidth': 0,
            },
          },
        },
      }.jsify(),
    );
    dataset = chart.data.datasets.toDart.first as Dataset;
  }

  final String lane;
  late final Chart<JSAny?, JSAny?, JSAny?> chart;
  late final Dataset dataset;
  var values = <int>[];
  Iterator<(int, int)> steps = const <(int, int)>[].iterator;
  var count = 0;
  var done = true;
  (int, int)? looking;

  void reset(List<int> start) {
    values = [...start];
    steps = const <(int, int)>[].iterator;
    count = 0;
    done = false;
    looking = null;
    chart.data.labels = [for (final i in values.indices) '$i'.toJS].toJS;
    setText('#steps-$lane', 0);
    draw();
  }

  void begin(Sorter sort) {
    steps = sort(values).iterator;
  }

  void advance(int n) {
    for (var i = 0; i < n && !done; i++) {
      if (steps.moveNext()) {
        looking = steps.current;
        count++;
      } else {
        done = true;
        looking = null;
      }
    }
    draw();
    setText('#steps-$lane', count);
  }

  void draw() {
    final bar = token('--bar'), hot = token('--bar-hot');
    final finished = token('--bar-done');
    dataset.data = [for (final v in values) v.toJS].toJS;
    dataset.backgroundColor = [
      for (var i = 0; i < values.length; i++)
        (done ? finished : (looking?.$1 == i || looking?.$2 == i ? hot : bar))
            .toJS,
    ].toJS;
    chart.update('none'.toJS);
  }
}

extension on List<int> {
  Iterable<int> get indices => Iterable.generate(length);
}

void main() {
  final names = algorithms.keys.toList();
  for (final id in ['#algo-a', '#algo-b']) {
    final select = find(id) as web.HTMLSelectElement;
    for (final name in names) {
      select.add(web.HTMLOptionElement()..text = name);
    }
  }
  (find('#algo-a') as web.HTMLSelectElement).selectedIndex = 0;
  (find('#algo-b') as web.HTMLSelectElement).selectedIndex = 3;

  final racers = [Racer('a'), Racer('b')];
  final random = Random();
  var racing = false;

  String chosen(String id) => (find(id) as web.HTMLSelectElement).value;
  int size() => int.parse((find('#size') as web.HTMLInputElement).value);

  void shuffle(web.Event _) {
    racing = false;
    final bars = [for (var i = 1; i <= size(); i++) i]..shuffle(random);
    for (final racer in racers) {
      racer.reset(bars);
    }
    setText('#name-a', chosen('#algo-a'));
    setText('#name-b', chosen('#algo-b'));
    setText('#result', 'Press Race to start.');
    (find('#race') as web.HTMLButtonElement).disabled = false;
  }

  void frame(double _) {
    if (!racing) return;
    for (final racer in racers) {
      racer.advance(3);
    }
    if (racers.every((r) => r.done)) {
      racing = false;
      final sorted = [...racers]..sort((x, y) => x.count - y.count);
      final names = [chosen('#algo-a'), chosen('#algo-b')];
      final win = racers.indexOf(sorted.first);
      setText(
        '#result',
        sorted.first.count == sorted.last.count
            ? 'A tie at ${sorted.first.count} steps. Shuffle to race again.'
            : '${names[win]} won with ${sorted.first.count} steps. '
                  '${names[1 - win]} needed ${sorted.last.count}. '
                  'Shuffle to race again.',
      );
      return;
    }
    web.window.requestAnimationFrame(frame.toJS);
  }

  void race(web.Event _) {
    if (racing) return;
    racing = true;
    (find('#race') as web.HTMLButtonElement).disabled = true;
    racers[0].begin(algorithms[chosen('#algo-a')]!);
    racers[1].begin(algorithms[chosen('#algo-b')]!);
    setText('#result', 'Racing.');
    web.window.requestAnimationFrame(frame.toJS);
  }

  void resize(web.Event event) {
    setText('#size-out', size());
    shuffle(event);
  }

  find('#shuffle').addEventListener('click', shuffle.toJS);
  find('#race').addEventListener('click', race.toJS);
  find('#size').addEventListener('input', resize.toJS);
  find('#algo-a').addEventListener('change', shuffle.toJS);
  find('#algo-b').addEventListener('change', shuffle.toJS);
  shuffle(web.Event('init'));
}
