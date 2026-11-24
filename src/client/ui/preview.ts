// Live try-on preview for Bessie's wardrobe: a small turntable of Bessie, wearing whatever coat and style
// are being looked at. One renderer for the whole session; its canvas is moved into the wardrobe card each
// time the card is drawn, and the loop stops by itself once the canvas leaves the page.
import * as THREE from 'three';
import type { StyleId } from '../../shared/shop';
import { modelCopy } from '../actors/assets';
import { dressCow, makeCow, type CowLook } from '../actors/models';

export type Preview = {
  /** Show Bessie in this coat and style (rebuilds her only when something changed). */
  show: (look: CowLook, style: StyleId | null) => void;
  /** Put the canvas into `host` and start spinning. */
  mount: (host: HTMLElement) => void;
};

let preview: Preview | null = null;

export function getPreview(): Preview {
  if (!preview) preview = createPreview();
  return preview;
}

const FACE = 0.5; // resting turn: three-quarter view, face towards the camera

function createPreview(): Preview {
  const canvas = document.createElement('canvas');
  canvas.className = 'try-on-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  // A sunny shop window, not the night farm: warm key light, soft sky fill, a cool rim from behind.
  scene.add(new THREE.HemisphereLight(0xfff3dc, 0x6b5a44, 1.7));
  const key = new THREE.DirectionalLight(0xfff0d8, 2.4);
  key.position.set(2, 3, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbcd4ff, 1.2);
  rim.position.set(-2, 2, -3);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  // Far enough back that hats, antennae and crowns stay in frame.
  camera.position.set(0, 1.2, 3.3);
  camera.lookAt(0, 0.74, 0);

  // She stands on one grass block, like a figure on a plinth.
  const turntable = new THREE.Group();
  scene.add(turntable);
  const plinth = modelCopy('tile');
  if (plinth) {
    plinth.scale.setScalar(1.15);
    turntable.add(plinth);
  }
  let cow: THREE.Group | null = null;
  let shownKey = '';

  // Turn: drifts gently around the three-quarter view; drag to spin her yourself.
  let angle = FACE;
  let drag: { x: number; angle: number } | null = null;
  let lastTouch = 0;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, angle };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    angle = drag.angle + (e.clientX - drag.x) * 0.018;
  });
  const release = () => {
    drag = null;
    lastTouch = performance.now();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  let running = false;
  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  };
  const frame = (t: number) => {
    if (!canvas.isConnected) {
      running = false; // the card closed: sleep until the next mount
      return;
    }
    resize();
    const idle = !drag && t - lastTouch > 1500;
    if (idle) {
      // ease back towards the resting view while swaying a little either side of it
      const target = FACE + Math.sin(t / 1600) * 0.7;
      angle += (target - angle) * 0.03;
    }
    turntable.rotation.y = angle;
    if (cow) cow.position.y = 0.11 + Math.max(0, Math.sin(t / 260)) * 0.012; // tiny idle bob
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };

  return {
    show(look, style) {
      const k = `${look.body}|${look.spots}|${look.snout}|${style ?? ''}`;
      if (k === shownKey) return;
      shownKey = k;
      if (cow) turntable.remove(cow);
      cow = makeCow(look);
      if (style) dressCow(cow, style);
      cow.scale.setScalar(1.3);
      cow.position.y = 0.11;
      turntable.add(cow);
    },
    mount(host) {
      host.appendChild(canvas);
      if (!running) {
        running = true;
        requestAnimationFrame(frame);
      }
    },
  };
}
