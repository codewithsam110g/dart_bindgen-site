// Hexagon map: click a map to see the H3 hexagon around the point. Leaflet
// draws the map and h3-js knows the grid; both are JavaScript libraries. Their
// Dart bindings were generated from TypeScript declarations; this file is
// ordinary Dart.
import 'dart:js_interop';

// Leaflet's typings pull in the GeoJSON typings, and the generator wrote those
// too.
import 'package:bindgen_h3_js/types.dart' as h3;
import 'package:bindgen_types_leaflet/.pnpm/@types+geojson@7946.0.16/node_modules/@types/geojson/index.dart'
    show FeatureCollection;
import 'package:bindgen_types_leaflet/index.dart' as leaflet;
import 'package:web/web.dart' as web;

const landUrl = '/demos/hexagon-map/assets/ne_110m_land.geojson';

const places = {
  'Lisbon': (38.72, -9.14),
  'Nairobi': (-1.29, 36.82),
  'Chennai': (13.08, 80.27),
  'Sydney': (-33.87, 151.21),
  'Quito': (-0.18, -78.47),
  'Reykjavik': (64.15, -21.94),
};

web.Element find(String selector) => web.document.querySelector(selector)!;

void setText(String selector, Object value) =>
    find(selector).textContent = '$value';

String token(String name) =>
    web.window.getComputedStyle(find('#stage')).getPropertyValue(name).trim();

// Leaflet's on has sixteen overloads. Six name one event each and are named
// after it. The one for mouse events lists nine event names, so it keeps its
// number, and this helper is the only place that uses it.
void onMouse(leaflet.JS$Map map, String event, JSFunction handler) =>
    map.on_9(event, handler);

Future<void> main() async {
  final map = leaflet.map(
    find('#stage') as web.HTMLElement,
    {
          'center': [28, 10],
          'zoom': 1,
          'minZoom': 1,
          'maxZoom': 9,
        }.jsify()
        as leaflet.MapOptions,
  );

  // The land is a GeoJSON file. fetch and json return Promises, awaited as
  // Futures.
  final response = await web.window.fetch(landUrl.toJS).toDart;
  final land = await response.json().toDart as FeatureCollection;
  leaflet
      .geoJSON(
        land as leaflet.GeoJsonObjectOrJSArrayGeoJsonObject,
        {
              'attribution': 'Land: Natural Earth',
              'style': {
                'color': token('--land'),
                'weight': 1,
                'fillColor': token('--land'),
                'fillOpacity': 1,
              },
            }.jsify()
            as leaflet.GeoJSONOptions,
      )
      .addTo(map);

  final drawn = leaflet.layerGroup()..addTo(map);
  var at = (0.0, 0.0);
  var chosen = false;

  leaflet.Layer outline(
    JSArray<JSArray<JSNumber>> ring,
    String colour,
    double fill,
  ) {
    final options = {
      'color': colour,
      'weight': 2,
      'fillColor': colour,
      'fillOpacity': fill,
    }.jsify();
    return leaflet.polygon(ring, options as leaflet.PolylineOptions);
  }

  void show() {
    final (lat, lng) = at;
    final res = int.parse((find('#res') as web.HTMLInputElement).value);
    // Coordinates go to h3-js, and the hexagon's corners, as [lat, lng] pairs,
    // come back and go to Leaflet without being converted.
    final cell = h3.latLngToCell(lat, lng, res);
    drawn.clearLayers();
    for (final neighbour in h3.gridDisk(cell.toJS, 1).toDart) {
      if (neighbour.toDart == cell) continue;
      drawn.addLayer(
        outline(h3.cellToBoundary(neighbour), token('--ring'), 0.12),
      );
    }
    drawn.addLayer(outline(h3.cellToBoundary(cell.toJS), token('--hex'), 0.45));
    setText('#cell', cell);
    setText('#point', '${lat.toStringAsFixed(2)}, ${lng.toStringAsFixed(2)}');
    setText('#area', '${h3.getHexagonAreaAvg(res, 'km2').round()} km²');
    setText('#cells', h3.getNumCells(res).round());
  }

  void onClick(leaflet.LeafletMouseEvent event) {
    at = (event.latlng.lat.toDouble(), event.latlng.lng.toDouble());
    chosen = true;
    show();
  }

  onMouse(map, 'click', onClick.toJS);

  final select = find('#place') as web.HTMLSelectElement;
  select.add(web.HTMLOptionElement()..text = 'Choose a place');
  for (final name in places.keys) {
    select.add(web.HTMLOptionElement()..text = name);
  }
  select.addEventListener(
    'change',
    ((web.Event _) {
      final place = places[select.value];
      if (place == null) return;
      at = place;
      chosen = true;
      map.setView([place.$1, place.$2].jsify() as JSAny, 4);
      show();
    }).toJS,
  );

  find('#res').addEventListener(
    'input',
    ((web.Event _) {
      setText('#res-out', (find('#res') as web.HTMLInputElement).value);
      if (chosen) show();
    }).toJS,
  );

  setText('#note', '${land.features.toDart.length} land shapes loaded.');
}
