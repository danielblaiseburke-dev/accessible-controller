import 'dart:js_interop';
import 'dart:typed_data';
import 'dart:ui_web' as ui_web;

import 'package:material_ui/material_ui.dart';
import 'package:web/web.dart' as web;

import 'game_host.dart';

@JS('avc')
external _Avc get _avc;

extension type _Avc(JSObject _) implements JSObject {
  external JSPromise<JSBoolean> start(web.HTMLCanvasElement canvas, JSUint8Array rom, JSString id);
  external void stop();
  external void press(JSString b);
  external void release(JSString b);
  external JSBoolean voiceOn();
  external void voiceOff();
  external _Cal get cal;
}

extension type _Cal(JSObject _) implements JSObject {
  external JSArray<JSString> words();
  external JSPromise<_Heard> listenOnce();
  external JSBoolean judge(JSString word, JSString heard);
}

extension type _Heard(JSObject _) implements JSObject {
  external JSString get heard;
  external JSNumber? get ms;
  external JSBoolean? get unsupported;
}

class WebGameHost implements GameHost {
  WebGameHost() {
    ui_web.platformViewRegistry.registerViewFactory(_viewType, (int id) => _canvas);
    _canvas.style
      ..width = '100%'
      ..height = '100%'
      ..setProperty('image-rendering', 'pixelated')
      ..setProperty('object-fit', 'contain')
      ..backgroundColor = 'black';
  }

  static const _viewType = 'avc-game-canvas';
  final web.HTMLCanvasElement _canvas = web.document.createElement('canvas') as web.HTMLCanvasElement;

  @override
  Widget view() => const AspectRatio(aspectRatio: 3 / 2, child: HtmlElementView(viewType: _viewType));

  @override
  Future<bool> start(Uint8List rom, String id) async => (await _avc.start(_canvas, rom.toJS, id.toJS).toDart).toDart;

  @override
  void stop() => _avc.stop();
  @override
  void press(String button) => _avc.press(button.toJS);
  @override
  void release(String button) => _avc.release(button.toJS);
  @override
  bool voiceOn() => _avc.voiceOn().toDart;
  @override
  void voiceOff() => _avc.voiceOff();

  @override
  List<String> calibrationWords() => _avc.cal.words().toDart.map((s) => s.toDart).toList();

  @override
  Future<({String heard, int? ms, bool unsupported})> listenOnce() async {
    final r = await _avc.cal.listenOnce().toDart;
    return (heard: r.heard.toDart, ms: r.ms?.toDartInt, unsupported: r.unsupported?.toDart ?? false);
  }

  @override
  bool judge(String word, String heard) => _avc.cal.judge(word.toJS, heard.toJS).toDart;
}
