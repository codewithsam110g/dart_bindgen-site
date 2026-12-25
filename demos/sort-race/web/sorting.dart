// The four algorithms.

const bars = 48;

// Each algorithm is a generator: it sorts the list in place and yields the two
// positions it compares, so the page can draw the list between comparisons.
typedef Sorter = Iterable<(int, int)> Function(List<double> v);

void swap(List<double> v, int i, int j) {
  final held = v[i];
  v[i] = v[j];
  v[j] = held;
}

Iterable<(int, int)> bubble(List<double> v) sync* {
  for (var end = v.length - 1; end > 0;) {
    var last = 0; // everything after the last swap is in place
    for (var i = 0; i < end; i++) {
      yield (i, i + 1);
      if (v[i] > v[i + 1]) swap(v, i, last = i + 1);
    }
    end = last - 1;
  }
}

Iterable<(int, int)> insertion(List<double> v) sync* {
  for (var i = 1; i < v.length; i++) {
    for (var j = i; j > 0; j--) {
      yield (j - 1, j);
      if (v[j - 1] <= v[j]) break;
      swap(v, j - 1, j);
    }
  }
}

Iterable<(int, int)> merge(List<double> v, [int lo = 0, int? end]) sync* {
  final hi = end ?? v.length;
  if (hi - lo < 2) return;
  final middle = (lo + hi) ~/ 2;
  yield* merge(v, lo, middle);
  yield* merge(v, middle, hi);
  for (var left = lo, right = middle; left < right && right < hi; left++) {
    yield (left, right);
    if (v[left] <= v[right]) continue;
    // The right one goes in front, and the ones between move up by a place.
    v.insert(left, v.removeAt(right++));
  }
}

Iterable<(int, int)> quick(List<double> v, [int lo = 0, int? end]) sync* {
  final hi = end ?? v.length - 1;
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

const sorters = <String, Sorter>{
  'Bubble sort': bubble,
  'Insertion sort': insertion,
  'Merge sort': merge,
  'Quick sort': quick,
};
