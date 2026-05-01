import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadAndInitializeModel } from './wheatleyModel.js';
import { getPose, listPoses } from './poses.js';
import { createGesture, createEyeFlicker, createSway, createAmbientTalk, GESTURE_REGISTRY } from './gestures.js';

const DEV = false;
const CRT_EFFECT = true;
const WS_URL = 'ws://localhost:8765';

const MODEL_POSITION_SCALE = 10;

const BONE_CONTROLS = [
  ['Model Rotation X',  'root',                  'x', -180, 180],
  ['Model Rotation Y',  'root',                  'y', -180, 180],
  ['Model Rotation Z',  'root',                  'z', -180, 180],
  ['Model Position X',  'root',                  'x', -1, 1, 'translation'],
  ['Model Position Y',  'root',                  'y', -1, 1, 'translation'],
  ['Model Position Z',  'root',                  'z', -1, 1, 'translation'],

  ['Eye H',             'axel_center_y_07',      'y', -60,  60],
  ['Eye V',             'axel_center_x_08',      'x', -60,  60],
  ['Eye Spin',          'axel_center_z_06',      'z', -180, 180],
  ['Lid Upper Up/Down', 'eyelid_upper_main_061', 'z', -30,  30],
  ['Lid Lower Up/Down', 'eyelid_lower_main_067', 'z', -30,  30],
  ['Handle Upper',      'handle_upper_02',       'z', -90,  90],
  ['Handle Lower',      'handle_lower_04',       'z', -90,  90],

  ['Eye Retraction',         'eyeball_retract_09',    'x', -2, 0, 'translation'],

  ['Eyelight X',        'eyelight_aimjoint_011', 'x', -45, 45],
  ['Eyelight Y',        'eyelight_aimjoint_011', 'y', -45, 45],
  ['Eyelight Z',        'eyelight_aimjoint_011', 'z', -45, 45],
];

let sliderElements = {};
let currentPose = {};
let targetPose = {};
const BLEND_SPEED = 0.08;

let gestureInstance = createGesture('none');
const ambientFlicker = createEyeFlicker();
const ambientSway = createSway();
const ambientTalk = createAmbientTalk();
let currentEnergy = 0.5;
let lastTime = performance.now();

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function blendPoses(current, target) {
  for (const key in target) {
    const a = current[key] ?? target[key];
    const b = target[key];
    current[key] = lerp(a, b, BLEND_SPEED);
  }
}

const canvas = document.getElementById('screen');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 10000);
camera.position.set(80, 0, 0);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.enableRotate = false;
controls.enableZoom = false;
controls.enablePan = false;
controls.target.set(0, 0.5, 0);

const ambient = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambient);

const key = new THREE.DirectionalLight(0xffffff, 1.5);
key.position.set(2, 4, 3);
key.castShadow = true;
scene.add(key);

let wheatley;

function addRow(panel, label, min, max, step, initial, onChange) {
  const row = document.createElement('div');
  row.className = 'ctrl-row';

  const lbl = document.createElement('label');
  lbl.textContent = label;

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = min;
  slider.max = max;
  slider.step = step;
  slider.value = initial;

  const num = document.createElement('input');
  num.type = 'number';
  num.min = min;
  num.max = max;
  num.step = step;
  num.value = parseFloat(initial).toFixed(step < 0.1 ? 3 : 1);

  slider.addEventListener('input', () => {
    const v = parseFloat(slider.value);
    num.value = v.toFixed(step < 0.1 ? 3 : 1);
    onChange(v);
  });

  num.addEventListener('change', () => {
    const clamped = Math.max(min, Math.min(max, parseFloat(num.value) || 0));
    num.value = clamped.toFixed(step < 0.1 ? 3 : 1);
    slider.value = clamped;
    onChange(clamped);
  });

  const resetBtn = document.createElement('button');
  resetBtn.textContent = 'R';
  resetBtn.title = 'Reset to 0';
  resetBtn.style.padding = '2px 6px';
  resetBtn.style.fontSize = '11px';
  resetBtn.style.minWidth = '24px';
  resetBtn.style.cursor = 'pointer';
  resetBtn.addEventListener('click', () => {
    slider.value = 0;
    num.value = (0).toFixed(step < 0.1 ? 3 : 1);
    onChange(0);
  });

  row.append(lbl, slider, num, resetBtn);
  panel.appendChild(row);

  return { slider, num };
}

function addHeading(panel, text) {
  const h = document.createElement('h3');
  h.textContent = text;
  panel.appendChild(h);
}

function updateSliderFromPose(pose) {
  for (const [key, value] of Object.entries(pose)) {
    if (sliderElements[key]) {
      const { slider, num } = sliderElements[key];
      slider.value = value;
      num.value = (typeof value === 'number' ? value.toFixed(value < 0.1 ? 3 : 1) : value);
    }
  }
}

loadAndInitializeModel(scene).then((model) => {
  wheatley = model;

  const idlePose = getPose('idle');
  wheatley.applyPose(idlePose);
  currentPose = { ...idlePose };
  targetPose = { ...idlePose };

  if (DEV) {
    buildControls();
    updateSliderFromPose(currentPose);
  } else {
    document.getElementById('controls').style.display = 'none';
    connectWebSocket();
  }
});

function connectWebSocket() {
  const ws = new WebSocket(WS_URL);

  ws.addEventListener('message', (event) => {
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }

    if (msg.onset) {
      ambientTalk.impulse();
    } else if (msg.state !== undefined) {
      const pose = getPose(msg.state);
      if (pose) targetPose = { ...pose };
    } else if (msg.pose !== undefined) {
      const pose = getPose(msg.pose);
      if (pose) targetPose = { ...pose };
      gestureInstance = createGesture(msg.gesture ?? 'none');
      currentEnergy = msg.energy ?? currentEnergy;
    }
  });

  ws.addEventListener('close', () => {
    setTimeout(connectWebSocket, 2000);
  });
}

function buildControls() {
  const panel = document.getElementById('controls');
  const pose = {};

  const textarea = document.createElement('textarea');
  textarea.id = 'pose-output';
  textarea.readOnly = true;
  textarea.placeholder = "Click 'Get Pose' to capture current values";
  panel.appendChild(textarea);

  const btnContainer = document.createElement('div');
  btnContainer.style.display = 'grid';
  btnContainer.style.gridTemplateColumns = '1fr 1fr';
  btnContainer.style.gap = '6px';
  btnContainer.style.marginBottom = '10px';

  const btn = document.createElement('button');
  btn.textContent = 'Get Pose';
  btn.addEventListener('click', () => {
    const round = (v) => Math.round(v * 1000) / 1000;
    const entries = Object.entries(targetPose);
    const lines = entries.map(([key, val], i) => {
      const comma = i < entries.length - 1 ? ',' : '';
      return `  '${key}': ${round(val)}${comma}`;
    });
    const str = '{\n' + lines.join('\n') + '\n}';
    textarea.value = str;
    navigator.clipboard.writeText(str).catch(() => {});
  });

  const resetBtn = document.createElement('button');
  resetBtn.textContent = 'Reset Pose';
  resetBtn.addEventListener('click', () => {
    const resetPose = getPose('idle');
    targetPose = { ...resetPose };
  });

  btnContainer.append(btn, resetBtn);
  panel.appendChild(btnContainer);

  // Add sliders for bone controls
  addHeading(panel, 'Model Controls');

  for (const [label, boneName, axis, min, max, type = 'rotation'] of BONE_CONTROLS) {
    if (boneName !== 'root') continue;

    const step = type === 'translation' ? 0.01 : 0.1;
    const poseKey = type === 'translation'
      ? `${boneName}.position.${axis}`
      : `${boneName}.rotation.${axis}`;

    currentPose[poseKey] = 0;
    targetPose[poseKey] = 0;

    const { slider, num } = addRow(panel, label, min, max, step, 0, (val) => {
      currentPose[poseKey] = val;
      targetPose[poseKey] = val;
      if (type === 'translation') {
        wheatley.setRootPositionOffset(axis, val * MODEL_POSITION_SCALE);
      } else {
        wheatley.setRootRotationDeg(axis, val);
      }
    });

    sliderElements[poseKey] = { slider, num };
  }

  addHeading(panel, 'Bone Controls');

  for (const [label, boneName, axis, min, max, type = 'rotation'] of BONE_CONTROLS) {
    if (boneName === 'root') continue;

    const step = type === 'translation' ? 0.01 : 0.1;
    const poseKey = type === 'translation'
      ? `${boneName}.position.${axis}`
      : `${boneName}.rotation.${axis}`;

    currentPose[poseKey] = 0;
    targetPose[poseKey] = 0;

    const { slider, num } = addRow(panel, label, min, max, step, 0, (val) => {
      currentPose[poseKey] = val;
      targetPose[poseKey] = val;
      if (type === 'translation') {
        wheatley.setBonePositionOffset(boneName, axis, val);
      } else {
        wheatley.setBoneRotationDeg(boneName, axis, val);
      }
    });

    sliderElements[poseKey] = { slider, num };
  }

  addHeading(panel, 'Eye Light');

  const state = wheatley.getState();
  if (state.eyeMaterial) {
    currentPose['brightness'] = 3;
    targetPose['brightness'] = 3;
    const { slider, num } = addRow(panel, 'Brightness', 0, 20, 0.01, 3, (val) => {
      currentPose['brightness'] = val;
      targetPose['brightness'] = val;
      wheatley.setBrightness(val);
    });
    sliderElements['brightness'] = { slider, num };
  }

  // Add pose buttons
  addHeading(panel, 'Poses');

  const poseButtonsContainer = document.createElement('div');
  poseButtonsContainer.style.display = 'grid';
  poseButtonsContainer.style.gridTemplateColumns = '1fr 1fr';
  poseButtonsContainer.style.gap = '6px';

  for (const poseName of listPoses()) {
    const poseBtn = document.createElement('button');
    poseBtn.textContent = poseName;
    poseBtn.style.padding = '4px 0';
    poseBtn.style.fontSize = '11px';
    poseBtn.addEventListener('click', () => {
      const pose = getPose(poseName);
      targetPose = { ...pose };
    });
    poseButtonsContainer.appendChild(poseBtn);
  }

  panel.appendChild(poseButtonsContainer);

  // Gesture controls
  addHeading(panel, 'Gestures');

  const energyRow = document.createElement('div');
  energyRow.style.marginBottom = '8px';
  const energyLabel = document.createElement('label');
  energyLabel.textContent = 'Energy';
  energyLabel.style.display = 'block';
  energyLabel.style.marginBottom = '4px';
  energyLabel.style.color = '#bbb';
  const energySlider = document.createElement('input');
  energySlider.type = 'range';
  energySlider.min = 0;
  energySlider.max = 1;
  energySlider.step = 0.01;
  energySlider.value = currentEnergy;
  energySlider.style.width = '100%';
  energySlider.style.accentColor = '#5af';
  energySlider.addEventListener('input', () => {
    currentEnergy = parseFloat(energySlider.value);
  });
  energyRow.append(energyLabel, energySlider);
  panel.appendChild(energyRow);

  const gestureButtonsContainer = document.createElement('div');
  gestureButtonsContainer.style.display = 'grid';
  gestureButtonsContainer.style.gridTemplateColumns = '1fr 1fr';
  gestureButtonsContainer.style.gap = '6px';

  for (const gestureName of Object.keys(GESTURE_REGISTRY)) {
    const btn = document.createElement('button');
    btn.textContent = gestureName;
    btn.style.padding = '4px 0';
    btn.style.fontSize = '11px';
    btn.addEventListener('click', () => {
      gestureInstance = createGesture(gestureName);
    });
    gestureButtonsContainer.appendChild(btn);
  }

  panel.appendChild(gestureButtonsContainer);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (CRT_EFFECT) resizeCRT();
});

// --- CRT effect ---
let crtCtx, noiseCanvas, noiseCtx;

function resizeCRT() {
  const overlay = document.getElementById('crt-overlay');
  overlay.width = window.innerWidth;
  overlay.height = window.innerHeight;
  noiseCanvas.width  = Math.ceil(window.innerWidth  / 2);
  noiseCanvas.height = Math.ceil(window.innerHeight / 2);
}

function initCRT() {
  const overlay = document.getElementById('crt-overlay');
  crtCtx = overlay.getContext('2d');
  noiseCanvas = document.createElement('canvas');
  noiseCtx = noiseCanvas.getContext('2d');
  resizeCRT();
}

function drawCRT(time) {
  const w = crtCtx.canvas.width;
  const h = crtCtx.canvas.height;
  const nw = noiseCanvas.width;
  const nh = noiseCanvas.height;

  crtCtx.clearRect(0, 0, w, h);

  // Film grain — half-resolution noise scaled up
  const imgData = noiseCtx.createImageData(nw, nh);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = (Math.random() * 65) | 0;
    d[i] = v; d[i + 1] = v; d[i + 2] = v;
    d[i + 3] = (Math.random() * 95) | 0;
  }
  noiseCtx.putImageData(imgData, 0, 0);
  crtCtx.drawImage(noiseCanvas, 0, 0, w, h);

  // Scanlines
  crtCtx.fillStyle = 'rgba(0,0,0,0.11)';
  for (let y = 0; y < h; y += 3) {
    crtCtx.fillRect(0, y, w, 1);
  }

  // Rolling bright band
  const bandY = ((time * 0.18) % (h + 60)) - 30;
  const bandGrad = crtCtx.createLinearGradient(0, bandY - 30, 0, bandY + 30);
  bandGrad.addColorStop(0,   'rgba(255,255,255,0)');
  bandGrad.addColorStop(0.5, 'rgba(255,255,255,0.04)');
  bandGrad.addColorStop(1,   'rgba(255,255,255,0)');
  crtCtx.fillStyle = bandGrad;
  crtCtx.fillRect(0, bandY - 30, w, 60);

  // Vignette
  const vgGrad = crtCtx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, h * 0.9);
  vgGrad.addColorStop(0, 'rgba(0,0,0,0)');
  vgGrad.addColorStop(1, 'rgba(0,0,0,0.55)');
  crtCtx.fillStyle = vgGrad;
  crtCtx.fillRect(0, 0, w, h);

  // Occasional full-screen flicker
  if (Math.random() < 0.04) {
    crtCtx.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`;
    crtCtx.fillRect(0, 0, w, h);
  }
}

if (CRT_EFFECT) initCRT();

(function animate() {
  requestAnimationFrame(animate);

  if (!wheatley) return;

  const now = performance.now();
  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;

  // Blend toward target pose
  blendPoses(currentPose, targetPose);

  // Apply gesture + ambient deltas on top of blended pose
  const gestureDelta = gestureInstance.update(dt, currentEnergy);
  const flickerDelta = ambientFlicker.update(dt);
  const swayDelta    = ambientSway.update(dt, currentEnergy);
  const talkDelta    = ambientTalk.update(dt);
  const scaledPose = {};
  for (const [key, value] of Object.entries(currentPose)) {
    const delta = (gestureDelta[key] ?? 0) + (flickerDelta[key] ?? 0) + (swayDelta[key] ?? 0) + (talkDelta[key] ?? 0);
    scaledPose[key] = key.startsWith('root.position.')
      ? (value + delta) * MODEL_POSITION_SCALE
      : value + delta;
  }

  wheatley.applyPose(scaledPose);
  if (DEV) updateSliderFromPose(currentPose);

  controls.update();
  renderer.render(scene, camera);
  if (CRT_EFFECT) drawCRT(now);
})();
