/**
 * CameraController — Professional Map Navigation, Cinematic Interruptible Transitions,
 * First-Person Collision Walkthrough & Guided Route Tour (Phases 5 & 12)
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

export const CAMERA_MODES = ['isometric', 'top', 'perspective', 'closeup', 'first-person', 'tour'];

export class CameraController {
  constructor({ camera, canvas, data, scheduler, tracker, onModeChange, onTourUpdate }) {
    this.camera = camera;
    this.canvas = canvas;
    this.data = data;
    this.scheduler = scheduler;
    this.tracker = tracker;
    this.onModeChange = onModeChange;
    this.onTourUpdate = onTourUpdate;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.14; // Snappy, responsive stop without floaty lag
    this.controls.rotateSpeed = 0.78;
    this.controls.panSpeed = 0.95;
    this.controls.zoomSpeed = 1.05;
    this.controls.screenSpacePanning = false;
    this.controls.maxPolarAngle = Math.PI * 0.45;
    this.controls.minPolarAngle = 0.03;
    this.controls.minDistance = 8;
    this.controls.maxDistance = Math.max(220, data.venue.hall.width * 1.45);

    const { hall } = data.venue;
    this.controls.target.set(hall.width / 2, 0, hall.depth / 2);

    this.mode = 'isometric';
    this.transition = null;
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.raycaster = new THREE.Raycaster();

    // First-person walkthrough state
    this.fp = {
      yaw: 0,
      pitch: -0.05,
      pos: new THREE.Vector3(hall.width / 2, 1.68, hall.depth - 9),
      keys: new Set(),
      draggingLook: false,
      lastPointer: null,
      moveVec: { forward: 0, strafe: 0 }, // For touch D-pad
    };

    // Guided Route Tour state
    this.tour = {
      active: false,
      paused: false,
      speed: 1.0, // 1.0 = ~8.5 m/s comfortable aerial glide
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
    const pad = 0.45; // Personal collision radius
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
    for (const z of this.data.venue.zones) {
      if ((z.floorId || 'F1') !== floor) continue;
      // Allow walking onto open cafe pads, block enclosed pavilions/stage
      if (z.type !== 'cafe') {
        this.obstacles.push({
          minX: z.x - pad,
          maxX: z.x + z.w + pad,
          minZ: z.y - pad,
          maxZ: z.y + z.d + pad,
        });
      }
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

  bindInputs() {
    this.controls.addEventListener('start', () => {
      this.cancelTransition(true);
    });
    this.controls.addEventListener('change', () => {
      this.scheduler.invalidate('orbit-change');
    });

    // Cursor-centered wheel zoom + immediate transition interrupt
    this.tracker.addListener(this.canvas, 'wheel', (e) => {
      this.cancelTransition(true);
      if (this.mode === 'first-person') return;
      const rect = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const hit = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
        const shift = e.deltaY < 0 ? 0.14 : -0.06;
        if (shift > 0) {
          this.controls.target.lerp(hit, shift);
          this.clampTarget();
        }
      }
      this.scheduler.invalidate('wheel');
    }, { passive: true });

    // First-person drag-to-look & general pointer interrupt
    this.tracker.addListener(this.canvas, 'pointerdown', (e) => {
      this.cancelTransition(true);
      if (this.mode === 'first-person') {
        this.fp.draggingLook = true;
        this.fp.lastPointer = { x: e.clientX, y: e.clientY };
      }
    });
    this.tracker.addListener(window, 'pointermove', (e) => {
      if (this.mode === 'first-person' && this.fp.draggingLook && this.fp.lastPointer) {
        const dx = e.clientX - this.fp.lastPointer.x;
        const dy = e.clientY - this.fp.lastPointer.y;
        this.fp.lastPointer = { x: e.clientX, y: e.clientY };
        this.fp.yaw -= dx * 0.0042;
        this.fp.pitch = Math.max(-0.55, Math.min(0.48, this.fp.pitch - dy * 0.0032));
        this.syncFirstPersonCamera();
        this.scheduler.invalidate('fp-look');
      }
    });
    this.tracker.addListener(window, 'pointerup', () => {
      this.fp.draggingLook = false;
      this.fp.lastPointer = null;
    });

    // Keyboard navigation (Arrows, WASD, Q/E yaw, +/- zoom, N north, R reset)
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
        this.fitAll(true);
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
    this.controls.target.x = Math.max(2, Math.min(width - 2, this.controls.target.x));
    this.controls.target.z = Math.max(2, Math.min(depth - 2, this.controls.target.z));
  }

  animateTo(toPos, toTarget, duration = 520) {
    if (this.mode === 'first-person') this.setMode('perspective', false);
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

  setMode(mode, animate = true, anchorCoords = null) {
    if (!CAMERA_MODES.includes(mode)) return;
    const prev = this.mode;
    this.mode = mode;

    if (mode === 'first-person') {
      this.stopTour(false);
      this.cancelTransition(false);
      this.controls.enabled = false;
      const [ax, az] = anchorCoords || [this.data.venue.hall.width / 2, this.data.venue.hall.depth - 9];
      // Ensure starting position isn't inside a booth and respects active floor elevation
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
        this.animateTo(pos, tgt, animate ? 480 : 0);
      } else if (mode === 'isometric') {
        this.fitAll(animate, this.floorElevation);
      } else if (mode === 'top') {
        this.setTopView(animate);
      } else if (mode === 'perspective') {
        const t = anchorCoords
          ? new THREE.Vector3(anchorCoords[0], this.floorElevation + 0.5, anchorCoords[1])
          : this.controls.target.clone();
        const pos = new THREE.Vector3(t.x + 18, this.floorElevation + 30, t.z + 38);
        this.animateTo(pos, t, animate ? 520 : 0);
      } else if (mode === 'closeup') {
        const t = anchorCoords
          ? new THREE.Vector3(anchorCoords[0], this.floorElevation + 1.2, anchorCoords[1])
          : this.controls.target.clone();
        const pos = new THREE.Vector3(t.x + 5, this.floorElevation + 11.5, t.z + 15);
        this.animateTo(pos, t, animate ? 500 : 0);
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

  fitAll(animate = true, floorElevation = 0) {
    const { width, depth } = this.data.venue.hall;
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 760;
    const isRtl = typeof document !== 'undefined' && document.documentElement.dir !== 'ltr';
    const sidebarShift = isDesktop ? (isRtl ? width * 0.09 : -width * 0.09) : 0;
    const target = new THREE.Vector3(width / 2 + sidebarShift, floorElevation, depth / 2 + 2);
    const dist = Math.max(138, width * 0.98);
    const pos = new THREE.Vector3(width / 2 + sidebarShift, floorElevation + dist * 0.62, depth / 2 + dist * 0.76);
    this.animateTo(pos, target, animate ? 560 : 0);
  }

  flyTo(cx, cz, distance = 32, elevation = 1.0) {
    const target = new THREE.Vector3(cx, elevation, cz);
    const offset = this.camera.position.clone().sub(this.controls.target);
    const az = Math.atan2(offset.x, offset.z);
    const polar = 0.80;
    const pos = new THREE.Vector3(
      cx + Math.sin(az) * Math.sin(polar) * distance,
      elevation + Math.cos(polar) * distance,
      cz + Math.cos(az) * Math.sin(polar) * distance
    );
    this.animateTo(pos, target, 500);
  }

  fitPoints(points, elevation = 0) {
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
    const span = Math.max(28, Math.hypot(maxX - minX, maxY - minY) * 1.18);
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
    this.animateTo(nextPos, this.controls.target, 280);
  }

  setTopView(animate = true) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const dist = Math.max(48, offset.length());
    const nextPos = new THREE.Vector3(this.controls.target.x, dist, this.controls.target.z + 0.02);
    this.animateTo(nextPos, this.controls.target, animate ? 440 : 0);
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
    this.animateTo(nextPos, this.controls.target, 380);
  }

  zoomBy(factor) {
    if (this.mode === 'first-person') return;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const dist = Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, offset.length() * factor));
    offset.setLength(dist);
    this.animateTo(this.controls.target.clone().add(offset), this.controls.target, 220);
  }

  getAzimuth() {
    if (this.mode === 'first-person') return this.fp.yaw;
    return this.controls.getAzimuthalAngle();
  }

  // -------------------------------------------------------------------------
  // GUIDED ROUTE TOUR (Phase 12)
  // -------------------------------------------------------------------------
  startTour(route, speed = 1.0) {
    if (!route || !route.points || route.points.length < 2) return false;
    this.cancelTransition(false);
    this.controls.enabled = true;
    this.mode = 'tour';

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
    this.onModeChange?.('tour');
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
    if (this.mode === 'tour') this.mode = 'perspective';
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

  // -------------------------------------------------------------------------
  // PER-FRAME UPDATE CALLED BY RenderScheduler
  // -------------------------------------------------------------------------
  update(now, dt) {
    let moved = false;

    // 1. Interruptible smooth camera transition (cubic ease-out)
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

    // 2. Guided Tour camera glide along active route
    if (this.tour.active && !this.tour.paused) {
      this.tour.progressDist += dt * 9.5 * this.tour.speed;
      const [cx, cz] = this.sampleTourPoint(this.tour.progressDist);
      const [lx, lz] = this.sampleTourPoint(Math.min(this.tour.totalDist, this.tour.progressDist + 8));
      const dirX = lx - cx, dirZ = lz - cz;
      const len = Math.hypot(dirX, dirZ) || 1;
      const desiredTarget = new THREE.Vector3(lx, 1.0, lz);
      const desiredPos = new THREE.Vector3(cx - (dirX / len) * 14, 15.5, cz - (dirZ / len) * 14);
      this.camera.position.lerp(desiredPos, Math.min(1, dt * 4.5));
      this.controls.target.lerp(desiredTarget, Math.min(1, dt * 5.5));
      this.onTourUpdate?.(this.getTourState());
      if (this.tour.progressDist >= this.tour.totalDist) {
        this.pauseTour();
      }
      moved = true;
    }

    // 3. Keyboard / First-Person movement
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
        // Slide collision check separately on X and Z axes so walking along walls glides smoothly!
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

    // 4. OrbitControls inertial damping
    if (this.mode !== 'first-person' && this.controls.update()) {
      this.clampTarget();
      moved = true;
    }

    return moved;
  }
}
