// Sticker wall: stamp, drag and resize stickers on a konva canvas. konva is a
// JavaScript library. Its Dart bindings were generated from its TypeScript
// declarations; this file is ordinary Dart.
import 'dart:js_interop';
import 'dart:math';

import 'package:bindgen_konva/Group.dart';
import 'package:bindgen_konva/Layer.dart';
import 'package:bindgen_konva/Node.dart';
import 'package:bindgen_konva/Shape.dart';
import 'package:bindgen_konva/Stage.dart';
import 'package:bindgen_konva/shapes/Circle.dart';
import 'package:bindgen_konva/shapes/Rect.dart';
import 'package:bindgen_konva/shapes/Star.dart';
import 'package:bindgen_konva/shapes/Transformer.dart';
import 'package:bindgen_konva/types.dart' show Vector2d;
import 'package:web/web.dart' as web;

// konva's on is overloaded by its parameters, not by event names, so the
// generator keeps numbers: on_1 takes an event name and a handler, on_2 adds a
// selector. This is the one place that uses them.
void onEvent(Node target, String names, JSFunction handler) =>
    target.on_1(names.toJS, handler);

// konva reads its settings from plain objects. Most of its config types have no
// typed factory in the bindings, so the objects are built from maps.
T config<T extends JSObject>(Map<String, Object?> values) =>
    values.jsify() as T;

const width = 480.0;
const height = 360.0;
final random = Random();

web.Element find(String selector) => web.document.querySelector(selector)!;

void setText(String selector, Object value) =>
    find(selector).textContent = '$value';

String token(String name) =>
    web.window.getComputedStyle(find('#stage')).getPropertyValue(name).trim();

// Star, Circle and Rect are all Shapes in the bindings, as they are in konva.
Shape sticker(String kind, double x, double y) {
  final common = {
    'x': x,
    'y': y,
    'fill': token('--sticker-${1 + random.nextInt(4)}'),
    'rotation': random.nextDouble() * 30 - 15,
    'draggable': true,
  };
  return switch (kind) {
    'circle' => Circle(config({...common, 'radius': 24})),
    'square' => Rect(
      config({
        ...common,
        'width': 44,
        'height': 44,
        'offsetX': 22,
        'offsetY': 22,
      }),
    ),
    _ => Star(
      config({...common, 'numPoints': 5, 'innerRadius': 14, 'outerRadius': 30}),
    ),
  };
}

void main() {
  final stage = Stage(
    config({'container': 'stage', 'width': width, 'height': height}),
  );
  final layer = Layer();
  final stickers = Group();
  final handles = Transformer(
    config({
      'keepRatio': true,
      'enabledAnchors': [
        'top-left',
        'top-right',
        'bottom-left',
        'bottom-right',
      ],
      'borderStroke': token('--handle'),
      'anchorStroke': token('--handle'),
      'anchorSize': 12,
    }),
  );
  layer
    ..add(stickers)
    ..add(handles);
  stage.add(layer);

  // The stage is as wide as its column, and the layer is scaled so that the
  // stickers keep the same positions at every width.
  void fit(web.Event _) {
    final w = find('#stage').clientWidth.toDouble();
    stage.width.callAsFunction(stage, w.toJS);
    stage.height.callAsFunction(stage, (w * height / width).toJS);
    layer.scale.callAsFunction(layer, Vector2d(x: w / width, y: w / width));
  }

  fit(web.Event('fit'));
  web.window.addEventListener('resize', fit.toJS);

  Shape? selected;

  void select(Shape? shape) {
    selected = shape;
    // konva's getter-setter methods, such as nodes(...), are typed as
    // functions; the object they belong to goes first when calling them.
    handles.nodes.callAsFunction(handles, [?shape].toJS);
    (find('#remove') as web.HTMLButtonElement).disabled = shape == null;
  }

  // The whole wall is one JSON string: konva writes it, and reads it back.
  void save() {
    (find('#layout') as web.HTMLTextAreaElement).value = stickers.toJSON();
    setText('#count', stickers.getChildren().toDart.length);
  }

  void stamp(double x, double y) {
    final kind = find('input[name=sticker]:checked') as web.HTMLInputElement;
    final shape = sticker(kind.value, x, y);
    stickers.add(shape);
    select(shape);
    save();
  }

  // Events from a sticker bubble up to the stage, so one handler serves them
  // all.
  void onPointer(KonvaEventObject<JSAny?, JSAny?> event) {
    final target = event.target as Node;
    if (target.getClassName() == 'Stage') {
      final at = layer.getRelativePointerPosition();
      if (at != null) stamp(at.x.toDouble(), at.y.toDouble());
    } else if (target.getClassName() != 'Transformer') {
      select(target as Shape);
    }
  }

  void onChange(KonvaEventObject<JSAny?, JSAny?> event) => save();

  onEvent(stage, 'click tap', onPointer.toJS);
  onEvent(stage, 'dragend transformend', onChange.toJS);

  find('#stamp').addEventListener(
    'click',
    ((web.Event _) => stamp(
      40 + random.nextDouble() * 400,
      40 + random.nextDouble() * 280,
    )).toJS,
  );

  find('#remove').addEventListener(
    'click',
    ((web.Event _) {
      selected?.destroy();
      select(null);
      save();
    }).toJS,
  );

  find('#clear').addEventListener(
    'click',
    ((web.Event _) {
      stickers.destroyChildren();
      select(null);
      save();
    }).toJS,
  );

  find('#load').addEventListener(
    'click',
    ((web.Event _) {
      final text = (find('#layout') as web.HTMLTextAreaElement).value;
      try {
        final loaded = Node.create(text.toJS) as Group;
        stickers.destroyChildren();
        for (final child in loaded.getChildren().toDart) {
          stickers.add(child);
        }
        select(null);
        save();
        setText('#note', 'Layout loaded.');
      } catch (_) {
        setText('#note', 'That text is not a saved layout. Nothing changed.');
      }
    }).toJS,
  );

  save();
}
