import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

const _obj = new THREE.Object3D();
const _color = new THREE.Color();

let _cachedAmbientSoftwareGl: boolean | null = null;
function detectSoftwareGl(): boolean {
  if (_cachedAmbientSoftwareGl !== null) return _cachedAmbientSoftwareGl;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) {
      _cachedAmbientSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    _cachedAmbientSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return _cachedAmbientSoftwareGl;
  } catch {
    _cachedAmbientSoftwareGl = true;
    return true;
  }
}

interface AmbientBackdropProps {
  paused?: boolean;
}

/**
 * Lightweight full-site Three.js 3D atmospheric depth backdrop.
 * Smooth on mobile GPUs and paced safely on software WebGL.
 */
export const AmbientBackdrop: React.FC<AmbientBackdropProps> = ({ paused = false }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(paused);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const isMobile = window.innerWidth < 768;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && !isMobile,
        alpha: true,
        powerPreference: 'low-power',
      });
    } catch {
      return; // Graceful CSS gradient fallback if WebGL is unavailable
    }

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x06070b, 0.048);

    const width = Math.max(window.innerWidth, 320);
    const height = Math.max(window.innerHeight, 320);
    const camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 60);
    camera.position.set(0, 0, 14);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.75)
    );
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    container.appendChild(renderer.domElement);

    // Subtle cool-warm directional depth lighting
    const hemi = new THREE.HemisphereLight(0x88bfff, 0x0b1020, 0.85);
    const key = new THREE.DirectionalLight(0xdcebff, 1.35);
    key.position.set(6, 7, 8);
    const rim = new THREE.DirectionalLight(0x3b82f6, 1.45);
    rim.position.set(-7, -3, -4);
    scene.add(hemi, key, rim);

    // Single InstancedMesh of floating 3D translucent crystal facets
    const shardCount = isMobile ? 22 : 38;
    const shardGeo = new THREE.OctahedronGeometry(0.45, 0);
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0xaad0ff,
      emissive: 0x102a66,
      emissiveIntensity: 0.35,
      metalness: 0.55,
      roughness: 0.25,
      transparent: true,
      opacity: 0.26,
    });
    const shards = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
    shards.frustumCulled = false;

    const shardData = new Float32Array(shardCount * 6); // x, y, z, scale, speed, phase
    for (let i = 0; i < shardCount; i++) {
      const spreadX = isMobile ? 14 : 24;
      const spreadY = isMobile ? 16 : 14;
      const px = ((i * 73) % 100) / 100 * spreadX - spreadX / 2;
      const py = ((i * 41) % 100) / 100 * spreadY - spreadY / 2;
      const pz = -((i * 29) % 100) / 100 * 14 - 1.5;
      const sc = 0.45 + ((i * 17) % 10) * 0.14;
      const spd = 0.18 + ((i * 13) % 10) * 0.032;
      const ph = i * 1.17;
      shardData[i * 6] = px;
      shardData[i * 6 + 1] = py;
      shardData[i * 6 + 2] = pz;
      shardData[i * 6 + 3] = sc;
      shardData[i * 6 + 4] = spd;
      shardData[i * 6 + 5] = ph;
      _color.setHSL(0.58 + (i % 5) * 0.015, 0.72, 0.62 + (i % 3) * 0.08);
      shards.setColorAt(i, _color);
    }
    if (shards.instanceColor) shards.instanceColor.needsUpdate = true;
    scene.add(shards);

    // Two delicate background orbital rings giving deep 3D perspective
    const ringGeoA = new THREE.TorusGeometry(6.8, 0.028, 10, 88);
    const ringGeoB = new THREE.TorusGeometry(9.6, 0.022, 10, 100);
    const ringMatA = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.14,
    });
    const ringMatB = new THREE.MeshBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.08,
    });
    const ringA = new THREE.Mesh(ringGeoA, ringMatA);
    ringA.position.set(1.2, 0.4, -5.5);
    ringA.rotation.set(Math.PI * 0.34, 0.25, 0.18);
    const ringB = new THREE.Mesh(ringGeoB, ringMatB);
    ringB.position.set(-1.8, -0.8, -8.5);
    ringB.rotation.set(Math.PI * 0.42, -0.35, -0.22);
    scene.add(ringA, ringB);

    // Pointer + scroll 3D parallax (smooth & mobile-safe)
    let pointerX = 0;
    let pointerY = 0;
    let scrollNorm = 0;

    const onPointerMove = (e: PointerEvent) => {
      if (isMobile) return;
      pointerX = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      pointerY = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
    };
    const onScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scrollNorm = Math.max(0, Math.min(1, window.scrollY / maxScroll));
    };
    const onResize = () => {
      if (!renderer) return;
      const w = Math.max(window.innerWidth, 320);
      const h = Math.max(window.innerHeight, 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    let disposed = false;
    let frameId = 0;
    let prev = performance.now();
    const start = prev;

    function afterDraw(cb: () => void) {
      if (!renderer) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl.isContextLost?.()) return;
      const sync =
        typeof gl.fenceSync === 'function'
          ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
          : null;
      if (!sync) {
        frameId = window.setTimeout(cb, 110);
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
          frameId = window.setTimeout(poll, 8);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 110);
        }
      };
      frameId = window.setTimeout(poll, 8);
    }

    let lastDraw = 0;
    let renderedInitial = false;

    const tick = (now: number) => {
      if (disposed || !renderer) return;

      // Render at least once on mount; skip continuous GPU redraws when paused (e.g. AI Video) or tab hidden
      if (renderedInitial && (pausedRef.current || document.hidden)) {
        prev = now;
        frameId = window.setTimeout(() => tick(performance.now()), 250);
        return;
      }

      if (!isSoftwareGl && renderedInitial && now - lastDraw < 32) {
        frameId = requestAnimationFrame(tick);
        return;
      }
      lastDraw = now;

      const dt = Math.max(0, Math.min((now - prev) / 1000, 0.05));
      prev = now;
      const elapsed = Math.max(0, (now - start) / 1000);

      // Gentle 3D camera sway reacting to pointer & scroll
      camera.position.x = THREE.MathUtils.damp(camera.position.x, pointerX * 0.85, 2.2, dt);
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        -pointerY * 0.55 - scrollNorm * 1.4,
        2.2,
        dt
      );
      camera.lookAt(0, -scrollNorm * 0.8, -4);

      ringA.rotation.z = 0.18 + elapsed * 0.045;
      ringB.rotation.z = -0.22 - elapsed * 0.032;

      for (let i = 0; i < shardCount; i++) {
        const bx = shardData[i * 6];
        const by = shardData[i * 6 + 1];
        const bz = shardData[i * 6 + 2];
        const sc = shardData[i * 6 + 3];
        const spd = shardData[i * 6 + 4];
        const ph = shardData[i * 6 + 5];

        _obj.position.set(
          bx + Math.sin(elapsed * spd + ph) * 0.45,
          by + Math.cos(elapsed * spd * 0.8 + ph) * 0.38,
          bz + Math.sin(elapsed * spd * 0.6 + ph) * 0.25
        );
        _obj.rotation.set(elapsed * spd * 0.7 + ph, elapsed * spd * 0.55, ph);
        _obj.scale.setScalar(sc);
        _obj.updateMatrix();
        shards.setMatrixAt(i, _obj.matrix);
      }
      shards.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);
      renderedInitial = true;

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
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      renderer?.domElement.removeEventListener('webglcontextlost', onContextLost);
      shardGeo.dispose();
      shardMat.dispose();
      ringGeoA.dispose();
      ringGeoB.dispose();
      ringMatA.dispose();
      ringMatB.dispose();
      renderer?.dispose();
      if (renderer?.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none no-print"
      aria-hidden="true"
    >
      {/* Base obsidian radial canvas */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 85% 65% at 50% 0%, #101729 0%, #080b13 48%, #05060a 100%)',
        }}
      />

      {/* Ambient soft sapphire glow */}
      <div
        className="ambient-orb-a absolute -top-44 -left-32 w-[620px] h-[620px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(58, 114, 214, 0.22) 0%, rgba(36, 68, 140, 0.06) 48%, transparent 72%)',
          filter: 'blur(72px)',
        }}
      />
      <div
        className="ambient-orb-b absolute top-1/4 -right-48 w-[580px] h-[580px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(132, 174, 232, 0.14) 0%, rgba(72, 108, 168, 0.05) 52%, transparent 76%)',
          filter: 'blur(82px)',
        }}
      />

      {/* Full-site Three.js 3D depth canvas */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Crisp top refraction edge */}
      <div
        className="absolute top-0 inset-x-0 h-px"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.14) 30%, rgba(180,210,255,0.24) 50%, rgba(255,255,255,0.14) 70%, transparent 100%)',
        }}
      />
    </div>
  );
};
