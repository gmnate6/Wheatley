import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

const BONE_NAMES = [
  'axel_center_y_07', 'axel_center_x_08', 'axel_center_z_06',
  'eyelid_upper_main_061', 'eyelid_lower_main_067',
  'handle_upper_02', 'handle_lower_04',
  'eyeball_retract_09',
  'eyelight_aimjoint_011',
];

export function loadAndInitializeModel(scene) {
  return new Promise((resolve) => {
    const loader = new GLTFLoader();
    loader.load('models/wheatley.glb', (gltf) => {
      scene.add(gltf.scene);

      const state = {
        modelRoot: gltf.scene,
        bones: {},
        boneInitialQuats: {},
        boneInitialPos: {},
        boneAngles: {},
        boneOffsets: {},
        boneQx: {},
        boneQy: {},
        boneQz: {},
        boneDeltaQuats: {},
        rootInitialQuat: gltf.scene.quaternion.clone(),
        rootInitialPos: gltf.scene.position.clone(),
        rootAngles: { x: 0, y: 0, z: 0 },
        rootOffsets: { x: 0, y: 0, z: 0 },
        rootQx: new THREE.Quaternion(),
        rootQy: new THREE.Quaternion(),
        rootQz: new THREE.Quaternion(),
        rootDeltaQuat: new THREE.Quaternion(),
        eyeMaterial: null,
      };

      // Initialize bones
      for (const boneName of BONE_NAMES) {
        const bone = gltf.scene.getObjectByName(boneName);
        if (bone) {
          state.bones[boneName] = bone;
          state.boneInitialQuats[boneName] = bone.quaternion.clone();
          state.boneInitialPos[boneName] = bone.position.clone();
          state.boneAngles[boneName] = { x: 0, y: 0, z: 0 };
          state.boneOffsets[boneName] = { x: 0, y: 0, z: 0 };
          state.boneQx[boneName] = new THREE.Quaternion();
          state.boneQy[boneName] = new THREE.Quaternion();
          state.boneQz[boneName] = new THREE.Quaternion();
          state.boneDeltaQuats[boneName] = new THREE.Quaternion();
        }
      }

      // Find eye material
      gltf.scene.traverse((obj) => {
        if (!obj.isMesh) return;
        const mat = Array.isArray(obj.material) ? obj.material : [obj.material];
        mat.forEach((m) => {
          if (m && m.name === 'personality_sphere_light_damaged') {
            state.eyeMaterial = m;
          }
        });
      });

      function applyBoneRotation(boneName) {
        const s = state;
        const bone = s.bones[boneName];
        if (!bone) return;

        const angles = s.boneAngles[boneName];
        s.boneQx[boneName].setFromAxisAngle(AXIS_X, THREE.MathUtils.degToRad(angles.x));
        s.boneQy[boneName].setFromAxisAngle(AXIS_Y, THREE.MathUtils.degToRad(angles.y));
        s.boneQz[boneName].setFromAxisAngle(AXIS_Z, THREE.MathUtils.degToRad(angles.z));
        s.boneDeltaQuats[boneName].copy(s.boneQz[boneName]).multiply(s.boneQy[boneName]).multiply(s.boneQx[boneName]);
        bone.quaternion.copy(s.boneInitialQuats[boneName]).multiply(s.boneDeltaQuats[boneName]);
      }

      function applyRootRotation() {
        const s = state;
        const angles = s.rootAngles;
        s.rootQx.setFromAxisAngle(AXIS_X, THREE.MathUtils.degToRad(angles.x));
        s.rootQy.setFromAxisAngle(AXIS_Y, THREE.MathUtils.degToRad(angles.y));
        s.rootQz.setFromAxisAngle(AXIS_Z, THREE.MathUtils.degToRad(angles.z));
        s.rootDeltaQuat.copy(s.rootQz).multiply(s.rootQy).multiply(s.rootQx);
        s.modelRoot.quaternion.copy(s.rootInitialQuat).multiply(s.rootDeltaQuat);
      }

      const api = {
        setBoneRotationDeg(boneName, axis, deg) {
          const s = state;
          if (!s.bones[boneName]) return;
          s.boneAngles[boneName][axis] = deg;
          applyBoneRotation(boneName);
        },

        setBonePositionOffset(boneName, axis, value) {
          const s = state;
          if (!s.bones[boneName]) return;
          s.boneOffsets[boneName][axis] = value;
          const bone = s.bones[boneName];
          bone.position.copy(s.boneInitialPos[boneName]);
          bone.position.x += s.boneOffsets[boneName].x;
          bone.position.y += s.boneOffsets[boneName].y;
          bone.position.z += s.boneOffsets[boneName].z;
        },

        setRootRotationDeg(axis, deg) {
          const s = state;
          s.rootAngles[axis] = deg;
          applyRootRotation();
        },

        setRootPositionOffset(axis, value) {
          const s = state;
          s.rootOffsets[axis] = value;
          s.modelRoot.position.copy(s.rootInitialPos);
          s.modelRoot.position.x += s.rootOffsets.x;
          s.modelRoot.position.y += s.rootOffsets.y;
          s.modelRoot.position.z += s.rootOffsets.z;
        },

        setBrightness(value) {
          const s = state;
          if (s.eyeMaterial) {
            s.eyeMaterial.emissiveIntensity = value;
          }
        },

        applyPose(pose) {
          for (const [key, value] of Object.entries(pose)) {
            if (key === 'brightness') {
              api.setBrightness(value);
              continue;
            }

            const [name, type, axis] = key.split('.');

            if (name === 'root') {
              if (type === 'rotation') api.setRootRotationDeg(axis, value);
              if (type === 'position') api.setRootPositionOffset(axis, value);
              continue;
            }

            if (type === 'rotation') api.setBoneRotationDeg(name, axis, value);
            if (type === 'position') api.setBonePositionOffset(name, axis, value);
          }
        },

        hasBone(name) {
          return Boolean(state.bones[name]);
        },

        getState() {
          return state;
        },
      };

      resolve(api);
    });
  });
}
