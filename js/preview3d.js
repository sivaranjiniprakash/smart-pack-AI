/**
 * Smart Pack AI – Interactive 3D Box Preview Module (Three.js + 2D Fallback)
 * Implements SRS Section 5.7 (FR-39 to FR-45), SEC-05, and Section 8.5.
 */

import { APP_CONFIG } from './config.js';

const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
const ORBIT_CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js';

/**
 * Check if the browser supports WebGL.
 */
function hasWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

/**
 * Choose readable text colour (dark or white) for a given hex background.
 */
function getContrastInk(hex) {
  const clean = String(hex || '#137A45').replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? '#14251D' : '#FFFFFF';
}

/**
 * Validate and resize an uploaded PNG/JPG logo to keep localStorage compact (SEC-05, FR-43).
 * Returns Promise<{ ok: boolean, dataUrl?: string, error?: string }>.
 */
export function processLogoFile(file) {
  return new Promise((resolve) => {
    if (!file) {
      resolve({ ok: false, error: 'Choose a PNG or JPG file up to 2 MB.' });
      return;
    }

    const allowedTypes = new Set(['image/png', 'image/jpeg']);
    if (!allowedTypes.has(file.type) || file.size > APP_CONFIG.maxLogoSizeBytes) {
      // Exact SRS Appendix A error E-04
      resolve({ ok: false, error: 'Choose a PNG or JPG file up to 2 MB.' });
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => resolve({ ok: false, error: 'Could not read the selected image file.' });
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve({ ok: false, error: 'The selected file is not a valid image.' });
      img.onload = () => {
        const maxSide = 480;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve({
          ok: true,
          dataUrl: canvas.toDataURL(outputType, 0.88),
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Draw a box face texture onto an offscreen canvas.
 */
function buildFaceCanvas({ bgColor, title, tagline, logoImg, isFront = false, isTop = false }) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Base colour
  ctx.fillStyle = bgColor || '#C8A57A';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle cardboard grain / panel border
  ctx.strokeStyle = 'rgba(20, 37, 29, 0.14)';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 492);

  const ink = getContrastInk(bgColor || '#C8A57A');

  // Top flap seam line for realistic RSC look
  if (isTop) {
    ctx.strokeStyle = 'rgba(20, 37, 29, 0.25)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 256);
    ctx.lineTo(512, 256);
    ctx.stroke();

    // Subtle packing tape strip
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(0, 224, 512, 64);
    return canvas;
  }

  if (isFront) {
    let cursorY = 165;

    if (logoImg) {
      const maxW = 190;
      const maxH = 150;
      const ratio = Math.min(maxW / logoImg.width, maxH / logoImg.height);
      const dw = logoImg.width * ratio;
      const dh = logoImg.height * ratio;
      ctx.drawImage(logoImg, (512 - dw) / 2, 70, dw, dh);
      cursorY = 70 + dh + 58;
    }

    const cleanTitle = String(title || '').trim().slice(0, 36);
    if (cleanTitle) {
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.font = 'bold 42px Poppins, Arial, sans-serif';
      ctx.fillText(cleanTitle, 256, cursorY, 430);
      cursorY += 46;
    }

    const cleanTag = String(tagline || '').trim().slice(0, 56);
    if (cleanTag) {
      ctx.fillStyle = ink;
      ctx.globalAlpha = 0.85;
      ctx.textAlign = 'center';
      ctx.font = '500 24px Inter, Arial, sans-serif';
      ctx.fillText(cleanTag, 256, cursorY, 420);
      ctx.globalAlpha = 1;
    }
  } else {
    // Side accent strip
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.12;
    ctx.fillRect(0, 410, 512, 102);
    ctx.globalAlpha = 1;
  }

  return canvas;
}

/**
 * Draw a clean 2D fallback preview when WebGL is unavailable (FR-45).
 */
function render2DFallback(container, state, reason = '') {
  container.textContent = '';

  const note = document.createElement('div');
  note.className = 'sp-notice-warning mb-2 small';
  note.textContent = reason || 'WebGL is unavailable on this device. Showing a 2D preview instead.';
  container.appendChild(note);

  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  canvas.style.width = '100%';
  canvas.style.height = 'auto';
  canvas.style.borderRadius = '12px';
  canvas.style.background = '#F5F9F7';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `2D packaging preview for ${state.title || 'box'}`);
  container.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#F5F9F7';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const box = state.box || { length: 24, width: 16, height: 12 };
  const maxDim = Math.max(box.length, box.width, box.height, 1);
  const scale = 210 / maxDim;
  const w = Math.max(80, box.length * scale);
  const h = Math.max(60, box.height * scale);
  const d = Math.max(30, box.width * scale * 0.45);
  const x = (canvas.width - w - d) / 2;
  const y = (canvas.height - h + d) / 2;

  // Front face
  ctx.fillStyle = state.color || '#137A45';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(20,37,29,0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);

  // Top face
  ctx.fillStyle = state.color || '#137A45';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + d, y - d);
  ctx.lineTo(x + w + d, y - d);
  ctx.lineTo(x + w, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fill();
  ctx.stroke();

  // Side face
  ctx.fillStyle = state.color || '#137A45';
  ctx.beginPath();
  ctx.moveTo(x + w, y);
  ctx.lineTo(x + w + d, y - d);
  ctx.lineTo(x + w + d, y + h - d);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fill();
  ctx.stroke();

  const ink = getContrastInk(state.color || '#137A45');
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px Poppins, Arial, sans-serif';
  ctx.fillText(String(state.title || 'Smart Pack Box').slice(0, 28), x + w / 2, y + h / 2 - 4, w - 20);
  if (state.tagline) {
    ctx.font = '14px Inter, Arial, sans-serif';
    ctx.fillText(String(state.tagline).slice(0, 38), x + w / 2, y + h / 2 + 20, w - 20);
  }

  return canvas;
}

/**
 * Create and manage an interactive Three.js 3D box preview controller.
 */
export function createPreviewController(container) {
  let state = {
    box: { length: 24, width: 16, height: 12 },
    color: '#C8A57A',
    title: 'Smart Pack AI',
    tagline: 'Protected & Eco-Friendly',
    logoDataUrl: null,
  };

  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let controls = null;
  let mesh = null;
  let edges = null;
  let fallbackCanvas = null;
  let isFallback = false;
  let resizeObserver = null;
  let animId = null;
  let ready = false;
  let logoImage = null;

  function loadLogoImage(dataUrl) {
    return new Promise((resolve) => {
      if (!dataUrl) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  function buildMaterials() {
    const frontCanvas = buildFaceCanvas({
      bgColor: state.color,
      title: state.title,
      tagline: state.tagline,
      logoImg: logoImage,
      isFront: true,
    });
    const sideCanvas = buildFaceCanvas({ bgColor: state.color });
    const topCanvas = buildFaceCanvas({ bgColor: state.color, isTop: true });

    const makeTex = (canvas) => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    };

    const frontMat = new THREE.MeshStandardMaterial({ map: makeTex(frontCanvas), roughness: 0.72, metalness: 0.04 });
    const sideMat = new THREE.MeshStandardMaterial({ map: makeTex(sideCanvas), roughness: 0.78, metalness: 0.03 });
    const topMat = new THREE.MeshStandardMaterial({ map: makeTex(topCanvas), roughness: 0.78, metalness: 0.03 });

    // Order: +X, -X, +Y (top), -Y (bottom), +Z (front), -Z (back)
    return [sideMat, sideMat, topMat, sideMat, frontMat, frontMat];
  }

  function disposeMeshMaterials() {
    if (!mesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      if (m.map) m.map.dispose();
      m.dispose();
    });
  }

  function rebuildBox() {
    if (isFallback || !ready || !scene) {
      if (isFallback) fallbackCanvas = render2DFallback(container, state);
      return;
    }

    const { length, width, height } = state.box;
    const maxDim = Math.max(length, width, height, 1);
    const norm = 3.0 / maxDim;
    const sx = Math.max(0.4, length * norm);
    const sy = Math.max(0.4, height * norm);
    const sz = Math.max(0.4, width * norm);

    if (mesh) {
      disposeMeshMaterials();
      mesh.geometry.dispose();
      scene.remove(mesh);
    }
    if (edges) {
      edges.geometry.dispose();
      edges.material.dispose();
      scene.remove(edges);
    }

    const geo = new THREE.BoxGeometry(sx, sy, sz);
    mesh = new THREE.Mesh(geo, buildMaterials());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    const edgeGeo = new THREE.EdgesGeometry(geo);
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x14251d, transparent: true, opacity: 0.28 });
    edges = new THREE.LineSegments(edgeGeo, edgeMat);
    scene.add(edges);
  }

  async function init() {
    if (ready || isFallback) return;

    if (!hasWebGL()) {
      isFallback = true;
      fallbackCanvas = render2DFallback(container, state, 'WebGL is not available on this device. Showing a 2D preview instead.');
      return;
    }

    try {
      const [threeMod, orbitMod] = await Promise.all([import(THREE_CDN), import(ORBIT_CDN)]);
      THREE = threeMod;
      const OrbitControls = orbitMod.OrbitControls;

      container.textContent = '';
      const width = Math.max(container.clientWidth || 560, 260);
      const height = 380;

      scene = new THREE.Scene();
      scene.background = new THREE.Color('#F5F9F7');

      camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
      camera.position.set(4.1, 3.0, 4.7);

      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.borderRadius = '12px';
      renderer.domElement.setAttribute('aria-label', 'Interactive 3D packaging box preview');
      container.appendChild(renderer.domElement);

      // Soft studio lighting
      const ambient = new THREE.AmbientLight(0xffffff, 0.85);
      scene.add(ambient);

      const keyLight = new THREE.DirectionalLight(0xffffff, 0.9);
      keyLight.position.set(6, 8, 6);
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight(0xd8f0e4, 0.45);
      fillLight.position.set(-5, 3, -4);
      scene.add(fillLight);

      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.minDistance = 2.4;
      controls.maxDistance = 12;

      ready = true;
      logoImage = await loadLogoImage(state.logoDataUrl);
      rebuildBox();

      const animate = () => {
        animId = requestAnimationFrame(animate);
        controls.update();
        renderer.render(scene, camera);
      };
      animate();

      resizeObserver = new ResizeObserver(() => {
        if (!renderer || !camera) return;
        const w = Math.max(container.clientWidth || 560, 260);
        camera.aspect = w / height;
        camera.updateProjectionMatrix();
        renderer.setSize(w, height);
      });
      resizeObserver.observe(container);
    } catch (err) {
      isFallback = true;
      fallbackCanvas = render2DFallback(
        container,
        state,
        'Could not load the 3D WebGL engine (check your internet connection). Showing a 2D preview instead.'
      );
    }
  }

  async function update(partial = {}) {
    const logoChanged = Object.prototype.hasOwnProperty.call(partial, 'logoDataUrl') && partial.logoDataUrl !== state.logoDataUrl;
    state = { ...state, ...partial };
    if (logoChanged) {
      logoImage = await loadLogoImage(state.logoDataUrl);
    }
    if (ready || isFallback) {
      rebuildBox();
    }
  }

  function rotateBy(radiansY) {
    if (!camera || !controls) return;
    const offset = camera.position.clone().sub(controls.target);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), radiansY);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  }

  function zoomBy(factor) {
    if (!camera || !controls) return;
    const offset = camera.position.clone().sub(controls.target);
    offset.multiplyScalar(factor);
    const len = offset.length();
    if (len >= 2.4 && len <= 12) {
      camera.position.copy(controls.target).add(offset);
      controls.update();
    }
  }

  function resetView() {
    if (!camera || !controls) return;
    camera.position.set(4.1, 3.0, 4.7);
    controls.target.set(0, 0, 0);
    controls.update();
  }

  function capturePngDataUrl() {
    if (ready && renderer && scene && camera) {
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/png');
    }
    if (fallbackCanvas) {
      return fallbackCanvas.toDataURL('image/png');
    }
    return null;
  }

  function dispose() {
    if (animId) cancelAnimationFrame(animId);
    resizeObserver?.disconnect();
    disposeMeshMaterials();
    renderer?.dispose();
  }

  return { init, update, rotateBy, zoomBy, resetView, capturePngDataUrl, dispose };
}
