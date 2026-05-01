# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Rules

- **Never commit unless explicitly told to.** The user will say "commit" when they want a commit made.

## Project Overview

**Wheatley** is an interactive AI avatar system running on a Raspberry Pi 5. The AI (Claude or GPT—architecture is provider-agnostic) converses with users via speech, and a 3D model of Wheatley responds in real-time with synchronized animation, emotion, and voice (ElevenLabs).

The system is split into two parts:
- **Frontend** (this repo): 3D viewer, animation engine, gesture interpretation
- **Backend** (separate, in progress): LLM integration, speech-to-text, audio handling, response streaming

## Architecture: Frontend ↔ Backend

### Frontend Responsibilities
- Load and render the Wheatley 3D model (Three.js)
- Receive animation events from the backend (WebSocket): `{"pose": "...", "gesture": "...", "energy": 0.0–1.0}`
- Map high-level **poses** and **gestures** to concrete 3D animation
- Apply **energy-driven animation scaling** (transition speed, gesture amplitude, brightness)
- Display the result in real-time as each event arrives

### Backend Responsibilities (not yet implemented)
- Microphone input → speech-to-text
- Pass text to LLM (Claude or GPT, abstracted)
- Receive JSONL stream from LLM — one structured event per line:
  `{"text": "...", "pose": "...", "gesture": "...", "energy": 0.0–1.0, "pause_after_ms": ...}`
- For each JSONL line:
  1. Send `text` to ElevenLabs to get audio
  2. Send `{"pose", "gesture", "energy"}` to frontend via WebSocket
  3. Play the ElevenLabs audio on Pi speakers
  4. Wait `pause_after_ms` before moving to the next segment
- **Pipelining**: while segment N audio is playing, send segment N+1's text to ElevenLabs so audio is ready immediately with no gap between segments

### Why This Split?
- Keeps frontend lightweight (30–60 FPS on Pi hardware)
- Backend can handle resource-intensive LLM calls and audio processing
- Clean separation: backend is provider-agnostic; frontend owns animation logic

## Key Systems

### 1. Emotion Poses + Procedural Gestures (Frontend)

The frontend receives `{pose, gesture, energy}` from the backend and maps them to animation:

**Pose** (e.g., `nervous`, `thinking`, `excited`):
- The **base pose** from the predefined library (in `poses.js`)
- Sets the character's overall body language and expression
- Examples: `idle`, `listening`, `thinking`, `confused`, `excited`, `nervous`, `alarmed`, `pleased`, `look_up`, `look_down`, `look_right`, `look_left`

**Gesture** (e.g., `nod`, `head_shake`, `roll_eye`):
- A **procedural animation overlaid on top** of the pose, applied per-frame
- Selected per event; only one active at a time
- Available: `none`, `nod`, `head_shake`, `roll_eye`

**Energy** (0–1):
- Scales animation intensity across the board:
  - **Transition speed**: Higher energy = faster blend to new pose (keep base blend speed ~0.08, scale by energy)
  - **Gesture intensity**: Higher energy = more pronounced procedural movement (larger amplitude for nods, sways, jitters)
  - **Eye brightness**: Higher energy = more emissive intensity (1–20 range, scale by energy)
  - **Talking movement**: When character speaks, higher energy = more head/jaw movement
  - **Pause handling**: Respect `pause_after_ms` between lines for breathing/emphasis

Keep energy effects subtle—they modulate, not dominate.

### 2. Data Flow

**LLM → Backend** (JSONL stream, one object per line):
```
{"text":"Right, okay...","pose":"thinking","gesture":"nod","energy":0.4,"pause_after_ms":120}
{"text":"You've basically...","pose":"nervous","gesture":"none","energy":0.55,"pause_after_ms":180}
{"text":"Which—honestly...","pose":"awkward","gesture":"head_shake","energy":0.45,"pause_after_ms":200}
```

**Backend → Frontend** (WebSocket, two message types):

Segment event — sent just before audio plays:
```json
{"pose": "thinking", "gesture": "nod", "energy": 0.4}
```

State event — sent by backend logic, not driven by the LLM:
```json
{"state": "idle"}
{"state": "listening"}
{"state": "thinking"}
```

State poses are overridden immediately when a segment event arrives.

**Backend sequencing per segment:**
1. Receive JSONL line from LLM
2. Send `text` to ElevenLabs (begin fetching audio for N+1 in parallel)
3. Send `{pose, gesture, energy}` to frontend
4. Play audio for this segment
5. Wait `pause_after_ms`
6. Advance to next segment (audio already ready due to pipelining)

**State transitions (backend-driven):**
- Nothing happening → send `{"state": "idle"}`
- User starts speaking → send `{"state": "listening"}`
- Audio received, waiting on LLM/ElevenLabs → send `{"state": "thinking"}`
- First segment ready → segment events take over

**Interruption handling (backend):**
When user starts speaking mid-response:
1. Stop audio playback immediately
2. Cancel pending ElevenLabs requests
3. Discard buffered LLM segments
4. Send `{"state": "listening"}` to frontend

Frontend just follows whatever message it receives — all interruption logic lives in the backend.

### 3. Pose Blending & Smoothness

Poses blend smoothly over time (see `BLEND_SPEED` in `main.js`). Animation flow:

1. **Receive new event** with pose + gesture + energy from backend
2. **Blend toward pose** using energy-scaled blend speed
3. **Apply gesture overlay** (procedural) on top of the blended pose each frame

### 4. Procedural Gestures (`js/gestures.js`)

Two layers of gesture run every frame and are merged additively on top of the blended pose:

**Always-on (ambient) — run regardless of active gesture:**
- `ambientSway` (`createSway`): Full-body idle sway across root, handles, eyelids, and eye axels. Scales with `currentEnergy`.
- `ambientFlicker` (`createEyeFlicker`): Random brightness pulse every 50–200ms. Fixed intensity, ignores energy.

**Selectable gestures — one active at a time, set per event:**
- `none`: No overlay
- `nod`: Decaying oscillation on `root.rotation.z` + `axel_center_z_06`. One-shot, fades naturally as `t` grows.
- `head_shake`: Decaying oscillation on `root.rotation.y` + `axel_center_y_07`. Same pattern as nod.
- `roll_eye`: One-shot arc — eyelight sweeps right → top → left in a parametric semicircle, axel follows with a slight delay. Returns `{}` when done.

**Gesture API contract:**
- Factory functions take no arguments: `createNod()`, `createRollEye()`, etc.
- Each returns `{ update(dt, energy) → boneDeltaMap }`
- `energy` is passed live every frame from `currentEnergy` — not baked in at creation
- Deltas use the same key format as poses: `'boneName.rotation.axis'`, `'boneName.position.axis'`, `'brightness'`
- `root.position.*` deltas are automatically scaled by `MODEL_POSITION_SCALE` in the animate loop

## Development Setup

### Running the Frontend

1. Start a local HTTP server in the `frontend/` directory:
   ```bash
   cd frontend
   python3 -m http.server 8000
   ```

2. Open `http://localhost:8000` in a browser.

3. The model should load (from `models/wheatley.glb`).

### Current Development Tools

- **Pose Editor** (already in UI): 
  - Adjust sliders to find poses
  - Click "Get Pose" to export the JSON
  - Copy pose definitions into `poses.js`

### Testing Poses Locally

- Modify `poses.js` to add new poses
- Click pose buttons in the UI to preview blending and animation
- Use the sliders to refine bone positions

## Code Structure

### Frontend Files

- **`index.html`**: Entry point, imports Three.js, sets up canvas and control panel
- **`js/main.js`**: Core animation loop, UI control builder, pose blending, gesture delta injection, debug UI
- **`js/wheatleyModel.js`**: Three.js model loading, bone manipulation API, quaternion-based rotation system
- **`js/gestures.js`**: All gesture factories, ambient instances, `GESTURE_REGISTRY`, `createGesture(name)`
- **`js/poses.js`**: Hardcoded pose library (pose snapshots)
- **`style.css`**: Layout (canvas + right-side control panel), dark monospace theme
- **`models/wheatley.glb`**: Binary 3D model file (1.9 MB)

### Backend (Not Yet Implemented)

```
backend/
  main.py        # entry point — wires all components, runs asyncio event loop
  ws_server.py   # WebSocket server (sends pose/gesture/energy + state events to frontend)
  stt.py         # mic capture (PyAudio) + VAD (Silero) + transcription (faster-whisper)
  llm.py         # Claude streaming → parses JSONL lines from response
  tts.py         # ElevenLabs TTS — fetches audio per segment, pipelines next segment
  audio.py       # audio playback (pygame) + interruption support
  config.py      # env vars: ANTHROPIC_API_KEY, ELEVENLABS_API_KEY, voice ID, etc.
```

**Technology choices:**
- Language: Python (asyncio throughout)
- STT: `faster-whisper` (local, ARM-optimized, runs on Pi)
- VAD: `silero-vad` via faster-whisper integration — detects end-of-speech by silence timeout
- LLM: Claude via Anthropic SDK with streaming
- TTS: ElevenLabs API
- Mic input: `PyAudio`
- Audio playback: `pygame.mixer` (cross-platform, handles MP3 from ElevenLabs directly)
- WebSocket: `websockets` library (asyncio)

**Frontend/backend are always co-located** — both run on the same device (Pi in prod, dev machine while testing). WebSocket connects to `ws://localhost:PORT`.

## Important Design Notes

### LLM Provider

The backend uses **Claude** (Anthropic SDK) as the LLM. API key is stored in an environment variable (`ANTHROPIC_API_KEY`). Use the latest capable model (currently `claude-sonnet-4-6` or newer). Keep the LLM call abstracted behind an interface in case the provider changes later.

### Hardware Constraints

- **Target**: Raspberry Pi 5 (2 GB RAM, ARM64)
- **Goal**: Smooth 30–60 FPS, lightweight frontend
- **Implications**:
  - No heavy post-processing or advanced shaders
  - Keep bone count reasonable (currently ~14 animated bones)
  - Avoid redundant re-renders (use `requestAnimationFrame` efficiently)
  - Use GLTF/GLB for fast model loading (already done)

### Audio Handling

The backend owns all audio:
- Captures mic input via PyAudio; Silero VAD detects speech start/end (silence timeout triggers end)
- Transcribes with faster-whisper (local, no API cost)
- Streams LLM response as JSONL via Claude API
- Sends each segment's `text` to ElevenLabs; pipelines the next segment's request while current audio plays
- Plays audio via pygame.mixer (works on desktop now; Pi speaker setup TBD)
- Sends `{pose, gesture, energy}` to frontend just before playing each segment
- Frontend never handles audio

### ElevenLabs Setup

ElevenLabs is used for TTS. Voice setup is TBD — user is new to ElevenLabs and will select/create a voice when building the TTS module. API key stored in `ELEVENLABS_API_KEY` env var.

## Next Steps & Priorities

1. **Backend Setup** (build in this order):
   - `config.py` — env vars and constants
   - `ws_server.py` — WebSocket server skeleton
   - `stt.py` — mic + VAD + faster-whisper transcription
   - `llm.py` — Claude streaming + JSONL parsing
   - `tts.py` — ElevenLabs TTS + pipelining (walk user through ElevenLabs voice setup)
   - `audio.py` — pygame playback + interruption
   - `main.py` — wire everything together

2. **WebSocket Integration (Frontend)**:
   - Connect to backend WebSocket
   - Handle both message types: segment events `{pose, gesture, energy}` and state events `{state}`
   - Drive `targetPose`, `gestureInstance`, and `currentEnergy` from events
   - State events set pose directly; segment events override state immediately

3. **UI/UX Improvements**:
   - Hide/toggle the debug control panel for production display
   - Add audio-level visualization for when the character is speaking

## Vanilla JS + Three.js Constraint

This project intentionally uses no frameworks (React, Vue, etc.) to stay lightweight on the Pi. Keep it that way unless the scope dramatically expands. Vanilla JS is clear, performant, and requires no build step—ideal for embedded hardware.

## Debugging Tips

- **Model loading fails**: Check that `models/wheatley.glb` exists and is accessible. Open browser console for errors.
- **Frame rate drops**: Profile in browser DevTools. Look for expensive DOM operations or bone calculations happening every frame.
- **Animation jank**: Ensure blend speed and gesture updates are computed efficiently. Avoid creating new objects in the animation loop.
- **Pose looks wrong**: Use the slider UI to manually adjust bones, then export via "Get Pose" to verify the values.
