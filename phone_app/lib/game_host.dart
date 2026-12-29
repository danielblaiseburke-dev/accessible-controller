/// What the app needs from the game player. The web build uses mGBA in WebAssembly
/// (web/js/player.mjs); the Android and iPhone builds will use the same C bridge
/// (native/avc_core.c) through dart:ffi, behind this same interface.
library;

import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';

abstract class GameHost {
  /// The game's picture, sized and placed by the app.
  Widget view();

  /// Start a game from the player's own file. [id] keeps its save apart from other games.
  Future<bool> start(Uint8List rom, String id);
  void stop();
  void press(String button);
  void release(String button);
  bool voiceOn();
  void voiceOff();

  /// Voice calibration.
  List<String> calibrationWords();
  Future<({String heard, int? ms, bool unsupported})> listenOnce();
  bool judge(String word, String heard);
}
