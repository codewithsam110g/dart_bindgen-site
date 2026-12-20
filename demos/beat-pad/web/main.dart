// Beat pad: eight pads play drum sounds through howler.js, a JavaScript
// library. Its Dart bindings were generated from its TypeScript declarations;
// this file is ordinary Dart.
import 'dart:js_interop';

import 'package:bindgen_types_howler/index.dart';
import 'package:web/web.dart' as web;

// All eight sounds are in one file, 400 ms each, in the order of the pads on
// the page.
const soundsUrl = '/demos/beat-pad/assets/pad-sounds.wav';
const slot = 400;

web.Element find(String selector) => web.document.querySelector(selector)!;

void setText(String selector, Object value) =>
    find(selector).textContent = '$value';

// howler's rate and once are overloaded. Their overloads differ by parameters
// or by lists of event names, not by one event each, so the generator keeps
// their numbers. These helpers are the only places that use them.
double getRate(Howl howl) => howl.rate_1().toDouble();
void setRate(Howl howl, double rate) => howl.rate_2(rate);
void setSoundRate(Howl howl, double rate, num id) => howl.rate_2(rate, id);
void onEnd(Howl howl, num id, void Function(num) done) =>
    howl.once_3('end', done.toJS, id);

void main() {
  final pads = web.document.querySelectorAll('.pad');
  final buttons = [
    for (var i = 0; i < pads.length; i++) pads.item(i) as web.HTMLButtonElement,
  ];
  final slider = find('#speed') as web.HTMLInputElement;
  var hits = 0;

  // The sprite table says where each sound starts and how long it lasts, in
  // milliseconds.
  final sprite = {
    for (var i = 0; i < buttons.length; i++)
      buttons[i].dataset['sound']: [i * slot, slot],
  };

  late final Howl howl;

  void play(int index) {
    final button = buttons[index];
    // play returns the number of this one playing sound.
    final id = howl.play(button.dataset['sound'].toJS).toInt();
    setSoundRate(howl, double.parse(slider.value), id);
    button.classList.add('playing');
    onEnd(howl, id, (num _) => button.classList.remove('playing'));
    setText('#hits', ++hits);
    setText('#last', id);
  }

  howl = Howl(
    HowlOptions(
      src: <JSString>[soundsUrl.toJS].toJS,
      sprite: sprite.jsify() as SoundSpriteDefinitions,
      onload: ((JSAny? _) {
        for (final button in buttons) {
          button.disabled = false;
        }
        setText('#note', 'Ready. Click a pad, or press its key.');
      }).toJS,
      onloaderror: ((JSAny? _, JSAny? __) {
        setText('#note', 'The sounds could not be loaded.');
      }).toJS,
    ),
  );

  for (var i = 0; i < buttons.length; i++) {
    buttons[i].addEventListener('click', ((web.Event _) => play(i)).toJS);
  }

  web.document.addEventListener(
    'keydown',
    ((web.KeyboardEvent event) {
      final target = event.target;
      // is cannot tell one JavaScript type from another, so ask the browser.
      if (event.repeat || target.isA<web.HTMLInputElement>()) return;
      final index = buttons.indexWhere(
        (b) => b.dataset['key'] == event.key.toLowerCase(),
      );
      if (index >= 0 && !buttons[index].disabled) play(index);
    }).toJS,
  );

  slider.addEventListener(
    'input',
    ((web.Event _) {
      setRate(howl, double.parse(slider.value));
      setText('#speed-out', getRate(howl).toStringAsFixed(2));
    }).toJS,
  );
}
