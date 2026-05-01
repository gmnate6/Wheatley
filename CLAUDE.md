# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Wheatley** is an interactive AI avatar system running on a Raspberry Pi 5. The AI (Claude or GPT—architecture is provider-agnostic) converses with users via speech, and a 3D model of Wheatley responds in real-time with synchronized animation, emotion, and voice (ElevenLabs).

The system is split into two parts:
- **Frontend** (this repo): 3D viewer, animation engine, gesture interpretation
- **Backend** (separate, in progress): LLM integration, speech-to-text, audio handling, response streaming

## Architecture: Frontend ↔ Backend

### Frontend Responsibilities
- Load and render the Wheatley 3D model (Three.js)
- Receive JSONL-streamed animation events from the backend (WebSocket)
- Map high-level **emotions** and **gestures** to concrete 3D poses
- Apply **energy-driven animation scaling** (transition speed, jitter, brightness, talking movement)
- Display the result in real-time as each line arrives (no buffering)
- Eventually: handle browser audio playback (for now, backend handles it)

### Backend Responsibilities (not yet implemented)
- Microphone input → speech-to-text
- Pass text to LLM (Claude or GPT, abstracted)
- Stream responses as **JSONL**, one structured event per line
- Each event: `{"text": "...", "emotion": "...", "gesture": "...", "energy": 0.0–1.0, "pause_after_ms": ...}`
- Send text to ElevenLabs for TTS
- Stream audio level data to frontend (for visualization)

### Why This Split?
- Keeps frontend lightweight (30–60 FPS on Pi hardware)
- Backend can handle resource-intensive LLM calls and audio processing
- Clean separation: backend is provider-agnostic; frontend owns animation logic

## Key Systems

### 1. Emotion Poses + Procedural Gestures (Frontend)

The frontend interprets backend events into animation:

```javascript
{
  "text": "I think you're wrong.",
  "emotion": "nervous",
  "gesture": "small_jitter",
  "energy": 0.6,
  "pause_after_ms": 150
}
```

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

### 2. JSONL Streaming Protocol

Backend streams one JSON object per line. Frontend **must not wait** for the full response:

```
{"text":"Right, okay...","pose":"thinking","gesture":"nod","energy":0.4,"pause_after_ms":120}
{"text":"You've basically...","pose":"nervous","gesture":"none","energy":0.55,"pause_after_ms":180}
{"text":"Which—honestly...","pose":"awkward","gesture":"head_shake","energy":0.45,"pause_after_ms":200}
```

Each line arrives, animates immediately, then waits for the next. No queuing or buffering.

### 3. Pose Blending & Smoothness

Poses blend smoothly over time (see `BLEND_SPEED` in `main.js`). Animation flow:

1. **Receive new event** with pose + gesture + energy
2. **Blend toward pose** using energy-scaled blend speed
3. **Apply gesture overlay** (procedural) on top of the blended pose each frame
4. **Respect pause**: After finishing the line, wait `pause_after_ms` before accepting the next event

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

Expected structure:
- `backend/`: LLM interface (provider-agnostic, likely Python)
- WebSocket server that streams JSONL to frontend
- Microphone → speech-to-text pipeline
- ElevenLabs TTS integration
- Response generation and streaming logic

## Important Design Notes

### Provider-Agnostic LLM

The backend should abstract away the LLM provider:
- Define an interface: `LLM.ask(prompt) → generator[response_chunk]`
- Implement adapters for Claude (Anthropic SDK) and GPT (OpenAI SDK)
- Switch providers by swapping the adapter; frontend never knows the difference

### Hardware Constraints

- **Target**: Raspberry Pi 5 (2 GB RAM, ARM64)
- **Goal**: Smooth 30–60 FPS, lightweight frontend
- **Implications**:
  - No heavy post-processing or advanced shaders
  - Keep bone count reasonable (currently ~14 animated bones)
  - Avoid redundant re-renders (use `requestAnimationFrame` efficiently)
  - Use GLTF/GLB for fast model loading (already done)

### Audio Handling (Current vs. Future)

**Current (Backend-only)**:
- Backend receives mic input, does speech-to-text
- Backend calls TTS (ElevenLabs), plays audio on Pi speakers
- Frontend receives animation events + optional audio-level data for visualization

**Future (Browser Audio)**:
- Backend may stream audio chunks to frontend over WebSocket
- Frontend plays audio, syncs animation to audio timeline
- More complex but enables real-time lip-sync and better control

For now, keep the backend in control.

## Next Steps & Priorities

1. **Backend Setup**:
   - Implement WebSocket server
   - Integrate LLM provider (start with Claude, abstract for GPT)
   - Implement speech-to-text and ElevenLabs TTS
   - Stream JSONL responses to frontend

2. **WebSocket Integration (Frontend)**:
   - Connect to backend WebSocket
   - Parse incoming JSONL events
   - Drive `targetPose`, `gestureInstance`, and `currentEnergy` from events
   - Respect `pause_after_ms` between lines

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
