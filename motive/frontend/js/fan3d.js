/**
 * MOTIVE 3D Reactive Fan Digital Twin Engine (Three.js WebGL)
 * ---------------------------------------------------------------------------
 * Renders an industrial table fan with live physical reactivity driven by
 * ESP32 Edge Impulse classification:
 *   - Normal_Off        : Rotor coasts smoothly to 0 RPM, cool slate lighting
 *   - Normal_Running    : Balanced rotation (Speed 1/2/3), laminar blue/green airflow
 *   - Fault_Unbalance   : Eccentric shaft wobble, housing vibration, glowing blade
 *                         imbalance coin mass, crimson shockwave rings & lighting
 *   - Fault_Obstruction : Rippling translucent intake blockage veil behind rear
 *                         grille, choked swirling amber airflow, heated stator glow
 *   - Overheat (>=45C)  : Glowing thermal motor core + rising heat shimmer particles
 */
(function (global) {
  "use strict";

  const CAMERA_PRESETS = {
    iso:   { theta: 0.52,  phi: 0.16, radius: 5.15, targetY: 0.32 },
    front: { theta: 0.0,   phi: 0.06, radius: 4.85, targetY: 0.35 },
    rear:  { theta: 2.55,  phi: 0.18, radius: 4.95, targetY: 0.35 },
    motor: { theta: 1.55,  phi: 0.10, radius: 3.95, targetY: 0.42 },
  };

  const STATE_PALETTES = {
    off:         { accent: 0x6c6e79, rim: 0x46484f, airflow: 0x8b8d98, stator: 0x24262b, statorEmissive: 0.08 },
    normal:      { accent: 0x3d63dd, rim: 0x32d74b, airflow: 0x6aa6ff, stator: 0x1d4ed8, statorEmissive: 0.32 },
    unbalance:   { accent: 0xff453a, rim: 0xff2d20, airflow: 0xff6b63, stator: 0xff3b30, statorEmissive: 0.85 },
    obstruction: { accent: 0xff9f0a, rim: 0xff7a00, airflow: 0xffb340, stator: 0xff6b00, statorEmissive: 1.25 },
    overheat:    { accent: 0xff453a, rim: 0xff9f0a, airflow: 0xff7b42, stator: 0xff3b1f, statorEmissive: 1.65 },
  };

  class MotiveFanStage {
    constructor(container, options = {}) {
      this.container = typeof container === "string" ? document.querySelector(container) : container;
      this.options = Object.assign({
        cinemaMode: false,
        interactive: true,
        offsetX: 0,
        preset: "iso",
      }, options);

      this.paused = false;
      this.disposed = false;
      this.scrollProgress = 0.0;
      this.reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      // Live reactive telemetry state
      this.state = {
        mode: "normal",      // off | normal | unbalance | obstruction | overheat
        speed: 2,            // 0..3
        vibRms: 1.15,        // m/s^2
        currentA: 0.182,     // A
        tempC: 31.2,         // C
        confidence: 0.99,
      };

      // Smoothly interpolated animation values
      this.anim = {
        angularVel: 11.0,
        wobbleAmp: 0.0,
        obstructionAlpha: 0.0,
        shockwaveIntensity: 0.0,
        thermalGlow: 0.15,
        accentColor: null,
        rimColor: null,
        airflowColor: null,
        statorColor: null,
      };

      // Camera orbit state
      const initial = CAMERA_PRESETS[this.options.preset] || CAMERA_PRESETS.iso;
      this.orbit = {
        theta: initial.theta,
        phi: initial.phi,
        radius: initial.radius,
        targetY: initial.targetY,
        targetTheta: initial.theta,
        targetPhi: initial.phi,
        targetRadius: initial.radius,
        targetYGoal: initial.targetY,
        dragging: false,
        lastX: 0,
        lastY: 0,
        autoSpin: !!this.options.cinemaMode,
      };

      if (!this.container || typeof THREE === "undefined") {
        this._renderFallback();
        return;
      }

      try {
        this._initScene();
        this._buildFanRig();
        this._buildAirflowParticles();
        this._buildShockwaveRings();
        this._buildHeatParticles();
        this._bindEvents();
        this._clock = new THREE.Clock();
        this._animate();
      } catch (err) {
        console.warn("[MotiveFanStage] WebGL init failed, rendering fallback:", err);
        this._renderFallback();
      }
    }

    _renderFallback() {
      if (!this.container) return;
      this.container.innerHTML =
        '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:var(--gray-11);font-size:13px;">3D WebGL Digital Twin Ready</div>';
    }

    _initScene() {
      const w = Math.max(this.container.clientWidth, 300);
      const h = Math.max(this.container.clientHeight, 260);

      this.scene = new THREE.Scene();

      this.camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 60);
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.18;
      this.renderer.outputEncoding = THREE.sRGBEncoding;

      this.container.innerHTML = "";
      this.container.appendChild(this.renderer.domElement);

      // Interpolated color trackers
      this.anim.accentColor = new THREE.Color(STATE_PALETTES.normal.accent);
      this.anim.rimColor = new THREE.Color(STATE_PALETTES.normal.rim);
      this.anim.airflowColor = new THREE.Color(STATE_PALETTES.normal.airflow);
      this.anim.statorColor = new THREE.Color(STATE_PALETTES.normal.stator);

      // Studio 3-point + reactive accent lighting
      this.ambientLight = new THREE.AmbientLight(0xdbe6ff, 0.55);
      this.scene.add(this.ambientLight);

      this.hemiLight = new THREE.HemisphereLight(0xeef4ff, 0x161822, 0.65);
      this.scene.add(this.hemiLight);

      this.keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
      this.keyLight.position.set(4.5, 6.2, 5.4);
      this.scene.add(this.keyLight);

      this.accentLight = new THREE.PointLight(0x3d63dd, 2.8, 14);
      this.accentLight.position.set(-3.4, 2.2, 2.8);
      this.scene.add(this.accentLight);

      this.rimLight = new THREE.PointLight(0x32d74b, 2.4, 14);
      this.rimLight.position.set(3.2, 1.5, -3.5);
      this.scene.add(this.rimLight);

      this.motorGlowLight = new THREE.PointLight(0x1d4ed8, 1.2, 5.0);
      this.motorGlowLight.position.set(0, 0.58, -0.78);
      this.scene.add(this.motorGlowLight);

      // Subtle reflective studio floor disc
      const floorGeo = new THREE.CircleGeometry(3.4, 64);
      const floorMat = new THREE.MeshStandardMaterial({
        color: 0x13151c,
        metalness: 0.75,
        roughness: 0.42,
        transparent: true,
        opacity: 0.35,
      });
      this.floorDisc = new THREE.Mesh(floorGeo, floorMat);
      this.floorDisc.rotation.x = -Math.PI / 2;
      this.floorDisc.position.y = -1.62;
      this.scene.add(this.floorDisc);

      // Subtle glowing base calibration ring on floor
      const floorRingGeo = new THREE.RingGeometry(1.18, 1.22, 72);
      this.floorRingMat = new THREE.MeshBasicMaterial({
        color: 0x3d63dd,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
      });
      this.floorRing = new THREE.Mesh(floorRingGeo, this.floorRingMat);
      this.floorRing.rotation.x = -Math.PI / 2;
      this.floorRing.position.y = -1.605;
      this.scene.add(this.floorRing);
    }

    _buildFanRig() {
      this.rootGroup = new THREE.Group();
      this.rootGroup.position.x = this.options.offsetX || 0;
      this.scene.add(this.rootGroup);

      // Shared industrial PBR materials
      const darkAnodized = new THREE.MeshStandardMaterial({
        color: 0x1e2028,
        metalness: 0.72,
        roughness: 0.32,
      });
      const brushedSteel = new THREE.MeshStandardMaterial({
        color: 0x8e95a5,
        metalness: 0.88,
        roughness: 0.24,
      });
      const matteGraphite = new THREE.MeshStandardMaterial({
        color: 0x262933,
        metalness: 0.45,
        roughness: 0.52,
      });
      const cageWireMat = new THREE.MeshStandardMaterial({
        color: 0x6b7280,
        metalness: 0.85,
        roughness: 0.28,
      });

      // 1. Weighted Pedestal Base
      const baseGroup = new THREE.Group();
      const baseMain = new THREE.Mesh(
        new THREE.CylinderGeometry(0.84, 1.02, 0.16, 48),
        darkAnodized
      );
      baseMain.position.y = -1.52;
      baseGroup.add(baseMain);

      const baseTop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.82, 0.08, 48),
        matteGraphite
      );
      baseTop.position.y = -1.41;
      baseGroup.add(baseTop);

      // 4 Physical Speed Indicator LEDs on Base Front (0, 1, 2, 3)
      this.speedLeds = [];
      for (let i = 0; i < 4; i++) {
        const ledMat = new THREE.MeshStandardMaterial({
          color: 0x2a2d36,
          emissive: 0x3d63dd,
          emissiveIntensity: 0.0,
          roughness: 0.2,
          metalness: 0.3,
        });
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.07), ledMat);
        led.position.set(-0.24 + i * 0.16, -1.365, 0.62);
        baseGroup.add(led);
        this.speedLeds.push(ledMat);
      }

      // Vertical Stand Column
      const column = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.11, 1.48, 28),
        brushedSteel
      );
      column.position.set(0, -0.68, -0.22);
      column.rotation.x = 0.06;
      baseGroup.add(column);

      // Pivot Neck Collar + Tilt Hinge
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.15, 0.24, 24),
        darkAnodized
      );
      collar.position.set(0, 0.06, -0.18);
      baseGroup.add(collar);

      // SCT-013 Current Transformer Sensor Ring clamped onto power lead at rear base
      const ctRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.10, 0.032, 14, 28),
        new THREE.MeshStandardMaterial({
          color: 0x2563eb,
          metalness: 0.35,
          roughness: 0.4,
        })
      );
      ctRing.position.set(0.35, -1.42, -0.58);
      ctRing.rotation.y = 0.5;
      baseGroup.add(ctRing);

      this.rootGroup.add(baseGroup);

      // 2. Motor Head Assembly (vibrates & wobbles during Fault_Unbalance!)
      this.headGroup = new THREE.Group();
      this.headGroup.position.set(0, 0.58, 0);
      this.rootGroup.add(this.headGroup);

      // Rear Motor Nacelle Housing
      const motorBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.40, 0.78, 36),
        darkAnodized
      );
      motorBody.rotation.x = Math.PI / 2;
      motorBody.position.z = -0.56;
      this.headGroup.add(motorBody);

      // Rear Domed Cap
      const motorCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.36, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2),
        matteGraphite
      );
      motorCap.rotation.x = -Math.PI / 2;
      motorCap.position.z = -0.94;
      this.headGroup.add(motorCap);

      // Internal Glowing Thermal Stator Core (visible through cooling slots)
      this.statorMat = new THREE.MeshStandardMaterial({
        color: 0x2a2f3d,
        emissive: 0x1d4ed8,
        emissiveIntensity: 0.3,
        metalness: 0.65,
        roughness: 0.3,
      });
      const statorRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.372, 0.392, 0.24, 36, 1, true),
        this.statorMat
      );
      statorRing.rotation.x = Math.PI / 2;
      statorRing.position.z = -0.68;
      this.headGroup.add(statorRing);

      // Cooling louver ribs over glowing stator
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2;
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.30), darkAnodized);
        rib.position.set(Math.cos(angle) * 0.385, Math.sin(angle) * 0.385, -0.68);
        rib.rotation.z = angle;
        this.headGroup.add(rib);
      }

      // ADXL345 Vibration Sensor PCB Module mounted on top of motor housing
      const sensorPcb = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.03, 0.14),
        new THREE.MeshStandardMaterial({ color: 0x0f766e, metalness: 0.3, roughness: 0.45 })
      );
      sensorPcb.position.set(0, 0.405, -0.52);
      this.headGroup.add(sensorPcb);

      this.sensorLedMat = new THREE.MeshStandardMaterial({
        color: 0x32d74b,
        emissive: 0x32d74b,
        emissiveIntensity: 1.6,
      });
      const sensorLed = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 12), this.sensorLedMat);
      sensorLed.position.set(0.045, 0.425, -0.50);
      this.headGroup.add(sensorLed);

      // Drive Shaft
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.45, 20),
        brushedSteel
      );
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = -0.02;
      this.headGroup.add(shaft);

      // 3. Protective Wire Grille Cage (Outer Rings + Spokes)
      const cageGroup = new THREE.Group();
      const cageRadius = 1.28;

      const frontRim = new THREE.Mesh(new THREE.TorusGeometry(cageRadius, 0.028, 14, 64), brushedSteel);
      frontRim.position.z = 0.25;
      cageGroup.add(frontRim);

      const midRim = new THREE.Mesh(new THREE.TorusGeometry(cageRadius * 1.015, 0.032, 14, 64), darkAnodized);
      midRim.position.z = 0.06;
      cageGroup.add(midRim);

      const rearRim = new THREE.Mesh(new THREE.TorusGeometry(cageRadius * 0.96, 0.024, 12, 64), cageWireMat);
      rearRim.position.z = -0.15;
      cageGroup.add(rearRim);

      // Concentric front & rear rings
      [0.42, 0.72, 1.02].forEach((r, idx) => {
        const fRing = new THREE.Mesh(
          new THREE.TorusGeometry(r, 0.011, 8, 48),
          cageWireMat
        );
        fRing.position.z = 0.34 - idx * 0.025;
        cageGroup.add(fRing);

        const rRing = new THREE.Mesh(
          new THREE.TorusGeometry(r * 0.96, 0.010, 8, 48),
          cageWireMat
        );
        rRing.position.z = -0.22 + idx * 0.018;
        cageGroup.add(rRing);
      });

      // Radial wire spokes
      const spokeCount = 16;
      for (let i = 0; i < spokeCount; i++) {
        const ang = (i / spokeCount) * Math.PI * 2;
        const spoke = new THREE.Mesh(
          new THREE.CylinderGeometry(0.008, 0.008, cageRadius * 0.92, 6),
          cageWireMat
        );
        spoke.position.set(Math.cos(ang) * (cageRadius * 0.52), Math.sin(ang) * (cageRadius * 0.52), 0.30);
        spoke.rotation.z = ang + Math.PI / 2;
        cageGroup.add(spoke);
      }

      // Front Center Medallion
      const medallion = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.26, 0.05, 36),
        darkAnodized
      );
      medallion.rotation.x = Math.PI / 2;
      medallion.position.z = 0.36;
      cageGroup.add(medallion);

      this.medallionRingMat = new THREE.MeshStandardMaterial({
        color: 0x3d63dd,
        emissive: 0x3d63dd,
        emissiveIntensity: 0.75,
        metalness: 0.5,
        roughness: 0.25,
      });
      const medallionRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.22, 0.018, 12, 42),
        this.medallionRingMat
      );
      medallionRing.position.z = 0.388;
      cageGroup.add(medallionRing);

      this.headGroup.add(cageGroup);

      // 4. Sculpted Aerodynamic 3-Blade Rotor
      this.rotorGroup = new THREE.Group();
      this.rotorGroup.position.z = 0.06;
      this.headGroup.add(this.rotorGroup);

      // Nose Cone Hub
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.22, 0.24, 32),
        brushedSteel
      );
      hub.rotation.x = Math.PI / 2;
      hub.position.z = 0.04;
      this.rotorGroup.add(hub);

      // Sculpted Blade Geometry
      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(0.0, 0.14);
      bladeShape.bezierCurveTo(0.24, 0.24, 0.44, 0.62, 0.32, 0.98);
      bladeShape.bezierCurveTo(0.22, 1.16, -0.06, 1.18, -0.22, 1.02);
      bladeShape.bezierCurveTo(-0.34, 0.84, -0.22, 0.36, -0.06, 0.14);
      bladeShape.closePath();

      const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 3,
      });
      bladeGeo.translate(0, 0, -0.011);

      this.bladeMat = new THREE.MeshStandardMaterial({
        color: 0x2e3648,
        metalness: 0.62,
        roughness: 0.28,
        emissive: 0x0b1633,
        emissiveIntensity: 0.22,
      });

      for (let b = 0; b < 3; b++) {
        const pivot = new THREE.Group();
        pivot.rotation.z = (b / 3) * Math.PI * 2;

        const bladeMesh = new THREE.Mesh(bladeGeo, this.bladeMat);
        bladeMesh.rotation.y = 0.34; // Aerodynamic pitch angle
        pivot.add(bladeMesh);

        // Attach glowing 10-sen Unbalance Mass Coin on Blade #0
        if (b === 0) {
          this.coinMat = new THREE.MeshStandardMaterial({
            color: 0xff453a,
            emissive: 0xff2d20,
            emissiveIntensity: 1.5,
            metalness: 0.8,
            roughness: 0.2,
            transparent: true,
            opacity: 0.0,
          });
          this.unbalanceCoin = new THREE.Mesh(
            new THREE.CylinderGeometry(0.11, 0.11, 0.032, 24),
            this.coinMat
          );
          this.unbalanceCoin.rotation.x = Math.PI / 2;
          this.unbalanceCoin.position.set(0.06, 0.92, 0.06);
          pivot.add(this.unbalanceCoin);
        }

        this.rotorGroup.add(pivot);
      }

      // Motion-blur disc (subtle translucent sheen at higher speeds)
      this.blurDiscMat = new THREE.MeshBasicMaterial({
        color: 0x5c85ff,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const blurDisc = new THREE.Mesh(new THREE.RingGeometry(0.24, 1.14, 48), this.blurDiscMat);
      blurDisc.position.z = 0.07;
      this.rotorGroup.add(blurDisc);

      // 5. Rear Intake Obstruction Cloth / Mesh Veil (animates in during Fault_Obstruction!)
      const veilGeo = new THREE.PlaneGeometry(2.45, 2.45, 24, 24);
      this.veilBasePositions = new Float32Array(veilGeo.attributes.position.array);
      this.veilMat = new THREE.MeshStandardMaterial({
        color: 0xff9f0a,
        emissive: 0xff6b00,
        emissiveIntensity: 0.55,
        roughness: 0.85,
        metalness: 0.05,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.0,
        wireframe: false,
      });
      this.obstructionVeil = new THREE.Mesh(veilGeo, this.veilMat);
      this.obstructionVeil.position.set(0, 0, -0.32);
      this.headGroup.add(this.obstructionVeil);

      // Subtle wireframe overlay on veil so blockage looks unmistakably technical
      this.veilWireMat = new THREE.MeshBasicMaterial({
        color: 0xffcf70,
        wireframe: true,
        transparent: true,
        opacity: 0.0,
      });
      this.obstructionWire = new THREE.Mesh(veilGeo, this.veilWireMat);
      this.obstructionWire.position.set(0, 0, -0.325);
      this.headGroup.add(this.obstructionWire);
    }

    _buildAirflowParticles() {
      const count = 150;
      const positions = new Float32Array(count * 3);
      this.airMeta = [];

      for (let i = 0; i < count; i++) {
        const r = 0.22 + Math.random() * 0.96;
        const angle = Math.random() * Math.PI * 2;
        const z = -1.3 + Math.random() * 3.8;
        positions[i * 3 + 0] = Math.cos(angle) * r;
        positions[i * 3 + 1] = 0.58 + Math.sin(angle) * r;
        positions[i * 3 + 2] = z;
        this.airMeta.push({
          r,
          angle,
          speedFactor: 0.75 + Math.random() * 0.65,
          swirlOffset: Math.random() * Math.PI * 2,
        });
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      this.airMat = new THREE.PointsMaterial({
        color: 0x6aa6ff,
        size: 0.052,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.airPoints = new THREE.Points(geo, this.airMat);
      this.rootGroup.add(this.airPoints);
    }

    _buildShockwaveRings() {
      this.shockwaves = [];
      for (let i = 0; i < 3; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xff453a,
          transparent: true,
          opacity: 0.0,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.50, 48), mat);
        ring.position.set(0, 0, 0.36);
        this.headGroup.add(ring);
        this.shockwaves.push({ mesh: ring, mat, phase: i / 3 });
      }
    }

    _buildHeatParticles() {
      const count = 48;
      const positions = new Float32Array(count * 3);
      this.heatMeta = [];
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * 0.42;
        positions[i * 3 + 0] = Math.cos(a) * r;
        positions[i * 3 + 1] = 0.55 + Math.random() * 1.4;
        positions[i * 3 + 2] = -0.68 + Math.sin(a) * r;
        this.heatMeta.push({
          baseX: Math.cos(a) * r,
          baseZ: -0.68 + Math.sin(a) * r,
          riseSpeed: 0.45 + Math.random() * 0.55,
          phase: Math.random() * Math.PI * 2,
        });
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      this.heatMat = new THREE.PointsMaterial({
        color: 0xff6b2b,
        size: 0.07,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.heatPoints = new THREE.Points(geo, this.heatMat);
      this.rootGroup.add(this.heatPoints);
    }

    _bindEvents() {
      this._onResize = () => {
        if (!this.container || !this.renderer || this.disposed) return;
        const w = Math.max(this.container.clientWidth, 260);
        const h = Math.max(this.container.clientHeight, 240);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
      };
      window.addEventListener("resize", this._onResize);

      if (this.options.interactive && this.renderer) {
        const el = this.renderer.domElement;
        el.style.cursor = "grab";

        this._onDown = (e) => {
          this.orbit.dragging = true;
          this.orbit.autoSpin = false;
          this.orbit.lastX = e.clientX;
          this.orbit.lastY = e.clientY;
          el.style.cursor = "grabbing";
        };
        this._onMove = (e) => {
          if (!this.orbit.dragging) return;
          const dx = e.clientX - this.orbit.lastX;
          const dy = e.clientY - this.orbit.lastY;
          this.orbit.lastX = e.clientX;
          this.orbit.lastY = e.clientY;
          this.orbit.targetTheta -= dx * 0.0085;
          this.orbit.targetPhi = Math.max(-0.28, Math.min(0.65, this.orbit.targetPhi + dy * 0.006));
        };
        this._onUp = () => {
          this.orbit.dragging = false;
          el.style.cursor = "grab";
        };

        el.addEventListener("pointerdown", this._onDown);
        window.addEventListener("pointermove", this._onMove);
        window.addEventListener("pointerup", this._onUp);
      }
    }

    setPreset(name) {
      const p = CAMERA_PRESETS[name];
      if (!p) return;
      this.orbit.autoSpin = false;
      this.orbit.targetTheta = p.theta;
      this.orbit.targetPhi = p.phi;
      this.orbit.targetRadius = p.radius;
      this.orbit.targetYGoal = p.targetY;
    }

    setPaused(flag) {
      this.paused = !!flag;
    }

    setScrollProgress(p) {
      this.scrollProgress = Math.max(0, Math.min(1, Number(p) || 0));
    }

    updateState(partial) {
      Object.assign(this.state, partial);
    }

    _animate() {
      if (this.disposed) return;
      this._rafId = requestAnimationFrame(() => this._animate());
      if (this.paused) return;

      const dt = Math.min(this._clock.getDelta(), 0.05);
      const t = this._clock.elapsedTime;
      const s = this.state;
      const palette = STATE_PALETTES[s.mode] || STATE_PALETTES.normal;

      // 1. Target physical parameters by state
      let targetOmega = 0.0;
      if (s.mode !== "off") {
        const spd = Math.max(1, Math.min(3, s.speed || 1));
        targetOmega = spd === 1 ? 8.5 : spd === 2 ? 14.5 : 21.5;
        if (s.mode === "obstruction") targetOmega *= 0.72; // Loaded airflow drag
        if (s.mode === "unbalance") targetOmega *= 0.92;
      }
      if (this.reducedMotion) targetOmega *= 0.15;

      const targetWobble =
        s.mode === "unbalance"
          ? Math.min(0.11, 0.032 + Math.max(0, s.vibRms - 1.5) * 0.012)
          : s.mode === "obstruction"
          ? 0.011
          : s.mode === "normal"
          ? 0.0025
          : 0.0;

      const targetObstruction = s.mode === "obstruction" ? 0.68 : 0.0;
      const targetShock = s.mode === "unbalance" ? 1.0 : 0.0;
      const heatFactor = Math.max(0, Math.min(1, (s.tempC - 34) / 22));
      const targetThermal = Math.max(palette.statorEmissive, heatFactor * 1.5);

      const lerp = 1 - Math.exp(-dt * 4.5);
      this.anim.angularVel += (targetOmega - this.anim.angularVel) * lerp;
      this.anim.wobbleAmp += (targetWobble - this.anim.wobbleAmp) * lerp;
      this.anim.obstructionAlpha += (targetObstruction - this.anim.obstructionAlpha) * lerp;
      this.anim.shockwaveIntensity += (targetShock - this.anim.shockwaveIntensity) * lerp;
      this.anim.thermalGlow += (targetThermal - this.anim.thermalGlow) * lerp;

      // Smooth color crossfade
      this.anim.accentColor.lerp(new THREE.Color(palette.accent), lerp);
      this.anim.rimColor.lerp(new THREE.Color(palette.rim), lerp);
      this.anim.airflowColor.lerp(new THREE.Color(palette.airflow), lerp);
      this.anim.statorColor.lerp(new THREE.Color(palette.stator), lerp);

      // Apply reactive lighting & materials
      this.accentLight.color.copy(this.anim.accentColor);
      this.accentLight.intensity = s.mode === "unbalance" ? 3.8 + Math.sin(t * 14) * 0.9 : 2.6;
      this.rimLight.color.copy(this.anim.rimColor);
      this.floorRingMat.color.copy(this.anim.accentColor);
      this.medallionRingMat.color.copy(this.anim.accentColor);
      this.medallionRingMat.emissive.copy(this.anim.accentColor);
      this.statorMat.emissive.copy(this.anim.statorColor);
      this.statorMat.emissiveIntensity = this.anim.thermalGlow + (s.mode === "overheat" ? Math.sin(t * 8) * 0.25 : 0);
      this.motorGlowLight.color.copy(this.anim.statorColor);
      this.motorGlowLight.intensity = this.anim.thermalGlow * 1.8;

      this.sensorLedMat.color.copy(this.anim.accentColor);
      this.sensorLedMat.emissive.copy(this.anim.accentColor);

      // Update base speed LEDs
      for (let i = 0; i < 4; i++) {
        const active = s.mode === "off" ? i === 0 : i <= (s.speed || 0) && i > 0;
        this.speedLeds[i].emissive.copy(this.anim.accentColor);
        this.speedLeds[i].emissiveIntensity = active ? 1.8 : 0.05;
      }

      // 2. Spin rotor + motion blur disc + unbalance coin pulse
      this.rotorGroup.rotation.z -= this.anim.angularVel * dt;
      this.blurDiscMat.color.copy(this.anim.airflowColor);
      this.blurDiscMat.opacity = Math.min(0.16, Math.max(0, (this.anim.angularVel - 7) * 0.011));

      if (this.coinMat) {
        const coinTarget = s.mode === "unbalance" ? 0.96 : 0.0;
        this.coinMat.opacity += (coinTarget - this.coinMat.opacity) * lerp;
        this.coinMat.emissiveIntensity = 1.1 + Math.sin(t * 16) * 0.7;
      }

      // 3. Physical head vibration & eccentric wobble
      if (this.anim.wobbleAmp > 0.0005 && !this.reducedMotion) {
        const freq = s.mode === "unbalance" ? 36.0 : 22.0;
        const wx = Math.sin(t * freq) * this.anim.wobbleAmp + Math.cos(t * freq * 1.73) * this.anim.wobbleAmp * 0.45;
        const wy = Math.cos(t * freq * 1.12) * this.anim.wobbleAmp * 0.8;
        this.headGroup.position.x = wx;
        this.headGroup.position.y = 0.58 + wy;
        this.headGroup.rotation.z = Math.sin(t * freq * 0.9) * this.anim.wobbleAmp * 1.35;
        this.headGroup.rotation.y = Math.cos(t * freq * 0.65) * this.anim.wobbleAmp * 0.95;
      } else {
        this.headGroup.position.x *= 0.85;
        this.headGroup.position.y += (0.58 - this.headGroup.position.y) * 0.15;
        this.headGroup.rotation.z *= 0.85;
        this.headGroup.rotation.y *= 0.85;
      }

      // 4. Rear Obstruction Veil Mesh (ripples under suction!)
      this.veilMat.opacity = this.anim.obstructionAlpha;
      this.veilWireMat.opacity = this.anim.obstructionAlpha * 0.55;
      this.obstructionVeil.visible = this.anim.obstructionAlpha > 0.01;
      this.obstructionWire.visible = this.anim.obstructionAlpha > 0.01;
      if (this.obstructionVeil.visible && !this.reducedMotion) {
        const pos = this.obstructionVeil.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const bx = this.veilBasePositions[i * 3 + 0];
          const by = this.veilBasePositions[i * 3 + 1];
          const dist = Math.sqrt(bx * bx + by * by);
          // Circular mask curving around rear grille + suction flutter
          const curve = Math.max(0, 1 - dist / 1.35) * 0.22;
          const flutter = Math.sin(t * 11 + bx * 3.5 + by * 3.5) * 0.035;
          pos.setZ(i, curve + flutter);
        }
        pos.needsUpdate = true;
      }

      // 5. Expanding Crimson Shockwave Rings (Fault_Unbalance)
      for (const sw of this.shockwaves) {
        if (this.anim.shockwaveIntensity < 0.02) {
          sw.mat.opacity = 0;
          continue;
        }
        sw.phase = (sw.phase + dt * 0.85) % 1.0;
        const scale = 0.55 + sw.phase * 2.55;
        sw.mesh.scale.set(scale, scale, 1);
        sw.mat.opacity = (1 - sw.phase) * 0.52 * this.anim.shockwaveIntensity;
      }

      // 6. Dynamic Airflow Streamline Particles
      const airPos = this.airPoints.geometry.attributes.position;
      const flowSpeed =
        s.mode === "off"
          ? 0.0
          : s.mode === "obstruction"
          ? 0.55
          : (0.8 + (s.speed || 1) * 0.95);

      this.airMat.color.copy(this.anim.airflowColor);
      this.airMat.opacity = s.mode === "off" ? 0.05 : s.mode === "obstruction" ? 0.72 : 0.62;

      for (let i = 0; i < this.airMeta.length; i++) {
        const m = this.airMeta[i];
        let x = airPos.getX(i);
        let y = airPos.getY(i);
        let z = airPos.getZ(i);

        if (s.mode === "obstruction") {
          // Choked swirling eddies behind & inside blocked grille
          m.angle += dt * (2.6 + m.speedFactor);
          const swirlR = 0.35 + ((m.r * 1.1) % 0.95);
          x = Math.cos(m.angle) * swirlR;
          y = 0.58 + Math.sin(m.angle) * swirlR;
          z += dt * 0.35 * Math.sin(t * 4 + m.swirlOffset);
          if (z > 0.75 || z < -1.1) z = -0.35 + Math.random() * 0.7;
        } else {
          z += dt * flowSpeed * m.speedFactor * 1.9;
          m.angle -= dt * (0.4 + this.anim.angularVel * 0.04);
          const spread = z > 0.2 ? m.r * (1 + (z - 0.2) * 0.09) : m.r;
          x = Math.cos(m.angle) * spread;
          y = 0.58 + Math.sin(m.angle) * spread;
          if (z > 2.65) {
            z = -1.25 - Math.random() * 0.4;
          }
        }
        airPos.setXYZ(i, x, y, z);
      }
      airPos.needsUpdate = true;

      // 7. Thermal Rising Heat Shimmer Particles
      const showHeat = s.mode === "overheat" || s.mode === "obstruction" || s.tempC >= 40;
      const heatTargetOpacity = showHeat ? Math.min(0.85, Math.max(0.28, (s.tempC - 35) / 18)) : 0.0;
      this.heatMat.opacity += (heatTargetOpacity - this.heatMat.opacity) * lerp;
      if (this.heatMat.opacity > 0.01) {
        const hPos = this.heatPoints.geometry.attributes.position;
        for (let i = 0; i < this.heatMeta.length; i++) {
          const hm = this.heatMeta[i];
          let hy = hPos.getY(i) + dt * hm.riseSpeed;
          if (hy > 2.2) hy = 0.78;
          const sway = Math.sin(t * 3.5 + hm.phase) * 0.08;
          hPos.setXYZ(i, hm.baseX + sway, hy, hm.baseZ);
        }
        hPos.needsUpdate = true;
      }

      // 8. Smooth Camera Orbit + Scroll-Linked Zoom Pullback
      if (this.orbit.autoSpin && !this.reducedMotion) {
        this.orbit.targetTheta = 0.48 + Math.sin(t * 0.26) * 0.42;
      }
      const sp = this.reducedMotion ? 0 : this.scrollProgress;
      const effectiveRadiusGoal = this.orbit.targetRadius + sp * 2.15;
      const effectiveYGoal = this.orbit.targetYGoal - sp * 0.35;

      this.orbit.theta += (this.orbit.targetTheta - this.orbit.theta) * 0.08;
      this.orbit.phi += (this.orbit.targetPhi - this.orbit.phi) * 0.08;
      this.orbit.radius += (effectiveRadiusGoal - this.orbit.radius) * 0.09;
      this.orbit.targetY += (effectiveYGoal - this.orbit.targetY) * 0.09;

      const cx = Math.sin(this.orbit.theta) * Math.cos(this.orbit.phi) * this.orbit.radius;
      const cy = this.orbit.targetY + Math.sin(this.orbit.phi) * this.orbit.radius;
      const cz = Math.cos(this.orbit.theta) * Math.cos(this.orbit.phi) * this.orbit.radius;
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(this.options.offsetX || 0, this.orbit.targetY, 0);

      this.renderer.render(this.scene, this.camera);
    }

    dispose() {
      this.disposed = true;
      if (this._rafId) cancelAnimationFrame(this._rafId);
      window.removeEventListener("resize", this._onResize);
      if (this._onMove) window.removeEventListener("pointermove", this._onMove);
      if (this._onUp) window.removeEventListener("pointerup", this._onUp);
      if (this.renderer) {
        this.renderer.dispose();
      }
    }
  }

  global.MotiveFanStage = MotiveFanStage;
})(window);
