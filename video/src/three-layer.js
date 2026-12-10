// ============================================================
// three-layer.js — aurora fbm shader · dust particles ·
// extruded metallic sparkle mark · bloom
// All motion reads from `state`, which the GSAP timeline tweens.
// ============================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// deterministic PRNG (mulberry32) — same frame 0 looks identical every run
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const state = {
  time: 0,
  aurora: 0,      // aurora intensity 0..1
  beams: 0,       // diagonal light beams 0..1
  dim: 1,         // global scene dimmer
  burst: 0,       // particle outward burst 0..1
  markScale: 0,
  markY: 1.15,
  markZ: 0,
  markSpin: 0,    // radians, timeline-driven (deterministic)
  markBob: 1,     // ambient bob amplitude multiplier
  camZ: 10.5,
  camX: 0,
  camRoll: 0,
  bloom: 0.4,
  exposure: 1.0,
};

export function createThreeLayer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, alpha: false, powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(1);
  renderer.setSize(1920, 1080, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;

  // ---------- background: aurora fullscreen shader ----------
  const bgScene = new THREE.Scene();
  const bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const auroraUniforms = {
    uTime: { value: 0 },
    uAurora: { value: 0 },
    uBeams: { value: 0 },
    uDim: { value: 1 },
  };
  const auroraMat = new THREE.ShaderMaterial({
    uniforms: auroraUniforms,
    depthWrite: false,
    depthTest: false,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec2 vUv;
      uniform float uTime, uAurora, uBeams, uDim;

      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = r * p * 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        p.x *= 1.7778;
        float t = uTime * 0.075;

        // domain-warped fbm — slow aurora curtains
        vec2 q = vec2(fbm(p * 1.15 + t), fbm(p * 1.15 - t * 0.72));
        float f = fbm(p * 1.55 + q * 1.35 + vec2(t * 0.55, -t * 0.33));

        vec3 ink   = vec3(0.012, 0.012, 0.018);
        vec3 blue  = vec3(0.045, 0.11, 0.52);
        vec3 violet= vec3(0.30, 0.17, 0.72);
        vec3 ember = vec3(1.0, 0.33, 0.10);

        vec3 col = ink;
        col = mix(col, blue, smoothstep(0.24, 0.78, f));
        col = mix(col, violet, smoothstep(0.58, 0.97, f) * 0.75);
        col = mix(col, ember, pow(smoothstep(0.72, 1.0, f), 2.0) * 0.6);

        // diagonal light beams, sweeping
        float beam = sin((p.x + p.y * 0.62) * 2.6 - uTime * 0.55);
        beam = smoothstep(0.25, 1.0, beam * 0.5 + 0.5);
        col += vec3(0.16, 0.30, 1.0) * beam * beam * 0.14 * uBeams;

        // center glow (behind the mark)
        float r2 = dot(p, p);
        col += vec3(0.10, 0.20, 0.75) * 0.18 * uBeams / (1.0 + r2 * 3.2);

        col *= uAurora;
        col *= uDim;
        col *= 1.0 - 0.42 * r2 * 0.55;      // vignette
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), auroraMat));

  // ---------- main scene ----------
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1920 / 1080, 0.1, 100);
  camera.position.set(0, 0, state.camZ);

  // environment for the metallic mark
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(3.5, 4.5, 6);
  scene.add(key);
  const rimBlue = new THREE.PointLight(0x2f6bff, 55, 0, 2);
  rimBlue.position.set(-5, 1.5, 3);
  scene.add(rimBlue);
  const rimWarm = new THREE.PointLight(0xff5a1f, 38, 0, 2);
  rimWarm.position.set(4, -3, 2);
  scene.add(rimWarm);

  // ---------- sparkle mark (extruded four-point star) ----------
  const shape = new THREE.Shape();
  shape.moveTo(0, 1);
  shape.bezierCurveTo(0.12, 0.35, 0.35, 0.12, 1, 0);
  shape.bezierCurveTo(0.35, -0.12, 0.12, -0.35, 0, -1);
  shape.bezierCurveTo(-0.12, -0.35, -0.35, -0.12, -1, 0);
  shape.bezierCurveTo(-0.35, 0.12, -0.12, 0.35, 0, 1);
  const markGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16, bevelEnabled: true, bevelThickness: 0.05,
    bevelSize: 0.045, bevelSegments: 4, curveSegments: 48,
  });
  markGeo.center();
  const markMat = new THREE.MeshPhysicalMaterial({
    color: 0x99A2B8, metalness: 0.92, roughness: 0.32,
    clearcoat: 1.0, clearcoatRoughness: 0.16, envMapIntensity: 0.6,
  });
  const MARK_BASE = 0.95;
  const mark = new THREE.Mesh(markGeo, markMat);
  mark.scale.setScalar(MARK_BASE);
  scene.add(mark);

  // ---------- dust particles ----------
  const COUNT = 700;
  const rand = mulberry32(20261209);
  const positions = new Float32Array(COUNT * 3);
  const seeds = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    positions[i * 3 + 0] = (rand() * 2 - 1) * 11;
    positions[i * 3 + 1] = (rand() * 2 - 1) * 6.5;
    positions[i * 3 + 2] = -1 - rand() * 9;
    seeds[i] = rand() * 100;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const pUniforms = {
    uTime: { value: 0 },
    uBurst: { value: 0 },
    uAurora: { value: 0 },
  };
  const pMat = new THREE.ShaderMaterial({
    uniforms: pUniforms,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute float aSeed;
      uniform float uTime, uBurst;
      varying float vTw;
      varying float vSeed;
      void main() {
        vSeed = aSeed;
        vec3 pos = position * (1.0 + uBurst * 0.45);
        pos.y += sin(uTime * 0.35 + aSeed) * 0.35;
        pos.x += cos(uTime * 0.22 + aSeed * 1.7) * 0.3;
        vTw = 0.55 + 0.45 * sin(uTime * (1.2 + fract(aSeed) * 1.8) + aSeed);
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = (26.0 * (0.5 + fract(aSeed * 0.37))) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform float uAurora;
      varying float vTw;
      varying float vSeed;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float m = smoothstep(0.5, 0.05, length(d));
        vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.85, 0.6), fract(vSeed * 0.61));
        gl_FragColor = vec4(tint, m * vTw * 0.75 * uAurora);
      }
    `,
  });
  scene.add(new THREE.Points(pGeo, pMat));

  // ---------- composer ----------
  const composer = new EffectComposer(renderer);
  const bgPass = new RenderPass(bgScene, bgCam);
  composer.addPass(bgPass);
  const mainPass = new RenderPass(scene, camera);
  mainPass.clear = false; // keep the aurora already drawn
  composer.addPass(mainPass);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1920, 1080), 0.4, 0.45, 0.95);
  composer.addPass(bloomPass);

  function apply(t) {
    state.time = t;
    auroraUniforms.uTime.value = t;
    auroraUniforms.uAurora.value = state.aurora;
    auroraUniforms.uBeams.value = state.beams;
    auroraUniforms.uDim.value = state.dim;
    pUniforms.uTime.value = t;
    pUniforms.uBurst.value = state.burst;
    pUniforms.uAurora.value = state.aurora;

    mark.position.set(0, state.markY + Math.sin(t * 1.25) * 0.055 * state.markBob, state.markZ);
    mark.rotation.z = state.markSpin;
    mark.rotation.y = Math.sin(t * 0.5) * 0.16 * state.markBob;
    mark.scale.setScalar(MARK_BASE * state.markScale);

    camera.position.set(state.camX, 0, state.camZ);
    camera.rotation.z = state.camRoll;
    camera.lookAt(0, 0, 0);
    camera.rotation.z = state.camRoll;

    bloomPass.strength = state.bloom;
    renderer.toneMappingExposure = state.exposure;

    composer.render();
  }

  return { apply, state, renderer };
}
