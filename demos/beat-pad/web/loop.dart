// The loop: strokes in layers, and the one that is there from the start.

const steps = 32; // sixteenth notes in two bars

// One stroke in the loop: when, on which pad and how hard.
class Stroke {
  Stroke(this.step, this.pad, this.force, {this.fresh = false});
  final int step, pad;
  final double force;
  bool fresh; // just played, so it is not repeated before the next round
}

// The loop that is there from the start, in three layers. Each line is a pad:
// X is a full stroke, o a soft one.
const readyMade = [
  {
    0: 'X.....X...X.....X.....X...X..o..', // kick
    1: '....X.......X.......X.......X..o', // snare
  },
  {
    2: 'X.o.X.o.X.o.X...X.o.X.o.X.o.X.o.', // hat
    3: '..............o.................', // open hat
  },
  {
    5: '.........o...............o.o....', // low tom
    7: 'o.....o.........o..o............', // bell
  },
];

List<List<Stroke>> readyLayers() => [
  for (final layer in readyMade)
    [
      for (final MapEntry(key: pad, value: line) in layer.entries)
        for (var step = 0; step < steps; step++)
          if (line[step] != '.') Stroke(step, pad, line[step] == 'X' ? 1 : 0.4),
    ],
];
