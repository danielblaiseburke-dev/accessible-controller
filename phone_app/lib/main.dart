// Accessible controller, phone app (Flutter). First run: welcome -> face scan and calibration ->
// voice calibration -> games. Games: FireRed and The Minish Cap (mGBA built in); Ship of Harkinian
// needs the native app (see docs/PHONE_APP_PLAN.md).

import 'dart:js_interop';
import 'dart:typed_data';
import 'dart:ui_web' as ui_web;

import 'package:material_ui/material_ui.dart';
import 'package:web/web.dart' as web;

import 'game_host.dart';
import 'game_host_web.dart';

void main() {
  final host = WebGameHost();
  ui_web.platformViewRegistry.registerViewFactory('avc-face', (int id) {
    final f = web.document.createElement('iframe') as web.HTMLIFrameElement;
    f.src = 'face/index.html';
    f.allow = 'camera; microphone; bluetooth';
    f.style
      ..border = '0'
      ..width = '100%'
      ..height = '100%';
    return f;
  });
  runApp(AvcApp(host: host));
}

const _doneKey = 'avc-journey-done';

class AvcApp extends StatelessWidget {
  const AvcApp({super.key, required this.host});
  final GameHost host;

  @override
  Widget build(BuildContext context) {
    final done = web.window.localStorage.getItem(_doneKey) == 'yes';
    return MaterialApp(
      title: 'Accessible controller',
      theme: ThemeData(colorScheme: ColorScheme.fromSeed(seedColor: Colors.teal, brightness: Brightness.dark), useMaterial3: true),
      home: done ? GamesPage(host: host) : JourneyPage(host: host),
    );
  }
}

// ---------------------------------------------------------------- first-run journey
class JourneyPage extends StatefulWidget {
  const JourneyPage({super.key, required this.host});
  final GameHost host;
  @override
  State<JourneyPage> createState() => _JourneyPageState();
}

class _JourneyPageState extends State<JourneyPage> {
  int step = 0;
  static const titles = ['Welcome', 'Face scan and calibration', 'Voice calibration'];

  void next() {
    if (step < titles.length - 1) {
      setState(() => step++);
    } else {
      web.window.localStorage.setItem(_doneKey, 'yes');
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => GamesPage(host: widget.host)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final body = switch (step) {
      0 => _Welcome(onNext: next),
      1 => _FaceStep(onNext: next),
      _ => VoiceCalibration(host: widget.host, onDone: next),
    };
    return Scaffold(
      appBar: AppBar(title: Text('${step + 1} of ${titles.length}: ${titles[step]}')),
      body: SafeArea(child: body),
    );
  }
}

class _Welcome extends StatelessWidget {
  const _Welcome({required this.onNext});
  final VoidCallback onNext;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.all(24),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Play with your voice, face and head.', style: Theme.of(context).textTheme.headlineSmall),
          const SizedBox(height: 16),
          const Text('First we scan your face and set up the movements you are comfortable with. '
              'Then we learn how you say the command words. After that you can pick a game.'),
          const Spacer(),
          FilledButton(onPressed: onNext, child: const Text('Start')),
        ]),
      );
}

/// The face scan and guided calibration from the Stage 2 phone app (webapp/), unchanged.
class _FaceStep extends StatelessWidget {
  const _FaceStep({required this.onNext});
  final VoidCallback onNext;
  @override
  Widget build(BuildContext context) => Column(children: [
        const Expanded(child: HtmlElementView(viewType: 'avc-face')),
        Padding(
          padding: const EdgeInsets.all(12),
          child: FilledButton(onPressed: onNext, child: const Text('Face is set up: next')),
        ),
      ]);
}

// ---------------------------------------------------------------- voice calibration
class VoiceCalibration extends StatefulWidget {
  const VoiceCalibration({super.key, required this.host, required this.onDone});
  final GameHost host;
  final VoidCallback onDone;
  @override
  State<VoiceCalibration> createState() => _VoiceCalibrationState();
}

class _VoiceCalibrationState extends State<VoiceCalibration> {
  static const tries = 3;
  late final words = widget.host.calibrationWords();
  final results = <String, List<bool>>{};
  int index = 0;
  String prompt = 'Tap Begin, then say each word when it shows.';
  bool busy = false;

  int get total => words.length * tries;

  Future<void> run() async {
    setState(() => busy = true);
    while (index < total && mounted) {
      final word = words[index ~/ tries];
      setState(() => prompt = 'Say "$word"  (${index % tries + 1} of $tries)');
      final r = await widget.host.listenOnce();
      if (r.unsupported) {
        setState(() => prompt = 'This browser has no speech recognition. Use Chrome.');
        break;
      }
      (results[word] ??= []).add(widget.host.judge(word, r.heard));
      index++;
    }
    if (mounted) setState(() { busy = false; if (index >= total) prompt = 'Done.'; });
  }

  @override
  Widget build(BuildContext context) {
    final replace = [for (final e in results.entries) if (e.value.length == tries && e.value.where((x) => x).length < 2) e.key];
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(prompt, style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 12),
        LinearProgressIndicator(value: total == 0 ? 0 : index / total),
        const SizedBox(height: 12),
        for (final e in results.entries) Text('${e.key}: heard ${e.value.where((x) => x).length} of ${e.value.length}'),
        if (replace.isNotEmpty) Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Text('These words were hard to hear: ${replace.join(', ')}. You can change them later in Settings.'),
        ),
        const Spacer(),
        Row(children: [
          if (index < total) FilledButton(onPressed: busy ? null : run, child: Text(index == 0 ? 'Begin' : 'Carry on')),
          const SizedBox(width: 12),
          OutlinedButton(onPressed: busy ? null : widget.onDone, child: Text(index >= total ? 'Next' : 'Skip for now')),
        ]),
      ]),
    );
  }
}

// ---------------------------------------------------------------- games
class GamesPage extends StatelessWidget {
  const GamesPage({super.key, required this.host});
  final GameHost host;

  Future<void> pick(BuildContext context, String id, String name) async {
    final input = web.document.createElement('input') as web.HTMLInputElement;
    input.type = 'file';
    input.accept = '.gba';
    input.click();
    await input.onChange.first;
    final file = input.files?.item(0);
    if (file == null) return;
    final bytes = (await file.arrayBuffer().toDart).toDart.asUint8List();
    if (!context.mounted) return;
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => GamePage(host: host, rom: bytes, id: id, name: name)));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Games'), actions: [
          TextButton(
            onPressed: () {
              web.window.localStorage.removeItem(_doneKey);
              Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => JourneyPage(host: host)));
            },
            child: const Text('Scan and calibrate again'),
          ),
        ]),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          const Text('Pick your own copy of the game from your phone. Nothing is downloaded.'),
          const SizedBox(height: 12),
          ListTile(title: const Text('Pokemon FireRed'), subtitle: const Text('Game Boy Advance'), trailing: const Icon(Icons.play_arrow),
              onTap: () => pick(context, 'firered', 'FireRed')),
          ListTile(title: const Text('The Legend of Zelda: The Minish Cap'), subtitle: const Text('Game Boy Advance'), trailing: const Icon(Icons.play_arrow),
              onTap: () => pick(context, 'minishcap', 'The Minish Cap')),
          const ListTile(title: Text('Ship of Harkinian (Ocarina of Time)'),
              subtitle: Text('Needs the Android or iPhone app: it cannot run in a web page.'), enabled: false),
        ]),
      );
}

class GamePage extends StatefulWidget {
  const GamePage({super.key, required this.host, required this.rom, required this.id, required this.name});
  final GameHost host;
  final Uint8List rom;
  final String id, name;
  @override
  State<GamePage> createState() => _GamePageState();
}

class _GamePageState extends State<GamePage> {
  String status = 'Starting...';
  bool voice = false;

  @override
  void initState() {
    super.initState();
    widget.host.start(widget.rom, widget.id).then((ok) {
      if (!mounted) return;
      setState(() => status = ok ? '' : 'That file is not a Game Boy Advance game.');
      if (ok) setState(() => voice = widget.host.voiceOn());
    });
  }

  @override
  void dispose() {
    widget.host.stop();
    super.dispose();
  }

  Widget key_(String b, {String? label, double size = 56}) => Listener(
        onPointerDown: (_) => widget.host.press(b),
        onPointerUp: (_) => widget.host.release(b),
        onPointerCancel: (_) => widget.host.release(b),
        child: Container(
          width: size,
          height: size,
          margin: const EdgeInsets.all(3),
          alignment: Alignment.center,
          decoration: BoxDecoration(color: Colors.white12, borderRadius: BorderRadius.circular(size / 2)),
          child: Text(label ?? b, style: const TextStyle(fontWeight: FontWeight.bold)),
        ),
      );

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.name), actions: [
          IconButton(
            tooltip: voice ? 'Voice on' : 'Voice off',
            icon: Icon(voice ? Icons.mic : Icons.mic_off),
            onPressed: () => setState(() {
              if (voice) { widget.host.voiceOff(); voice = false; } else { voice = widget.host.voiceOn(); }
            }),
          ),
        ]),
        body: SafeArea(
          child: Column(children: [
            if (status.isNotEmpty) Padding(padding: const EdgeInsets.all(8), child: Text(status)),
            widget.host.view(),
            Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [key_('L', size: 48), key_('R', size: 48)]),
            Expanded(
              child: Row(mainAxisAlignment: MainAxisAlignment.spaceAround, children: [
                Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                  key_('UP', label: '▲'),
                  Row(mainAxisSize: MainAxisSize.min, children: [key_('LEFT', label: '◀'), const SizedBox(width: 56), key_('RIGHT', label: '▶')]),
                  key_('DOWN', label: '▼'),
                ]),
                Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                  Row(mainAxisSize: MainAxisSize.min, children: [key_('B'), key_('A', size: 64)]),
                  const SizedBox(height: 16),
                  Row(mainAxisSize: MainAxisSize.min, children: [key_('SELECT', label: 'Select', size: 44), key_('START', label: 'Start', size: 44)]),
                ]),
              ]),
            ),
          ]),
        ),
      );
}
