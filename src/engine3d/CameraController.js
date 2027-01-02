/**
 * CameraController v3.0 — World-Class Map Camera & Unified Gesture System (Phase 1)
 *
 * Interaction Model:
 * - Desktop:
 *   * Left mouse drag: Ground-plane Map Pan (MOUSE.PAN)
 *   * Right mouse drag: Smooth Orbit Rotation (MOUSE.ROTATE)
 *   * Middle mouse drag: Configurable Pan (default) or Dolly Zoom
 *   * Shift + Left drag: Dedicated Camera Pitch / Tilt control
 *   * Mouse wheel: Analytical cursor-anchored zoom (world point under cursor stays locked)
 *   * Double-click: Handled with Map3DEngine for smooth focus
 * - Mobile:
 *   * 1-finger drag: Smooth Map Pan
 *   * 2-finger gesture: Pinch-zoom anchored to midpoint + 2-finger twist rotation + vertical tilt
 * - 8 Verified Camera Modes:
 *   1. 'overview'
 *   2. 'top-down' (alias 'top')
 *   3. 'isometric'
 *   4. 'free-orbit' (alias 'perspective')
 *   5. 'destination-focus' (alias 'closeup')
 *   6. 'route-overview'
 *   7. 'first-person'
 *   8. 'guided-tour' (alias 'tour')
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

export const CAMERA_MODES = [
  'overview',
  'top-down',
  'isometric',
  'free-orbit',
  'destination-focus',
  'route-overview',
  'first-person',
  'guided-tour',
  'exploded',
  // v2 compatibility aliases
  'top',
  'perspective',
  'closeup',
  'tour',
];

const CANONICAL_MODE = {
  top: 'top-down',
  perspective: 'free-orbit',
  closeup: 'destination-focus',
  tour: 'guided-tour',
};

export class CameraController {
  constructor({
    camera,
    canvas,
    data,
    scheduler,
    tracker,
    onModeChange,
    onTourUpdate,
    middleMouseMode = 'pan',
    middleMouseAction = null,
  }) {
    this.camera = camera;
    this.canvas = canvas;
    this.data = data;
    this.scheduler = scheduler;
    this.tracker = tracker;
    this.onModeChange = onModeChange;
    this.onTourUpdate = onTourUpdate;
    this.middleMouseMode = (middleMouseAction || middleMouseMode) === 'dolly' ? 'dolly' : 'pan';

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.14;
    this.controls.rotateSpeed = 0.78;
    this.controls.panSpeed = 1.0;
    this.controls.enableZoom = false; // Handled analytically for exact cursor-locked zoom!
    this.controls.screenSpacePanning = false; // True horizontal floor-plane panning!
    this.controls.maxPolarAngle = Math.PI * 0.455;
    this.controls.minPolarAngle = 0.025;

    // Map-first mouse & touch bindings (matching Google/Apple Maps & Reference!)
    // Middle-button dolly is handled explicitly when middleMouseMode === 'dolly' so OrbitControls.enableZoom stays false.
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: this.middleMouseMode === 'dolly' ? null : THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.touches = {
      ONE: THREE.TOUCH.PAN,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };

    this.updateCameraLimits();

    const { hall } = data.venue;
    this.controls.target.set(hall.width / 2, 0, hall.depth / 2);

    this.mode = 'isometric';
    this.transition = null;
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.raycaster = new THREE.Raycaster();

    this.shiftTilt = {
      active: false,
      pointerId: null,
      lastX: 0,
      lastY: 0,
    };

    this.middleDolly = {
      active: false,
      pointerId: null,
      lastY: 0,
    };

    this.touchGesture = {
      pointers: new Map(),
      prevDist: null,
      prevAngle: null,
      prevMidY: null,
    };

    this.fp = {
      yaw: 0,
      pitch: -0.05,
      pos: new THREE.Vector3(hall.width / 2, 1.68, hall.depth - 9),
      keys: new Set(),
      draggingLook: false,
      pointerId: null,
      lastPointer: null,
      moveVec: { forward: 0, strafe: 0 },
    };

    this.tour = {
      active: false,
      paused: false,
      speed: 1.0,
      points: [],
      cumDist: [],
      totalDist: 0,
      progressDist: 0,
      steps: [],
    };

    this.activeFloor = 'F1';
    this.floorElevation = 0;

    this.buildCollisionBoxes();
    this.bindInputs();
  }

  updateCameraLimits() {
    const { width, depth } = this.data.venue.hall;
    const maxDim = Math.max(width, depth);
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = Math.max(210, maxDim * 1.55);
  }

  setMiddleMouseMode(mode = 'pan') {
    this.middleMouseMode = mode === 'dolly' ? 'dolly' : 'pan';
    this.controls.mouseButtons.MIDDLE = this.middleMouseMode === 'dolly' ? null : THREE.MOUSE.PAN;
  }

  setActiveFloor(floorId = 'F1', elevation = 0) {
    this.activeFloor = floorId || 'F1';
    this.floorElevation = Number(elevation || 0);
    this.groundPlane.constant = -this.floorElevation;
    this.buildCollisionBoxes();
    if (this.mode === 'first-person') {
      this.fp.pos.y = this.floorElevation + 1.68;
      if (this.isBlocked(this.fp.pos.x, this.fp.pos.z)) {
        this.fp.pos.set(this.data.venue.hall.width / 2, this.floorElevation + 1.68, this.data.venue.hall.depth - 9);
      }
      this.syncFirstPersonCamera();
      this.scheduler.invalidate('fp-floor-change');
    }
  }

  buildCollisionBoxes() {
    this.obstacles = [];
    const pad = 0.45;
    const floor = this.activeFloor || 'F1';
    for (const b of this.data.booths) {
      if ((b.floorId || 'F1') !== floor) continue;
      this.obstacles.push({
        minX: b.x - pad,
        maxX: b.x + b.w + pad,
        minZ: b.y - pad,
        maxZ: b.y + b.d + pad,
      });
    }
    for (const z of (this.data.venue.zones || [])) {
      if ((z.floorId || 'F1') !== floor || z.walkable || z.type === 'cafe') continue;
      this.obstacles.push({
        minX: z.x - pad,
        maxX: z.x + z.w + pad,
        minZ: z.y - pad,
        maxZ: z.y + z.d + pad,
      });
    }
    for (const w of (this.data.venue.walls || [])) {
      if ((w.floorId || 'F1') !== floor) continue;
      const half = (w.thickness || 0.25) * 0.5 + pad;
      this.obstacles.push({
        minX: Math.min(w.x1, w.x2) - half,
        maxX: Math.max(w.x1, w.x2) + half,
        minZ: Math.min(w.y1, w.y2) - half,
        maxZ: Math.max(w.y1, w.y2) + half,
      });
    }
  }

  isBlocked(x, z) {
    const { width, depth } = this.data.venue.hall;
    if (x < 1.2 || x > width - 1.2 || z < 1.2 || z > depth - 1.2) return true;
    for (const ob of this.obstacles) {
      if (x >= ob.minX && x <= ob.maxX && z >= ob.minZ && z <= ob.maxZ) return true;
    }
    return false;
  }

  cancelTransition(stopTour = false) {
    if (this.transition) {
      this.transition = null;
      this.scheduler.setContinuousTask('camera-fly', false);
    }
    if (stopTour && this.tour.active && !this.tour.paused) {
      this.pauseTour();
    }
  }

  raycastFloorAtClient(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, hit) ? hit : null;
  }

  /**
   * True analytical cursor-anchored zoom: keeps the exact floor world coordinate under the pointer fixed!
   */
  zoomAtClientPoint(factor, clientX, clientY) {
    if (this.mode === 'first-person') return;
    this.cancelTransition(true);

    const anchorBefore = (clientX !== null && clientY !== null)
      ? this.raycastFloorAtClient(clientX, clientY)
      : null;

    const offset = this.camera.position.clone().sub(this.controls.target);
    const curDist = offset.length();
    const nextDist = Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, curDist * factor));
    if (Math.abs(nextDist - curDist) < 1e-4) return;

    offset.setLength(nextDist);
    this.camera.position.copy(this.controls.target).add(offset);
    this.camera.updateMatrixWorld();

    if (anchorBefore && clientX !== null && clientY !== null) {
      const anchorAfter = this.raycastFloorAtClient(clientX, clientY);
      if (anchorAfter) {
        const dx = anchorBefore.x - anchorAfter.x;
        const dz = anchorBefore.z - anchorAfter.z;
        const maxShift = Math.max(60, this.data.venue.hall.width * 0.5);
        if (Math.hypot(dx, dz) < maxShift) {
          this.controls.target.x += dx;
          this.controls.target.z += dz;
          this.camera.position.x += dx;
          this.camera.position.z += dz;
        }
      }
    }

    this.clampTarget();
    this.controls.update();
    this.scheduler.invalidate('cursor-zoom');
  }

  applyOrbitTiltDelta(deltaThetaRad = 0, deltaPhiRad = 0) {
    if (this.mode === 'first-person') return;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta += deltaThetaRad;
    sph.phi = Math.max(this.controls.minPolarAngle, Math.min(this.controls.maxPolarAngle, sph.phi + deltaPhiRad));
    offset.setFromSpherical(sph);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
    this.scheduler.invalidate('tilt-orbit');
  }

  bindInputs() {
    this.controls.addEventListener('start', () => {
      this.cancelTransition(true);
    });
    this.controls.addEventListener('change', () => {
      this.clampTarget();
      this.scheduler.invalidate('orbit-change');
    });

    // 1. Unified Pointer Down: First-person look (mouse + touch), 2-finger touch gesture, middle-button dolly, Shift+Left tilt
    this.tracker.addListener(this.canvas, 'pointerdown', (e) => {
      this.cancelTransition(true);

      if (this.mode === 'first-person') {
        this.fp.draggingLook = true;
        this.fp.pointerId = e.pointerId;
        this.fp.lastPointer = { x: e.clientX, y: e.clientY };
        return;
      }

      if (e.pointerType === 'touch') {
        this.touchGesture.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.touchGesture.pointers.size === 2) {
          this.controls.enabled = false; // Take over 2-finger gesture cleanly without OrbitControls conflict
          const [p1, p2] = [...this.touchGesture.pointers.values()];
          this.touchGesture.prevDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          this.touchGesture.prevAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
          this.touchGesture.prevMidY = (p1.y + p2.y) * 0.5;
        }
        return;
      }

      if (e.button === 1 && this.middleMouseMode === 'dolly') {
        e.stopImmediatePropagation();
        e.preventDefault();
        this.middleDolly.active = true;
        this.middleDolly.pointerId = e.pointerId;
        this.middleDolly.lastY = e.clientY;
        this.controls.enabled = false;
        this.canvas.setPointerCapture?.(e.pointerId);
        return;
      }

      if (e.button === 0 && e.shiftKey) {
        e.stopImmediatePropagation();
        e.preventDefault();
        this.shiftTilt.active = true;
        this.shiftTilt.pointerId = e.pointerId;
        this.shiftTilt.lastX = e.clientX;
        this.shiftTilt.lastY = e.clientY;
        this.controls.enabled = false;
        this.canvas.setPointerCapture?.(e.pointerId);
      }
    }, true);

    this.tracker.addListener(window, 'pointermove', (e) => {
      if (this.mode === 'first-person' && this.fp.draggingLook && this.fp.lastPointer) {
        if (this.fp.pointerId !== null && e.pointerId !== this.fp.pointerId) return;
        const dx = e.clientX - this.fp.lastPointer.x;
        const dy = e.clientY - this.fp.lastPointer.y;
        this.fp.lastPointer = { x: e.clientX, y: e.clientY };
        this.fp.yaw -= dx * 0.0042;
        this.fp.pitch = Math.max(-0.55, Math.min(0.48, this.fp.pitch - dy * 0.0032));
        this.syncFirstPersonCamera();
        this.scheduler.invalidate('fp-look');
        return;
      }

      if (this.middleDolly.active && e.pointerId === this.middleDolly.pointerId) {
        const dy = e.clientY - this.middleDolly.lastY;
        this.middleDolly.lastY = e.clientY;
        if (Math.abs(dy) > 0.25) {
          this.zoomAtClientPoint(Math.exp(dy * 0.0065), null, null);
        }
        return;
      }

      // Multi-touch 2-finger pinch + rotate + tilt
      if (e.pointerType === 'touch' && this.touchGesture.pointers.has(e.pointerId)) {
        this.touchGesture.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.touchGesture.pointers.size === 2 && this.mode !== 'first-person') {
          const [p1, p2] = [...this.touchGesture.pointers.values()];
          const dist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
          const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
          const midX = (p1.x + p2.x) * 0.5;
          const midY = (p1.y + p2.y) * 0.5;

          if (this.touchGesture.prevDist) {
            const zoomFactor = this.touchGesture.prevDist / dist;
            if (Math.abs(1 - zoomFactor) > 0.004) {
              this.zoomAtClientPoint(zoomFactor, midX, midY);
            }
          }

          if (this.touchGesture.prevAngle !== null) {
            let dAngle = angle - this.touchGesture.prevAngle;
            if (dAngle > Math.PI) dAngle -= Math.PI * 2;
            if (dAngle < -Math.PI) dAngle += Math.PI * 2;
            const dMidY = midY - (this.touchGesture.prevMidY ?? midY);
            const dTheta = Math.abs(dAngle) > 0.008 ? dAngle : 0;
            const dPhi = Math.abs(dMidY) > 1.2 && Math.abs(1 - (this.touchGesture.prevDist / dist)) < 0.025
              ? -dMidY * 0.0045
              : 0;
            if (dTheta !== 0 || dPhi !== 0) {
              this.applyOrbitTiltDelta(dTheta, dPhi);
            }
          }

          this.touchGesture.prevDist = dist;
          this.touchGesture.prevAngle = angle;
          this.touchGesture.prevMidY = midY;
        }
        return;
      }

      if (this.shiftTilt.active && e.pointerId === this.shiftTilt.pointerId) {
        const dx = e.clientX - this.shiftTilt.lastX;
        const dy = e.clientY - this.shiftTilt.lastY;
        this.shiftTilt.lastX = e.clientX;
        this.shiftTilt.lastY = e.clientY;
        this.applyOrbitTiltDelta(-dx * 0.0035, -dy * 0.0052);
      }
    });

    const releasePointer = (e) => {
      if (this.touchGesture.pointers.has(e.pointerId)) {
        this.touchGesture.pointers.delete(e.pointerId);
        if (this.touchGesture.pointers.size < 2) {
          this.touchGesture.prevDist = null;
          this.touchGesture.prevAngle = null;
          this.touchGesture.prevMidY = null;
          if (this.mode !== 'first-person') this.controls.enabled = true;
        }
      }
      if (this.middleDolly.active && e.pointerId === this.middleDolly.pointerId) {
        this.middleDolly.active = false;
        this.middleDolly.pointerId = null;
        this.canvas.releasePointerCapture?.(e.pointerId);
        if (this.mode !== 'first-person') this.controls.enabled = true;
      }
      if (this.shiftTilt.active && e.pointerId === this.shiftTilt.pointerId) {
        this.shiftTilt.active = false;
        this.shiftTilt.pointerId = null;
        this.canvas.releasePointerCapture?.(e.pointerId);
        if (this.mode !== 'first-person') this.controls.enabled = true;
      }
      if (this.fp.pointerId === null || e.pointerId === this.fp.pointerId) {
        this.fp.draggingLook = false;
        this.fp.pointerId = null;
        this.fp.lastPointer = null;
      }
    };

    this.tracker.addListener(window, 'pointerup', releasePointer);
    this.tracker.addListener(window, 'pointercancel', releasePointer);

    // 2. Analytical Cursor-Anchored Wheel Zoom
    this.tracker.addListener(this.canvas, 'wheel', (e) => {
      e.preventDefault();
      if (this.mode === 'first-person') return;
      const delta = Math.max(-160, Math.min(160, e.deltaY));
      const factor = Math.exp(delta * 0.0014);
      this.zoomAtClientPoint(factor, e.clientX, e.clientY);
    }, { passive: false });

    // 3. Keyboard Navigation
    this.tracker.addListener(window, 'keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable) return;

      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', 'q', 'e'].includes(k)) {
        this.cancelTransition(true);
        this.fp.keys.add(k);
        this.scheduler.setContinuousTask('key-nav', true);
      } else if (k === '=' || k === '+') {
        this.zoomBy(0.8);
      } else if (k === '-') {
        this.zoomBy(1.25);
      } else if (k === 'n') {
        this.resetNorth();
      } else if (k === 'r') {
        this.fitAll(true, this.floorElevation);
      }
    });

    this.tracker.addListener(window, 'keyup', (e) => {
      this.fp.keys.delete(e.key.toLowerCase());
      if (this.fp.keys.size === 0 && this.fp.moveVec.forward === 0 && this.fp.moveVec.strafe === 0) {
        this.scheduler.setContinuousTask('key-nav', false);
      }
    });
  }

  setFirstPersonTouchMove(forward = 0, strafe = 0) {
    this.fp.moveVec.forward = forward;
    this.fp.moveVec.strafe = strafe;
    const active = forward !== 0 || strafe !== 0 || this.fp.keys.size > 0;
    this.scheduler.setContinuousTask('key-nav', active);
  }

  clampTarget() {
    const { width, depth } = this.data.venue.hall;
    const padX = Math.max(12, width * 0.14);
    const padZ = Math.max(12, depth * 0.14);
    this.controls.target.x = Math.max(-padX, Math.min(width + padX, this.controls.target.x));
    this.controls.target.z = Math.max(-padZ, Math.min(depth + padZ, this.controls.target.z));
  }

  /**
   * Computes world-space target shift so focused targets center inside the unobstructed viewport
   * (accounting for desktop floating sidebar and mobile bottom-sheet height).
   */
  getOcclusionShift(distance) {
    if (typeof window === 'undefined' || typeof document === 'undefined') return { dx: 0, dz: 0 };
    const panel = document.getElementById('panel');
    const sidebarCollapsed = document.body.dataset.sidebarCollapsed === '1';
    const isDesktop = window.innerWidth >= 761;
    const isRtl = document.documentElement.dir !== 'ltr';
    const az = this.getAzimuth();

    let screenShiftRight = 0;
    let screenShiftDown = 0;

    if (isDesktop && !sidebarCollapsed && panel) {
      // Shift map focus slightly toward sidebar side so center of entity lands in open viewport
      screenShiftRight = isRtl ? distance * 0.085 : -distance * 0.085;
    } else if (!isDesktop && panel) {
      const sheetH = panel.getBoundingClientRect().height || 0;
      const ratio = Math.min(0.48, sheetH / Math.max(window.innerHeight, 1));
      screenShiftDown = distance * ratio * 0.28;
    }

    const cos = Math.cos(az);
    const sin = Math.sin(az);
    return {
      dx: screenShiftRight * cos + screenShiftDown * sin,
      dz: -screenShiftRight * sin + screenShiftDown * cos,
    };
  }

  animateTo(toPos, toTarget, duration = 480) {
    if (this.mode === 'first-person') this.setMode('free-orbit', false);
    if (this.scheduler.reducedMotion || duration <= 0) {
      this.camera.position.copy(toPos);
      this.controls.target.copy(toTarget);
      this.clampTarget();
      this.controls.update();
      this.cancelTransition(false);
      this.scheduler.invalidate('camera-instant');
      return;
    }

    this.transition = {
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      endPos: toPos.clone(),
      endTarget: toTarget.clone(),
      t0: performance.now(),
      duration,
    };
    this.scheduler.setContinuousTask('camera-fly', true);
  }

  setMode(rawMode, animate = true, anchorCoords = null, routePoints = null) {
    if (!CAMERA_MODES.includes(rawMode)) return;
    const mode = CANONICAL_MODE[rawMode] || rawMode;
    const prev = this.mode;
    this.mode = mode;

    if (mode === 'first-person') {
      this.stopTour(false);
      this.cancelTransition(false);
      this.controls.enabled = false;
      const [ax, az] = anchorCoords || [this.data.venue.hall.width / 2, this.data.venue.hall.depth - 9];
      this.fp.pos.set(
        ax,
        this.floorElevation + 1.68,
        this.isBlocked(ax, az) ? Math.min(this.data.venue.hall.depth - 5, az + 4) : az
      );
      this.fp.yaw = 0;
      this.fp.pitch = -0.04;
      this.syncFirstPersonCamera();
      this.scheduler.invalidate('mode-fp');
    } else {
      this.controls.enabled = true;
      if (prev === 'first-person') {
        const tgt = new THREE.Vector3(this.fp.pos.x, this.floorElevation, this.fp.pos.z);
        const pos = new THREE.Vector3(this.fp.pos.x, this.floorElevation + 34, this.fp.pos.z + 36);
        this.animateTo(pos, tgt, animate ? 460 : 0);
      } else if (mode === 'exploded') {
        const { width, depth } = this.data.venue.hall;
        const dist = Math.max(152, Math.max(width, depth) * 1.12);
        const shift = this.getOcclusionShift(dist);
        const midElev = 5.5;
        const tgt = new THREE.Vector3(width / 2 + shift.dx, midElev, depth / 2 + shift.dz);
        const pos = new THREE.Vector3(tgt.x + dist * 0.34, midElev + dist * 0.56, tgt.z + dist * 0.78);
        this.animateTo(pos, tgt, animate ? 520 : 0);
      } else if (mode === 'overview' || mode === 'isometric') {
        this.fitAll(animate, this.floorElevation);
      } else if (mode === 'top-down') {
        this.setTopView(animate);
      } else if (mode === 'free-orbit') {
        const t = anchorCoords
          ? new THREE.Vector3(anchorCoords[0], this.floorElevation + 0.5, anchorCoords[1])
          : this.controls.target.clone();
        const pos = new THREE.Vector3(t.x + 18, this.floorElevation + 30, t.z + 38);
        this.animateTo(pos, t, animate ? 480 : 0);
      } else if (mode === 'destination-focus') {
        const [cx, cz] = anchorCoords || [this.controls.target.x, this.controls.target.z];
        this.flyTo(cx, cz, 22, this.floorElevation + 1.0);
      } else if (mode === 'route-overview' && routePoints?.length) {
        this.fitPoints(routePoints, this.floorElevation + 0.4);
      }
    }

    this.onModeChange?.(this.mode);
  }

  syncFirstPersonCamera() {
    this.camera.position.copy(this.fp.pos);
    const lookX = this.fp.pos.x - Math.sin(this.fp.yaw) * Math.cos(this.fp.pitch) * 10;
    const lookY = this.fp.pos.y + Math.sin(this.fp.pitch) * 10;
    const lookZ = this.fp.pos.z - Math.cos(this.fp.yaw) * Math.cos(this.fp.pitch) * 10;
    this.camera.lookAt(lookX, lookY, lookZ);
  }

  fitAll(animate = true, floorElevation = this.floorElevation) {
    this.updateCameraLimits();
    const { width, depth } = this.data.venue.hall;
    const dist = Math.max(136, Math.max(width, depth) * 0.98);
    const shift = this.getOcclusionShift(dist);
    const target = new THREE.Vector3(width / 2 + shift.dx, floorElevation, depth / 2 + 2 + shift.dz);
    const pos = new THREE.Vector3(target.x, floorElevation + dist * 0.62, target.z + dist * 0.76);
    this.animateTo(pos, target, animate ? 520 : 0);
  }

  flyTo(cx, cz, distance = 30, elevation = this.floorElevation + 0.8) {
    const clampedDist = Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance + 2, distance));
    const shift = this.getOcclusionShift(clampedDist);
    const target = new THREE.Vector3(cx + shift.dx, elevation, cz + shift.dz);
    const offset = this.camera.position.clone().sub(this.controls.target);
    const az = Math.atan2(offset.x, offset.z);
    const polar = 0.78;
    const pos = new THREE.Vector3(
      target.x + Math.sin(az) * Math.sin(polar) * clampedDist,
      elevation + Math.cos(polar) * clampedDist,
      target.z + Math.cos(az) * Math.sin(polar) * clampedDist
    );
    this.animateTo(pos, target, 460);
  }

  fitPoints(points, elevation = this.floorElevation + 0.4) {
    if (!points || points.length === 0) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of points) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const cx = (minX + maxX) / 2;
    const cz = (minY + maxY) / 2;
    const span = Math.max(26, Math.hypot(maxX - minX, maxY - minY) * 1.22);
    this.flyTo(cx, cz, Math.min(this.controls.maxDistance * 0.88, span), elevation);
  }

  rotateBy(deltaRad) {
    if (this.mode === 'first-person') {
      this.fp.yaw += deltaRad;
      this.syncFirstPersonCamera();
      this.scheduler.invalidate('fp-rot');
      return;
    }
    const offset = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta += deltaRad;
    const nextPos = new THREE.Vector3().setFromSpherical(sph).add(this.controls.target);
    this.animateTo(nextPos, this.controls.target, 260);
  }

  setTopView(animate = true) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const dist = Math.max(46, offset.length());
    const nextPos = new THREE.Vector3(this.controls.target.x, this.floorElevation + dist, this.controls.target.z + 0.02);
    this.animateTo(nextPos, this.controls.target, animate ? 420 : 0);
  }

  resetNorth() {
    if (this.mode === 'first-person') {
      this.fp.yaw = 0;
      this.syncFirstPersonCamera();
      this.scheduler.invalidate('fp-north');
      return;
    }
    const offset = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta = 0;
    sph.phi = Math.max(0.55, Math.min(1.05, sph.phi));
    const nextPos = new THREE.Vector3().setFromSpherical(sph).add(this.controls.target);
    this.animateTo(nextPos, this.controls.target, 360);
  }

  zoomBy(factor) {
    if (this.mode === 'first-person') return;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const dist = Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, offset.length() * factor));
    offset.setLength(dist);
    this.animateTo(this.controls.target.clone().add(offset), this.controls.target, 210);
  }

  getAzimuth() {
    if (this.mode === 'first-person') return this.fp.yaw;
    return this.controls.getAzimuthalAngle();
  }

  getPolarAngle() {
    if (this.mode === 'first-person') return Math.PI / 2 - this.fp.pitch;
    return this.controls.getPolarAngle();
  }

  /**
   * Unified 2D <-> 3D Viewport State Contract ({cx, cy, span, azimuth, tilt, floorId} + legacy aliases)
   */
  getViewportState() {
    if (this.mode === 'first-person') {
      const cx = +this.fp.pos.x.toFixed(2);
      const cy = +this.fp.pos.z.toFixed(2);
      return {
        cx,
        cy,
        span: 28,
        centerX: cx,
        centerY: cy,
        spanW: 28,
        azimuth: this.fp.yaw,
        tilt: this.fp.pitch,
        floorId: this.activeFloor,
      };
    }
    const dist = this.camera.position.distanceTo(this.controls.target);
    const fovRad = (this.camera.fov * Math.PI) / 180;
    const visibleH = 2 * dist * Math.tan(fovRad * 0.5);
    const span = +Math.max(16, visibleH * (this.camera.aspect || 1.4) * 0.85).toFixed(2);
    const cx = +this.controls.target.x.toFixed(2);
    const cy = +this.controls.target.z.toFixed(2);
    return {
      cx,
      cy,
      span,
      centerX: cx,
      centerY: cy,
      spanW: span,
      azimuth: this.getAzimuth(),
      tilt: this.controls.getPolarAngle(),
      floorId: this.activeFloor,
    };
  }

  applyViewportState(vp, animate = false) {
    if (!vp) return;
    const cx = Number.isFinite(vp.cx) ? vp.cx : vp.centerX;
    const cy = Number.isFinite(vp.cy) ? vp.cy : vp.centerY;
    const span = Number.isFinite(vp.span) ? vp.span : (vp.spanW || 80);
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;

    const fovRad = (this.camera.fov * Math.PI) / 180;
    const visibleH = span / Math.max(0.5, (this.camera.aspect || 1.4) * 0.85);
    const dist = Math.min(
      this.controls.maxDistance,
      Math.max(this.controls.minDistance + 2, visibleH / (2 * Math.tan(fovRad * 0.5)))
    );
    const az = Number.isFinite(vp.azimuth) ? vp.azimuth : this.getAzimuth();
    const polar = Number.isFinite(vp.tilt) && this.mode !== 'top-down'
      ? Math.max(this.controls.minPolarAngle, Math.min(this.controls.maxPolarAngle, vp.tilt))
      : (this.mode === 'top-down' ? 0.03 : 0.78);
    const target = new THREE.Vector3(cx, this.floorElevation, cy);
    const pos = new THREE.Vector3(
      target.x + Math.sin(az) * Math.sin(polar) * dist,
      this.floorElevation + Math.cos(polar) * dist,
      target.z + Math.cos(az) * Math.sin(polar) * dist
    );
    this.animateTo(pos, target, animate ? 380 : 0);
  }

  // -------------------------------------------------------------------------
  // GUIDED ROUTE TOUR
  // -------------------------------------------------------------------------
  startTour(route, speed = 1.0) {
    if (!route || !route.points || route.points.length < 2) return false;
    this.cancelTransition(false);
    this.controls.enabled = true;
    this.mode = 'guided-tour';

    const pts = route.points;
    const cum = [0];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      cum.push(total);
    }

    this.tour = {
      active: true,
      paused: false,
      speed,
      points: pts,
      cumDist: cum,
      totalDist: Math.max(1, total),
      progressDist: 0,
      steps: route.steps || [],
    };
    this.scheduler.setContinuousTask('guided-tour', true);
    this.onModeChange?.('guided-tour');
    this.onTourUpdate?.(this.getTourState());
    return true;
  }

  pauseTour() {
    if (!this.tour.active) return;
    this.tour.paused = true;
    this.scheduler.setContinuousTask('guided-tour', false);
    this.onTourUpdate?.(this.getTourState());
  }

  resumeTour() {
    if (!this.tour.active) return;
    this.tour.paused = false;
    if (this.tour.progressDist >= this.tour.totalDist) this.tour.progressDist = 0;
    this.scheduler.setContinuousTask('guided-tour', true);
    this.onTourUpdate?.(this.getTourState());
  }

  stopTour(notify = true) {
    this.tour.active = false;
    this.tour.paused = false;
    this.scheduler.setContinuousTask('guided-tour', false);
    if (this.mode === 'guided-tour' || this.mode === 'tour') this.mode = 'free-orbit';
    if (notify) {
      this.onModeChange?.(this.mode);
      this.onTourUpdate?.(this.getTourState());
    }
  }

  setTourSpeed(speed) {
    this.tour.speed = Math.max(0.25, Math.min(4.0, Number(speed) || 1.0));
    this.onTourUpdate?.(this.getTourState());
  }

  sampleTourPoint(dist) {
    const { points, cumDist, totalDist } = this.tour;
    const d = Math.max(0, Math.min(totalDist, dist));
    for (let i = 0; i < cumDist.length - 1; i++) {
      if (d <= cumDist[i + 1] || i === cumDist.length - 2) {
        const segLen = Math.max(0.001, cumDist[i + 1] - cumDist[i]);
        const u = (d - cumDist[i]) / segLen;
        return [
          points[i][0] + (points[i + 1][0] - points[i][0]) * u,
          points[i][1] + (points[i + 1][1] - points[i][1]) * u,
          points[i][2] || 'F1',
        ];
      }
    }
    return points[points.length - 1];
  }

  getTourState() {
    const pct = this.tour.totalDist > 0 ? Math.min(100, Math.round((this.tour.progressDist / this.tour.totalDist) * 100)) : 0;
    let upcoming = '';
    if (this.tour.steps.length > 0) {
      const idx = Math.min(this.tour.steps.length - 1, Math.floor((pct / 100) * this.tour.steps.length));
      upcoming = this.tour.steps[idx]?.text || '';
    }
    return {
      active: this.tour.active,
      paused: this.tour.paused,
      speed: this.tour.speed,
      progressPct: pct,
      upcomingStep: upcoming,
    };
  }

  update(now, dt) {
    let moved = false;

    if (this.transition) {
      const p = Math.min(1, (now - this.transition.t0) / this.transition.duration);
      const ease = 1 - Math.pow(1 - p, 3);
      this.camera.position.lerpVectors(this.transition.startPos, this.transition.endPos, ease);
      this.controls.target.lerpVectors(this.transition.startTarget, this.transition.endTarget, ease);
      if (p >= 1) {
        this.transition = null;
        this.scheduler.setContinuousTask('camera-fly', false);
      }
      moved = true;
    }

    if (this.tour.active && !this.tour.paused) {
      this.tour.progressDist += dt * 9.5 * this.tour.speed;
      const [cx, cz, fl] = this.sampleTourPoint(this.tour.progressDist);
      const [lx, lz] = this.sampleTourPoint(Math.min(this.tour.totalDist, this.tour.progressDist + 8));
      const floorRec = (this.data?.venue?.floors || []).find(f => f.id === fl);
      const defaultFloorId = this.data?.venue?.floors?.[0]?.id || 'F1';
      const baseElev = floorRec?.elevation !== undefined ? Number(floorRec.elevation) : (fl === 'F2' ? 5.5 : 0);
      const elev = baseElev + ((this.mode === 'exploded' && fl && fl !== defaultFloorId) ? 8.0 : 0);
      const dirX = lx - cx, dirZ = lz - cz;
      const len = Math.hypot(dirX, dirZ) || 1;
      const desiredTarget = new THREE.Vector3(lx, elev + 1.0, lz);
      const desiredPos = new THREE.Vector3(cx - (dirX / len) * 14, elev + 15.5, cz - (dirZ / len) * 14);
      this.camera.position.lerp(desiredPos, Math.min(1, dt * 4.5));
      this.controls.target.lerp(desiredTarget, Math.min(1, dt * 5.5));
      this.onTourUpdate?.(this.getTourState());
      if (this.tour.progressDist >= this.tour.totalDist) {
        this.pauseTour();
      }
      moved = true;
    }

    if (this.fp.keys.size > 0 || this.fp.moveVec.forward !== 0 || this.fp.moveVec.strafe !== 0) {
      const fwd = (this.fp.keys.has('w') || this.fp.keys.has('arrowup') ? 1 : 0)
        - (this.fp.keys.has('s') || this.fp.keys.has('arrowdown') ? 1 : 0)
        + this.fp.moveVec.forward;
      const str = (this.fp.keys.has('d') || this.fp.keys.has('arrowright') ? 1 : 0)
        - (this.fp.keys.has('a') || this.fp.keys.has('arrowleft') ? 1 : 0)
        + this.fp.moveVec.strafe;
      const yawTurn = (this.fp.keys.has('q') ? 1 : 0) - (this.fp.keys.has('e') ? 1 : 0);

      if (this.mode === 'first-person') {
        if (yawTurn !== 0) this.fp.yaw += yawTurn * dt * 1.8;
        const speed = 7.5 * dt;
        const dx = (-Math.sin(this.fp.yaw) * fwd + Math.cos(this.fp.yaw) * str) * speed;
        const dz = (-Math.cos(this.fp.yaw) * fwd - Math.sin(this.fp.yaw) * str) * speed;
        if (!this.isBlocked(this.fp.pos.x + dx, this.fp.pos.z)) this.fp.pos.x += dx;
        if (!this.isBlocked(this.fp.pos.x, this.fp.pos.z + dz)) this.fp.pos.z += dz;
        this.syncFirstPersonCamera();
        moved = true;
      } else {
        if (yawTurn !== 0) {
          const off = this.camera.position.clone().sub(this.controls.target);
          off.applyAxisAngle(new THREE.Vector3(0, 1, 0), yawTurn * dt * 1.6);
          this.camera.position.copy(this.controls.target).add(off);
        }
        const az = this.controls.getAzimuthalAngle();
        const panSpeed = Math.max(14, this.camera.position.distanceTo(this.controls.target) * 0.55) * dt;
        const moveX = (-Math.sin(az) * fwd + Math.cos(az) * str) * panSpeed;
        const moveZ = (-Math.cos(az) * fwd - Math.sin(az) * str) * panSpeed;
        this.controls.target.x += moveX;
        this.controls.target.z += moveZ;
        this.camera.position.x += moveX;
        this.camera.position.z += moveZ;
        this.clampTarget();
        moved = true;
      }
    }

    if (this.mode !== 'first-person' && this.controls.enabled && this.controls.update()) {
      const distSq = this.controls.target.distanceToSquared(this._lastTarget || new THREE.Vector3());
      const camSq = this.camera.position.distanceToSquared(this._lastCam || new THREE.Vector3());
      if (!this._lastTarget) {
        this._lastTarget = this.controls.target.clone();
        this._lastCam = this.camera.position.clone();
        moved = true;
      } else if (distSq > 1e-7 || camSq > 1e-7) {
        this._lastTarget.copy(this.controls.target);
        this._lastCam.copy(this.camera.position);
        moved = true;
      }
    }

    return moved;
  }
}
