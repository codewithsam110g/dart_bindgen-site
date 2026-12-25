// Find the city: the page names a city, you put hexagons on a map until you
// have it. Leaflet draws the map and h3-js knows the grid of hexagons; both are
// JavaScript libraries. Their Dart bindings were generated from TypeScript
// declarations; this file is ordinary Dart.
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_h3_js/types.dart' as h3;
import 'package:bindgen_types_leaflet/index.dart' as leaflet;
import 'package:web/web.dart' as web;

import 'geography.dart';

const landUrl = '/demos/find-the-city/assets/ne_110m_land.geojson';
const guessesPerCity = 6;

web.Element find(String selector) => web.document.querySelector(selector)!;
void setText(String selector, String text) => find(selector).textContent = text;

Future<void> main() async {
  final calm = web.window
      .matchMedia('(prefers-reduced-motion: reduce)')
      .matches;
  final map = leaflet.map(
    find('#map') as web.HTMLElement,
    {
          'zoomSnap': 0,
          'zoomControl': false,
          'attributionControl': false,
          'maxZoom': 7,
          'maxBoundsViscosity': 1,
        }.jsify()
        as leaflet.MapOptions,
  );
  final world = leaflet.latLngBounds_1(
    [-58, -180].jsify()!,
    [80, 180].jsify()!,
  );
  map.setMaxBounds(world);

  // Far enough out to see most of the world, but never past the paper's edge.
  void fit([web.Event? _]) {
    map.invalidateSize();
    map.setMinZoom(map.getBoundsZoom(world, true));
  }

  map.setView([25, 12].jsify()!, map.getBoundsZoom(world, true));
  fit();
  web.window.addEventListener('resize', fit.toJS);

  // The land is one GeoJSON file, printed several times: three bands of blue
  // along the coast, the land's colour a little out of place, and the outline
  // in ink on top.
  final response = await web.window.fetch(landUrl.toJS).toDart;
  final land = await response.json().toDart;
  void printLand(String pane, Map<String, Object> look) {
    if (map.getPane(pane.toJS) == null) map.createPane(pane);
    leaflet
        .geoJSON(
          land,
          {
                'pane': pane,
                'interactive': false,
                'style': {'fill': false, 'lineJoin': 'round', ...look},
              }.jsify()
              as leaflet.GeoJSONOptions,
        )
        .addTo(map);
  }

  for (final (weight, colour) in [
    (22, '#a9d0d4'),
    (13, '#93c2c9'),
    (5, '#79b0ba'),
  ]) {
    printLand('coast', {'color': colour, 'weight': weight});
  }
  printLand('colour', {'fill': true, 'fillOpacity': 1, 'stroke': false});
  printLand('ink', {'color': '#26303d', 'weight': 1.1});

  // Lines every thirty degrees.
  for (var i = -5; i <= 5; i++) {
    for (final line in [
      [
        [i * 30, -180],
        [i * 30, 180],
      ],
      if (i.abs() < 3)
        [
          [-85, i * 60],
          [85, i * 60],
        ],
    ]) {
      if (i.abs() > 2 && line.first.last == -180) continue;
      leaflet
          .polyline(
            line.jsify() as JSArray<JSAny?>,
            {'pane': 'coast', 'color': '#5d8f9c', 'weight': 0.8}.jsify()
                as leaflet.PolylineOptions,
          )
          .addTo(map);
    }
  }

  final laid = leaflet.layerGroup()..addTo(map);
  map.createPane('tiles');
  final tiles = <leaflet.Polygon>[];

  // One hexagon of the grid, printed as an outline and a hatch in its ink, so
  // that the map stays readable below it. Its corners come from h3-js as
  // [lat, lng] pairs.
  void lay(String cell, Place near, String ink, String label) {
    // The older ones step back: only their outline stays.
    for (final tile in tiles) {
      tile.setStyle(
        {'weight': 1.5, 'fill': false}.jsify() as leaflet.PathOptions,
      );
    }
    final tile = leaflet.polygon(
      [
            for (final corner in h3.cellToBoundary(cell.toJS).toDart)
              keepNear(corner.toDart, near),
          ].jsify()
          as JSArray<JSAny?>,
      {
            'pane': 'tiles',
            'className': 'hex',
            'color': ink,
            'weight': 4,
            'fillColor': 'url(#hatch-${inks.indexOf(ink)})',
            'fillOpacity': 1,
            'interactive': false,
          }.jsify()
          as leaflet.PolylineOptions,
    );
    tiles.add(tile);
    laid.addLayer(tile);
    final icon = {'className': 'hex-label', 'html': label, 'iconSize': null};
    laid.addLayer(
      leaflet.marker(
        pair(near),
        {
              'icon': leaflet.divIcon(icon.jsify() as leaflet.DivIconOptions),
              'interactive': false,
              'keyboard': false,
            }.jsify()
            as leaflet.MarkerOptions,
      ),
    );
  }

  // Moves the map so that everything within this distance is on it.
  void look(Place middle, double km) {
    final up = km / 111;
    final across = up / max(0.2, cos(middle.lat * pi / 180));
    final part = leaflet.latLngBounds_1(
      [middle.lat - up, middle.lng - across].jsify()!,
      [middle.lat + up, middle.lng + across].jsify()!,
    );
    final options = {'duration': 0.7, 'animate': !calm}.jsify();
    map.flyToBounds(part, options as leaflet.FitBoundsOptions);
  }

  final names = cities.keys.toList()..shuffle();
  final marks = find('#marks').children;
  var city = names.last, guesses = 0, resolution = 0, over = false;

  void next() {
    names.insert(0, names.removeLast());
    city = names.last;
    guesses = 0;
    resolution = 0;
    over = false;
    laid.clearLayers();
    tiles.clear();
    for (var i = 0; i < guessesPerCity; i++) {
      (marks.item(i) as web.HTMLElement).style.removeProperty('--guess');
    }
    setText('#city', 'Where is $city?');
    setText('#note', 'Click the map where you think it is.');
    map.setView([25, 12].jsify()!, map.getMinZoom());
  }

  void finish(String text) {
    over = true;
    final target = cities[city]!;
    lay(
      h3.latLngToCell(target.lat, target.lng, 3),
      target,
      inks.last,
      '<b>$city</b>',
    );
    look(target, 420);
    setText('#note', text);
  }

  void guess(double lat, double lng) {
    if (over) return;
    final target = cities[city]!, place = at(lat, lng);
    final km = kilometres(place, target);
    final ink = inkFor(km), way = direction(place, target);
    final cell = h3.latLngToCell(lat, lng, resolution);
    (marks.item(guesses++) as web.HTMLElement).style.setProperty(
      '--guess',
      ink,
    );

    // Found when the hexagon holds the city, or when it is next door.
    final hit =
        km < 60 || h3.latLngToCell(target.lat, target.lng, resolution) == cell;
    if (hit && (resolution > 2 || km < 60)) {
      return finish(
        guesses == 1
            ? 'There it is, at the first try.'
            : 'There it is, after $guesses guesses.',
      );
    }
    lay(cell, place, ink, '${number(km)} km');
    if (guesses == guessesPerCity) {
      return finish('The last guess was ${number(km)} km away. This is $city.');
    }
    setText('#note', '$city is ${number(km)} km away, to the $way.');
    resolution = resolutionAfter(km);
    if (km < 3000) look(place, max(250, km * 1.15));
  }

  // Leaflet's on has sixteen overloads. The one for mouse events lists nine
  // event names, so it keeps its number.
  void onClick(leaflet.LeafletMouseEvent event) =>
      guess(event.latlng.lat.toDouble(), event.latlng.lng.toDouble());
  map.on_9('click', onClick.toJS);

  // From the keyboard: the arrows move the map, Enter guesses its middle.
  find('#map').addEventListener(
    'keydown',
    ((web.KeyboardEvent event) {
      if (event.key != 'Enter') return;
      final middle = map.getCenter();
      guess(middle.lat.toDouble(), middle.lng.toDouble());
    }).toJS,
  );
  find('#next').addEventListener('click', ((web.Event _) => next()).toJS);
  next();
}
