import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

interface InkflowLogo3DProps {
  /** Compact inline emblem mode (home page) vs full-screen cinematic intro */
  variant?: 'hero' | 'intro';
  /** Optional className for sizing container */
  className?: string;
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _tempObj = new THREE.Object3D();
const _tempColor = new THREE.Color();
const _tempVec = new THREE.Vector3();

let _cachedIsSoftwareGl: boolean | null = null;
function detectSoftwareGl(): boolean {
  if (_cachedIsSoftwareGl !== null) return _cachedIsSoftwareGl;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) {
      _cachedIsSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    _cachedIsSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return _cachedIsSoftwareGl;
  } catch {
    _cachedIsSoftwareGl = true;
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.04,
      size / 2,
      size / 2,
      size * 0.48
    );
    grad.addColorStop(0, 'rgba(30, 82, 180, 0.42)');
    grad.addColorStop(0.42, 'rgba(8, 12, 24, 0.34)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBrushedMetalMap(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d4d8e2';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const shade = 192 + Math.floor(Math.sin(y * 1.7) * 14 + ((y * 37) % 19) - 9);
      ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 6})`;
      ctx.fillRect(0, y, size, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  return tex;
}

/**
 * Builds a composite 3D Inkflow emblem (fountain nib, collar, ink core,
 * sweeping calligraphic ink ribbon, suspended droplet, silver orbit ring,
 * and micro ink bead cluster).
 */
function buildInkflowEmblem(
  maxAniso: number,
  isSoftwareGl: boolean
): {
  root: THREE.Group;
  orbitGroup: THREE.Group;
  droplet: THREE.Mesh;
  ribbonCurve: THREE.CatmullRomCurve3;
  beads: THREE.InstancedMesh;
  beadOffsets: Float32Array;
  disposables: Array<{ dispose: () => void }>;
} {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();

  const brushedMap = createBrushedMetalMap();
  brushedMap.anisotropy = maxAniso;
  disposables.push(brushedMap);

  // Materials with varied PBR roughness / metalness
  const nibMetalMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6eaf4,
    map: brushedMap,
    metalness: 0.94,
    roughness: 0.2,
    clearcoat: 0.4,
    clearcoatRoughness: 0.18,
  });

  const goldTrimMat = new THREE.MeshPhysicalMaterial({
    color: 0xe0bd78,
    metalness: 0.95,
    roughness: 0.22,
    clearcoat: 0.35,
    clearcoatRoughness: 0.2,
  });

  const collarMat = new THREE.MeshStandardMaterial({
    color: 0x1a1f2c,
    metalness: 0.42,
    roughness: 0.62,
  });

  const cobaltInkMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d4fd8,
    emissive: 0x0b267a,
    emissiveIntensity: 0.45,
    metalness: 0.12,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 1.0,
  });

  const coreGemMat = new THREE.MeshPhysicalMaterial({
    color: 0x62b8ff,
    emissive: 0x1d68e8,
    emissiveIntensity: 0.72,
    metalness: 0.08,
    roughness: 0.08,
    transmission: isSoftwareGl ? 0 : 0.65,
    transparent: true,
    opacity: isSoftwareGl ? 0.85 : 1.0,
    ior: 1.62,
    thickness: 0.45,
    clearcoat: 1.0,
  });

  const silverRingMat = new THREE.MeshStandardMaterial({
    color: 0xb9d2f5,
    metalness: 0.92,
    roughness: 0.28,
  });

  const beadMat = new THREE.MeshStandardMaterial({
    color: 0x7ac7ff,
    emissive: 0x2563eb,
    emissiveIntensity: 0.5,
    metalness: 0.35,
    roughness: 0.18,
  });

  disposables.push(nibMetalMat, goldTrimMat, collarMat, cobaltInkMat, coreGemMat, silverRingMat, beadMat);

  // 1. Primary Silhouette: Beveled Fountain Pen Nib with breather hole
  const nibShape = new THREE.Shape();
  nibShape.moveTo(0, -1.55); // sharp nib tip pointing downward
  nibShape.bezierCurveTo(0.18, -1.05, 0.72, -0.35, 0.78, 0.18); // right wing shoulder
  nibShape.bezierCurveTo(0.82, 0.58, 0.58, 0.98, 0.46, 1.24); // upper right taper
  nibShape.lineTo(-0.46, 1.24); // base edge
  nibShape.bezierCurveTo(-0.58, 0.98, -0.82, 0.58, -0.78, 0.18); // upper left taper
  nibShape.bezierCurveTo(-0.72, -0.35, -0.18, -1.05, 0, -1.55); // left wing back to tip

  const breatherHole = new THREE.Path();
  breatherHole.absarc(0, 0.16, 0.17, 0, Math.PI * 2, true);
  nibShape.holes.push(breatherHole);

  const nibGeo = new THREE.ExtrudeGeometry(nibShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.045,
    bevelSegments: 4,
    curveSegments: 28,
  });
  nibGeo.center();
  const nibMesh = new THREE.Mesh(nibGeo, nibMetalMat);
  nibMesh.position.set(0, 0.14, 0);
  nibMesh.castShadow = !isSoftwareGl;
  nibMesh.receiveShadow = !isSoftwareGl;
  root.add(nibMesh);
  disposables.push(nibGeo);

  // 2. Central Gold Inlay Slit running from breather hole to tip
  const slitGeo = new THREE.BoxGeometry(0.036, 1.38, 0.255);
  const slitMesh = new THREE.Mesh(slitGeo, goldTrimMat);
  slitMesh.position.set(0, -0.56, 0);
  root.add(slitMesh);
  disposables.push(slitGeo);

  // 3. Raised Gold Shoulder Frame Accent
  const accentCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.62, 0.2, 0.125),
    new THREE.Vector3(-0.36, 0.85, 0.13),
    new THREE.Vector3(0, 0.96, 0.13),
    new THREE.Vector3(0.36, 0.85, 0.13),
    new THREE.Vector3(0.62, 0.2, 0.125),
  ]);
  const accentGeo = new THREE.TubeGeometry(accentCurve, 28, 0.026, 10, false);
  const accentFront = new THREE.Mesh(accentGeo, goldTrimMat);
  const accentBack = new THREE.Mesh(accentGeo, goldTrimMat);
  accentBack.position.z = -0.255;
  root.add(accentFront, accentBack);
  disposables.push(accentGeo);

  // 4. Luminous Cobalt Core Jewel inside breather hole
  const gemGeo = new THREE.OctahedronGeometry(0.19, 2);
  const gemMesh = new THREE.Mesh(gemGeo, coreGemMat);
  gemMesh.position.set(0, 0.28, 0);
  gemMesh.scale.set(1, 1, 0.85);
  root.add(gemMesh);
  disposables.push(gemGeo);

  // 5. Stepped Lathe Collar (dark matte grip base)
  const collarPoints = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.52, 0.0),
    new THREE.Vector2(0.56, 0.08),
    new THREE.Vector2(0.52, 0.34),
    new THREE.Vector2(0.46, 0.56),
    new THREE.Vector2(0.38, 0.72),
    new THREE.Vector2(0.0, 0.72),
  ];
  const collarGeo = new THREE.LatheGeometry(collarPoints, 32);
  const collarMesh = new THREE.Mesh(collarGeo, collarMat);
  collarMesh.position.set(0, 1.38, 0);
  collarMesh.castShadow = !isSoftwareGl;
  collarMesh.receiveShadow = !isSoftwareGl;
  root.add(collarMesh);
  disposables.push(collarGeo);

  // 6. Dual Gold Bezel Rings around Collar
  const ringGeo = new THREE.TorusGeometry(0.54, 0.036, 14, 42);
  const ringLower = new THREE.Mesh(ringGeo, goldTrimMat);
  ringLower.rotation.x = Math.PI / 2;
  ringLower.position.set(0, 1.44, 0);
  const ringUpper = new THREE.Mesh(ringGeo, goldTrimMat);
  ringUpper.rotation.x = Math.PI / 2;
  ringUpper.scale.setScalar(0.86);
  ringUpper.position.set(0, 1.94, 0);
  root.add(ringLower, ringUpper);
  disposables.push(ringGeo);

  // 7. Suspended Teardrop Liquid Ink Droplet below nib tip
  const dropPoints = [
    new THREE.Vector2(0.0, -0.34),
    new THREE.Vector2(0.11, -0.31),
    new THREE.Vector2(0.19, -0.18),
    new THREE.Vector2(0.16, 0.0),
    new THREE.Vector2(0.07, 0.16),
    new THREE.Vector2(0.0, 0.28),
  ];
  const dropGeo = new THREE.LatheGeometry(dropPoints, 28);
  const droplet = new THREE.Mesh(dropGeo, cobaltInkMat);
  droplet.position.set(0, -1.56, 0);
  droplet.castShadow = !isSoftwareGl;
  root.add(droplet);
  disposables.push(dropGeo);

  // 8. Orbit Group: Calligraphic Liquid Ink Ribbon + Satin Chrome Halo + Beads
  const orbitGroup = new THREE.Group();
  root.add(orbitGroup);

  const ribbonPoints: THREE.Vector3[] = [];
  const totalPts = 48;
  for (let i = 0; i < totalPts; i++) {
    const t = (i / totalPts) * Math.PI * 2;
    const rx = Math.cos(t) * 1.92;
    const rz = Math.sin(t) * 1.15;
    const ry = Math.sin(t * 2) * 0.56 - 0.15;
    ribbonPoints.push(new THREE.Vector3(rx, ry, rz));
  }
  const ribbonCurve = new THREE.CatmullRomCurve3(ribbonPoints, true, 'catmullrom', 0.5);
  const ribbonGeo = new THREE.TubeGeometry(ribbonCurve, 96, 0.072, 14, true);
  const ribbonMesh = new THREE.Mesh(ribbonGeo, cobaltInkMat);
  ribbonMesh.castShadow = !isSoftwareGl;
  orbitGroup.add(ribbonMesh);
  disposables.push(ribbonGeo);

  // Inclined satin chrome precision halo ring
  const haloGeo = new THREE.TorusGeometry(2.12, 0.022, 12, 72);
  const haloMesh = new THREE.Mesh(haloGeo, silverRingMat);
  haloMesh.rotation.set(Math.PI * 0.42, -Math.PI * 0.18, 0.15);
  orbitGroup.add(haloMesh);
  disposables.push(haloGeo);

  // Instanced ink shimmer beads drifting along the ribbon curve
  const beadCount = 26;
  const beadGeo = new THREE.SphereGeometry(0.055, 10, 10);
  const beads = new THREE.InstancedMesh(beadGeo, beadMat, beadCount);
  beads.frustumCulled = false;
  const beadOffsets = new Float32Array(beadCount * 3); // [tOffset, radialScale, yOffset]
  for (let i = 0; i < beadCount; i++) {
    beadOffsets[i * 3] = i / beadCount;
    beadOffsets[i * 3 + 1] = 0.65 + ((i * 19) % 10) * 0.07; // ± variation
    beadOffsets[i * 3 + 2] = Math.sin(i * 2.1) * 0.22;
    _tempColor.setHSL(0.57 + ((i * 7) % 10) * 0.008, 0.85, 0.66 + (i % 3) * 0.07);
    beads.setColorAt(i, _tempColor);
  }
  if (beads.instanceColor) beads.instanceColor.needsUpdate = true;
  orbitGroup.add(beads);
  disposables.push(beadGeo);

  return {
    root,
    orbitGroup,
    droplet,
    ribbonCurve,
    beads,
    beadOffsets,
    disposables,
  };
}

export const InkflowLogo3D: React.FC<InkflowLogo3DProps> = ({
  variant = 'hero',
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const variantRef = useRef(variant);
  variantRef.current = variant;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(container.clientWidth, 120);
    const height = Math.max(container.clientHeight, 120);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x06070b, 0.052);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);
    const baseZ = variantRef.current === 'intro' ? 7.6 : 6.5;
    camera.position.set(0, 0.25, variantRef.current === 'intro' ? 11.2 : 8.2);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    container.appendChild(renderer.domElement);

    // Mandatory studio environment reflection map
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Balanced warm/cool 3-point studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0x9acbff, 0x0d1324, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff0db, 2.35);
    keyLight.position.set(4.5, 5.5, 5.0);
    keyLight.castShadow = !isSoftwareGl;
    if (keyLight.castShadow) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -4;
      keyLight.shadow.camera.right = 4;
      keyLight.shadow.camera.top = 4;
      keyLight.shadow.camera.bottom = -4;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x63b3ff, 2.1);
    rimLight.position.set(-4.8, 2.4, -3.6);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xa5bfff, 0.72);
    fillLight.position.set(-3.2, -1.8, 3.8);
    scene.add(fillLight);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xeef6ff, 4.5, 5, 2.5);
      softbox.position.set(0, 4.2, 2.2);
      softbox.lookAt(0, 0, 0);
      scene.add(softbox);
    }

    // Contact grounding shadow plane beneath emblem
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(4.8, 4.8);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -2.28;
    scene.add(shadowPlane);

    // Build the 3D Inkflow emblem
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const emblem = buildInkflowEmblem(maxAniso, isSoftwareGl);
    emblem.root.position.set(0, 0.06, 0);
    emblem.root.rotation.set(0.14, variantRef.current === 'intro' ? -Math.PI * 1.15 : -0.35, -0.18);
    emblem.root.scale.setScalar(variantRef.current === 'intro' ? 0.58 : 0.85);
    scene.add(emblem.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Interactive pointer parallax
    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      pointerX = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      pointerY = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    // Resize observer
    const onResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 120);
      const h = Math.max(container.clientHeight, 120);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    // Animation loop with software WebGL fence pacing
    let disposed = false;
    let frameId = 0;
    let prevTime = performance.now();
    const startTime = prevTime;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl.isContextLost?.()) return;
      const sync = typeof gl.fenceSync === 'function'
        ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        : null;
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed || gl.isContextLost?.()) {
          try {
            gl.deleteSync(sync);
          } catch {
            // ignore lost context
          }
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const updateBeads = (elapsed: number) => {
      const count = emblem.beads.count;
      for (let i = 0; i < count; i++) {
        const baseT = emblem.beadOffsets[i * 3];
        const scale = emblem.beadOffsets[i * 3 + 1];
        const yOff = emblem.beadOffsets[i * 3 + 2];
        const rawT = (baseT + elapsed * 0.085) % 1;
        const t = THREE.MathUtils.clamp(rawT < 0 ? rawT + 1 : rawT, 0, 0.9999);
        emblem.ribbonCurve.getPointAt(t, _tempVec);
        const radial = 1.07 + Math.sin(elapsed * 1.4 + i) * 0.04;
        _tempObj.position.set(_tempVec.x * radial, _tempVec.y + yOff * 0.55, _tempVec.z * radial);
        const pulse = scale * (0.85 + Math.sin(elapsed * 2.2 + i * 1.3) * 0.2);
        _tempObj.scale.setScalar(pulse);
        _tempObj.updateMatrix();
        emblem.beads.setMatrixAt(i, _tempObj.matrix);
      }
      emblem.beads.instanceMatrix.needsUpdate = true;
    };

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.max(0, Math.min((now - prevTime) / 1000, 0.05));
      prevTime = now;
      const elapsed = Math.max(0, (now - startTime) / 1000);

      // Damped camera arrival
      const targetZ = variantRef.current === 'intro' ? baseZ : baseZ + Math.sin(elapsed * 0.35) * 0.12;
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 2.8, dt);
      camera.position.x = THREE.MathUtils.damp(camera.position.x, pointerX * 0.35, 3.0, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, 0.22 - pointerY * 0.22, 3.0, dt);
      camera.lookAt(0, 0.02, 0);

      // Smooth emblem arrival + gentle hover & interactive sway
      const targetScale = variantRef.current === 'intro' ? 1.02 : 0.96;
      const nextScale = THREE.MathUtils.damp(emblem.root.scale.x, targetScale, 3.2, dt);
      emblem.root.scale.setScalar(nextScale);

      const floatY = Math.sin(elapsed * 1.45) * 0.12 + 0.08;
      emblem.root.position.y = floatY;

      const spinSpeed = variantRef.current === 'intro' ? 0.62 : 0.36;
      const targetRotY = elapsed * spinSpeed + pointerX * 0.4;
      const targetRotX = 0.1 + pointerY * 0.22;
      emblem.root.rotation.y = THREE.MathUtils.damp(emblem.root.rotation.y, targetRotY, 3.8, dt);
      emblem.root.rotation.x = THREE.MathUtils.damp(emblem.root.rotation.x, targetRotX, 4.0, dt);
      emblem.root.rotation.z = Math.sin(elapsed * 0.7) * 0.06 - 0.14;

      // Counter-orbit the liquid ink ribbon & suspended droplet pulse
      emblem.orbitGroup.rotation.y = -elapsed * 0.28;
      emblem.orbitGroup.rotation.z = Math.sin(elapsed * 0.55) * 0.09;
      emblem.droplet.position.y = -1.58 + Math.sin(elapsed * 2.1) * 0.07;
      shadowPlane.scale.setScalar(0.95 - floatY * 0.35);

      updateBeads(elapsed);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(() => tick(performance.now()));
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(() => tick(performance.now()));
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      resizeObserver.disconnect();
      emblem.disposables.forEach((d) => d.dispose());
      shadowTex.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className={`relative w-full h-full select-none pointer-events-none ${className}`}
      aria-hidden="true"
    />
  );
};
