export function createNone() {
  return {
    update(_dt, _energy) { return {}; }
  };
}

export function createSway() {
  let t = 0;
  return {
    update(dt, energy) {
      t += dt;
      return {
        'root.rotation.z':  Math.sin(t * 1.2) * 4   * energy,
        'root.rotation.x':  Math.sin(t * 0.7 + 1.0) * 1.5 * energy,
        'root.rotation.y':  Math.sin(t * 0.3 + 1.5) * 1.5 * energy,
        'root.position.x':  Math.sin(t * 1.2) * 0.5 * energy,
        'root.position.z':  Math.sin(t * 0.7 + 1.0) * 0.5 * energy,
        'root.position.y':  Math.sin(t * 0.8 + 0.3) * 0.5 * energy,

        'handle_upper_02.rotation.z': Math.sin(t * 0.8 + 0.3) * 20 * energy,
        'handle_lower_04.rotation.z': Math.sin(t * 0.4 + 0.9) * 20 * energy,

        'eyelid_upper_main_061.rotation.z': Math.sin(t * 0.3 + 0.3) * 3 * energy,
        'eyelid_lower_main_067.rotation.z': Math.sin(t * 0.2 + 0.9) * 3 * energy,

        'axel_center_y_07.rotation.y': Math.sin(t * 0.3 + 0.3) * 3 * energy,
        'axel_center_x_08.rotation.x': Math.sin(t * 0.8 + 0.5) * 3 * energy,
        'axel_center_z_06.rotation.z': Math.sin(t * 0.2 + 0.9) * 3 * energy,
      };
    }
  };
}

export function createJitter() {
  let t = 1;
  return {
    update(dt, energy) {
      energy += .3;
      t += dt;
      let damping = 5;
      let large   = 30;
      let small   = 5;
      return {
        'root.rotation.x': Math.sin(1/t * 100.0 * energy) * large * 1/(t**damping) * energy,
        'root.rotation.y': Math.sin(1/t * 100.0 * energy) * small * 1/(t**damping) * energy,
        'root.rotation.z': Math.sin(1/t * 80.0 * energy) * small * 1/(t**damping) * energy,

        'axel_center_x_08.rotation.x': Math.sin(1/t * 100.0 * energy) * large * 1/(t**damping) * energy,
        'axel_center_y_07.rotation.y': Math.sin(1/t * 100.0 * energy) * small * 1/(t**damping) * energy,
        'axel_center_z_06.rotation.z': Math.sin(1/t * 90.0 * energy) * small * 1/(t**damping) * energy,

        'eyelight_aimjoint_011.rotation.x': Math.sin(1/t * 100.0 * energy) * large * 1/(t**damping) * energy,
        'eyelight_aimjoint_011.rotation.y': Math.sin(1/t * 100.0 * energy) * small * 1/(t**damping) * energy,
        'eyelight_aimjoint_011.rotation.z': Math.sin(1/t * 80.0 * energy) * small * 1/(t**damping) * energy,

        'brightness': Math.pow(1.2, -(t**2)) * 50 * energy,
      };
    }
  };
}


export function createHeadNod() {
  let t = 1;
  return {
    update(dt, energy) {
      energy += .3;
      t += dt;
      return {
        'root.rotation.z': Math.sin(1/t * 40.0 * energy) * 10 * 1/t * energy,
        'axel_center_z_06.rotation.z': Math.sin(1/t * 50.0 * energy) * 20 * 1/t * energy,
      };
    }
  };
}


export function createHeadShake() {
  let t = 1;
  return {
    update(dt, energy) {
      energy += .3;
      t += dt;
      return {
        'root.rotation.y': Math.sin(1/t * 30.0 * energy) * 10 * 1/t * energy,
        'axel_center_y_07.rotation.y': Math.sin(1/t * 40.0 * energy) * 20 * 1/t * energy,
      };
    }
  };
}


export function createRollEye() {
  let t1 = 0;
  let t2 = -0.05;
  const DURATION   = 1;
  const EASE_IN    = 0.6;  // portion spent easing out to the right
  const EASE_OUT   = 0.1;  // portion spent easing back to center from left
  const ARC_START  = EASE_IN;
  const ARC_END    = 1 - EASE_OUT;
  const AMPLITUDE       = 20;  // degrees — eyelight
  const AMPLITUDE_AXEL  = 5;   // degrees — axel bones

  return {
    update(dt, energy) {
      if (t2 >= DURATION) return {};
      t1 += dt;
      t2 += dt;
      const p1 = Math.min(t1 / DURATION, 1);
      const p2 = Math.max(0, Math.min(t2 / DURATION, 1));

      let y1, z1;
      if (p1 < ARC_START) {
        const phase = p1 / EASE_IN;
        y1 = AMPLITUDE * Math.sin(phase * Math.PI / 2);
        z1 = 0;
      } else if (p1 < ARC_END) {
        const angle = ((p1 - ARC_START) / (ARC_END - ARC_START)) * Math.PI;
        y1 = AMPLITUDE * Math.cos(angle);
        z1 = AMPLITUDE * Math.sin(angle);
      } else {
        const phase = (p1 - ARC_END) / EASE_OUT;
        y1 = -AMPLITUDE * Math.cos(phase * Math.PI / 2);
        z1 = 0;
      }

      // For axel (delayed by 0.5s via t2 starting at -0.5)
      let y2, z2;
      if (p2 < ARC_START) {
        const phase = p2 / EASE_IN;
        y2 = AMPLITUDE_AXEL * Math.sin(phase * Math.PI / 2);
        z2 = 0;
      } else if (p2 < ARC_END) {
        const angle = ((p2 - ARC_START) / (ARC_END - ARC_START)) * Math.PI;
        y2 = AMPLITUDE_AXEL * Math.cos(angle);
        z2 = AMPLITUDE_AXEL * Math.sin(angle);
      } else {
        const phase = (p2 - ARC_END) / EASE_OUT;
        y2 = -AMPLITUDE_AXEL * Math.cos(phase * Math.PI / 2);
        z2 = 0;
      }

      return {
        'root.rotation.y': y1 * .5 * energy,
        'root.rotation.z': z1 * .5 * energy,

        'eyelight_aimjoint_011.rotation.y': y1 * energy,
        'eyelight_aimjoint_011.rotation.z': z1 * energy,

        'axel_center_y_07.rotation.y': y2 * energy,
        'axel_center_z_06.rotation.z': z2 * energy,
      };
    }
  };
}

export function createEyeFlicker() {
  let timer = 0;
  let flicker = 0;
  return {
    update(dt) {
      timer -= dt;
      if (timer <= 0) {
        flicker = (Math.random() - 0.5) * 2;
        timer = 0.05 + Math.random() * 0.15;
      }
      return {
          'brightness': flicker,
      };
    }
  };
}

export function createAmbientTalk() {
  let velocity = 0;
  let position = 0;
  const stiffness = 100;
  const damping = 20;
  const impulseStrength = 200;

  return {
    impulse() {
      velocity -= impulseStrength;
    },
    update(dt) {
      const force = -stiffness * position - damping * velocity;
      velocity += force * dt;
      position += velocity * dt;
      return { 'root.rotation.z': position };
    }
  };
}

export const GESTURE_REGISTRY = {
  none:       createNone,
  head_nod:   createHeadNod,
  head_shake: createHeadShake,
  roll_eye:   createRollEye,
  jitter:     createJitter,
};

export function createGesture(name) {
  return (GESTURE_REGISTRY[name] || GESTURE_REGISTRY.none)();
}
