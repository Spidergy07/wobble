#!/usr/bin/env python3
"""Turn every line in lines.js into voice/<id>.wav with Gemini TTS.

GEMINI_API_KEY=... python3 tools/make_voice.py          only missing files
GEMINI_API_KEY=... python3 tools/make_voice.py --all    every file again

The key is used here only. The app ships the finished audio, never the key.
"""
import base64, json, os, subprocess, sys, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODEL, VOICE = os.environ.get('TTS_MODEL', 'gemini-3.8-flash-tts'), os.environ.get('TTS_VOICE', 'Kore')
STYLE = 'calm, warm and clear, like a friend standing next to you, unhurried'
key = os.environ.get('GEMINI_API_KEY') or sys.exit('Set GEMINI_API_KEY first.')

lines = json.loads(subprocess.check_output(
    ['node', '--input-type=module', '-e', "import {LINES} from './lines.js'; console.log(JSON.stringify(LINES))"], cwd=ROOT))

for name, text in lines.items():
    out = ROOT / 'voice' / f'{name}.wav'
    if out.exists() and '--all' not in sys.argv:
        continue
    body = {'model': MODEL,
            'input': [{'type': 'user_input', 'content': [{'type': 'text', 'text': text, 'annotations': [{'type': 'speech_metadata', 'style': STYLE}]}]}],
            'response_format': {'type': 'audio'},
            'generation_config': {'speech_config': [{'voice': VOICE}]}}
    req = urllib.request.Request('https://generativelanguage.googleapis.com/v1beta/interactions', json.dumps(body).encode(),
                                 {'Content-Type': 'application/json', 'x-goog-api-key': key})
    try:
        reply = json.load(urllib.request.urlopen(req, timeout=60))
    except urllib.error.HTTPError as e:
        sys.exit(f'{name}: {e.code} {e.read().decode()[:400]}')
    audio = [c['data'] for s in reply['steps'] if s['type'] == 'model_output' for c in s['content'] if c['type'] == 'audio'][-1]
    data = base64.b64decode(audio)
    if data[:4] != b'RIFF':
        sys.exit(f'{name}: expected a WAV file, got {data[:12]!r}')
    out.write_bytes(data)
    print(name, len(data) // 1024, 'KB')
