// Where the cities are, and how far and in which direction one place lies from
// another.
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_h3_js/types.dart' as h3;

typedef Place = ({double lat, double lng});
Place at(double lat, double lng) => (lat: lat, lng: lng);

final cities = {
  'Accra': at(5.6, -0.19), 'Algiers': at(36.75, 3.06), //
  'Athens': at(37.98, 23.73), 'Auckland': at(-36.85, 174.76),
  'Bangkok': at(13.76, 100.5), 'Bogotá': at(4.71, -74.07),
  'Buenos Aires': at(-34.6, -58.38), 'Cairo': at(30.04, 31.24),
  'Cape Town': at(-33.92, 18.42), 'Chennai': at(13.08, 80.27),
  'Chicago': at(41.88, -87.63), 'Dakar': at(14.72, -17.47),
  'Dublin': at(53.35, -6.26), 'Hanoi': at(21.03, 105.85),
  'Havana': at(23.11, -82.37), 'Helsinki': at(60.17, 24.94),
  'Istanbul': at(41.01, 28.98), 'Jakarta': at(-6.21, 106.85),
  'Karachi': at(24.86, 67.0), 'Kinshasa': at(-4.44, 15.27),
  'Kyiv': at(50.45, 30.52), 'La Paz': at(-16.49, -68.12),
  'Lagos': at(6.52, 3.38), 'Lima': at(-12.05, -77.04),
  'Lisbon': at(38.72, -9.14), 'Madrid': at(40.42, -3.7),
  'Manila': at(14.6, 120.98), 'Mexico City': at(19.43, -99.13),
  'Mumbai': at(19.08, 72.88), 'Nairobi': at(-1.29, 36.82),
  'Oslo': at(59.91, 10.75), 'Perth': at(-31.95, 115.86),
  'Quito': at(-0.18, -78.47), 'Reykjavik': at(64.15, -21.94),
  'Rio de Janeiro': at(-22.91, -43.17), 'Rome': at(41.9, 12.5),
  'Seoul': at(37.57, 126.98), 'Singapore': at(1.35, 103.82),
  'Sydney': at(-33.87, 151.21), 'Tashkent': at(41.3, 69.24),
  'Tokyo': at(35.68, 139.69), 'Ulaanbaatar': at(47.89, 106.91),
  'Vancouver': at(49.28, -123.12), 'Wellington': at(-41.29, 174.78),
};

// Printing inks, from cold to hot.
const inks = [
  '#33508f', '#2f83aa', '#4f8a3c', '#b98508', '#d9640f', '#d1331f', //
];

String inkFor(double km) => switch (km) {
  > 6000 => inks[0],
  > 3000 => inks[1],
  > 1500 => inks[2],
  > 700 => inks[3],
  > 250 => inks[4],
  _ => inks[5],
};

// The closer the last guess was, the finer the grid for the next one.
int resolutionAfter(double km) => switch (km) {
  > 3000 => 1,
  > 1000 => 2,
  > 300 => 3,
  _ => 4,
};

JSArray<JSNumber> pair(Place p) => [p.lat.toJS, p.lng.toJS].toJS;

double kilometres(Place a, Place b) =>
    h3.greatCircleDistance(pair(a), pair(b), 'km').toDouble();

// The direction in which the shortest way starts.
String direction(Place from, Place to) {
  double r(double degrees) => degrees * pi / 180;
  final east = r(to.lng - from.lng);
  final y = sin(east) * cos(r(to.lat));
  final x =
      cos(r(from.lat)) * sin(r(to.lat)) -
      sin(r(from.lat)) * cos(r(to.lat)) * cos(east);
  const names = [
    'north', 'north-east', 'east', 'south-east', //
    'south', 'south-west', 'west', 'north-west',
  ];
  return names[(atan2(y, x) / (pi / 4)).round() % 8];
}

// A corner of a hexagon as [lat, lng], on the same side of the map as the place
// it belongs to: one that crosses the edge of the map stays in one piece.
List<double> keepNear(List<JSNumber> corner, Place near) {
  final off = corner[1].toDartDouble - near.lng;
  return [corner[0].toDartDouble, near.lng + (off + 540) % 360 - 180];
}

String number(double km) {
  final text = '${km.round()}';
  return text.length < 4
      ? text
      : '${text.substring(0, text.length - 3)},'
            '${text.substring(text.length - 3)}';
}
