import Phaser from "phaser";

const { Bodies, Body, Vector, Vertices } = Phaser.Physics.Matter.Matter;
const STEP = 1000 / 60;
const CHUNK = 480;
const SEGMENT = 30;
const GROUND = 420;
const FLOOR = 1250;
const WHEEL_RADIUS = 12;
const AXLES = [-34, 34];
const CENTRE_OF_MASS_DROP = 10;
const SUSPENSION_ANCHOR_Y = 29;
const DRIVE_TORQUE_LIMIT = 0.108;

export const BUS_CLIMB_PALETTE = {
  sky: 0xbce7fa,
  cloud: 0xf3fbff,
  farHills: 0x9bd6c3,
  nearHills: 0x80c499,
  grass: 0x4e9348,
  grassEdge: 0x79b951,
  soil: 0xaf754c,
  deepSoil: 0x895639,
  body: 0xffce32,
  skirt: 0xe9a51e,
  window: 0x203f50,
  reflection: 0x4b7080,
  tyre: 0x23313b,
  hub: 0xd0dce0,
  headlight: 0xfff0ac,
  tailLight: 0xc13e3c,
};

function surface(x) {
  const distance = Math.max(0, x - 100);
  const challenge = 1 - Math.exp(-distance / 11500);
  const blend = Math.min(1, distance / 350);
  return GROUND + blend * blend * (
    Math.sin(distance / 175) * (31 + 64 * challenge)
    + Math.sin(distance / 93 + 1.1) * (17 + 27 * challenge)
    + Math.sin(distance / 49) * (3 + 12 * challenge)
  ) + Math.min(160, Math.max(0, -x - 190)) * -1;
}

export default class BusClimbScene extends Phaser.Scene {
  constructor(input, report, palette = BUS_CLIMB_PALETTE) {
    super("bus-climb");
    this.controls = input;
    this.report = report;
    this.palette = palette;
  }

  create() {
    this.elapsed = 0;
    this.distance = 0;
    this.crashed = false;
    this.chunks = new Map();
    this.lookX = 0;
    this.lookY = GROUND;
    this.cameras.main.setBackgroundColor(this.palette.sky);
    this.backdrop = this.add.graphics().setScrollFactor(0).setDepth(-2);
    this.syncTerrain(0, this.scale.width);

    const collisionFilter = { group: Body.nextGroup(true) };
    const chassis = Bodies.rectangle(0, 0, 110, 39, {
      chamfer: { radius: 5 },
      friction: 0.45,
      frictionAir: 0.009,
    });
    this.roof = Bodies.rectangle(0, -19, 103, 5, { isSensor: true, density: 0.00001 });
    this.bus = Body.create({
      parts: [chassis, this.roof],
      collisionFilter,
      friction: 0.45,
      frictionAir: 0.009,
    });
    Body.setPosition(this.bus, { x: 0, y: GROUND - 50 });
    Body.setMass(this.bus, this.bus.mass * 1.1);
    // setMass already scales inertia. Add a modest increase for the heavier chassis.
    Body.setInertia(this.bus, this.bus.inertia * 1.18);
    Body.setCentre(this.bus, { x: 0, y: CENTRE_OF_MASS_DROP }, true);
    this.matter.world.add(this.bus);
    this.busArt = this.drawBus().setDepth(2);
    this.wheels = AXLES.map((x) => {
      const body = Bodies.circle(x, GROUND - WHEEL_RADIUS - 1, WHEEL_RADIUS, {
        collisionFilter,
        density: 0.003,
        friction: 0.98,
        frictionStatic: 2,
        frictionAir: 0.008,
      }, 24);
      this.matter.world.add(body);
      return { x, body, art: this.drawWheel().setDepth(3) };
    });
    this.struts = this.add.graphics().setDepth(1);
    this.matter.world.on("collisionstart", this.checkRoof, this);
    this.report(0, false);
    this.renderFrame(0);
  }

  checkRoof({ pairs }) {
    if (Math.cos(this.bus.angle) >= 0.25) return;
    this.crashed = pairs.some(({ bodyA, bodyB }) =>
      (bodyA === this.roof && bodyB.label === "ground")
      || (bodyB === this.roof && bodyA.label === "ground"),
    );
  }

  syncTerrain(x, viewWidth) {
    const first = Math.max(-2, Math.floor((x - viewWidth - CHUNK) / CHUNK));
    const last = Math.floor((x + viewWidth + CHUNK) / CHUNK);
    for (let index = first; index <= last; index++) {
      if (!this.chunks.has(index)) this.chunks.set(index, this.makeChunk(index));
    }
    for (const [index, chunk] of this.chunks) {
      if (index >= first && index <= last) continue;
      this.matter.world.remove(chunk.bodies);
      chunk.art.destroy();
      this.chunks.delete(index);
    }
  }

  makeChunk(index) {
    const start = index * CHUNK;
    const points = [];
    const bodies = [];
    for (let offset = 0; offset <= CHUNK; offset += SEGMENT) {
      const x = start + offset;
      const point = { x, y: surface(x) };
      const previous = points.at(-1);
      points.push(point);
      if (!previous) continue;
      const vertices = [
        previous, point,
        { x, y: point.y + 100 },
        { x: previous.x, y: previous.y + 100 },
      ];
      const center = Vertices.centre(vertices);
      bodies.push(Bodies.fromVertices(center.x, center.y, [vertices], {
        isStatic: true,
        label: "ground",
        friction: 0.94,
        frictionStatic: 1.5,
        slop: 0.03,
      }));
    }
    if (index === -2) {
      bodies.push(Bodies.rectangle(-2 * CHUNK - 20, GROUND - 350, 40, 1000, {
        isStatic: true,
        label: "ground",
      }));
    }
    this.matter.world.add(bodies);
    const art = this.add.graphics().setDepth(-1);
    art.fillStyle(this.palette.soil).fillPoints([
      ...points, { x: start + CHUNK, y: FLOOR }, { x: start, y: FLOOR },
    ], true);
    art.fillStyle(this.palette.deepSoil).fillPoints([
      ...points.map(({ x, y }) => ({ x, y: y + 105 })),
      { x: start + CHUNK, y: FLOOR }, { x: start, y: FLOOR },
    ], true);
    art.fillStyle(this.palette.grass).fillPoints([
      ...points, ...points.slice().reverse().map(({ x, y }) => ({ x, y: y + 13 })),
    ], true);
    art.lineStyle(3, this.palette.grassEdge).strokePoints(points);
    return { art, bodies };
  }

  applyDrive() {
    const forward = this.controls.active("forward");
    const reverse = this.controls.active("reverse");
    const targetSpeed = forward ? 1.18 : -0.85;
    for (const { body, x } of this.wheels) {
      // The spring is soft along suspension travel and stiff along the axle guide.
      const offset = Vector.rotate({ x, y: SUSPENSION_ANCHOR_Y - CENTRE_OF_MASS_DROP }, this.bus.angle);
      const anchor = Vector.add(this.bus.position, offset);
      const error = Vector.rotate(Vector.sub(body.position, anchor), -this.bus.angle);
      const rotationVelocity = Vector.mult(Vector.perp(offset), this.bus.angularVelocity);
      const anchorVelocity = Vector.add(this.bus.velocity, rotationVelocity);
      const velocity = Vector.rotate(Vector.sub(body.velocity, anchorVelocity), -this.bus.angle);
      const force = Vector.rotate({
        x: -0.0035 * error.x - 0.003 * velocity.x,
        y: -0.0025 * error.y - 0.0025 * velocity.y,
      }, this.bus.angle);
      Body.applyForce(body, body.position, force);
      Body.applyForce(this.bus, anchor, Vector.neg(force));

      if (forward !== reverse) {
        const torque = Phaser.Math.Clamp(
          (targetSpeed - body.angularVelocity) * 0.38,
          -DRIVE_TORQUE_LIMIT,
          DRIVE_TORQUE_LIMIT,
        );
        body.torque += torque;
        this.bus.torque -= torque * 0.65;
      }
    }
  }

  update(_time, delta) {
    if (this.crashed) {
      if (this.frameWidth !== this.scale.width || this.frameHeight !== this.scale.height) {
        this.renderFrame(0);
      }
      return;
    }
    this.elapsed += Math.min(delta, STEP * 4);
    while (this.elapsed >= STEP && !this.crashed) {
      this.elapsed -= STEP;
      this.applyDrive();
      this.matter.world.step(STEP);
    }
    const distance = Math.max(this.distance, Math.floor(this.bus.position.x / 20));
    if (distance !== this.distance || this.crashed) {
      this.distance = distance;
      this.report(distance, this.crashed);
    }
    this.renderFrame(delta);
  }

  renderFrame(delta) {
    const { width, height } = this.scale;
    this.frameWidth = width;
    this.frameHeight = height;
    const zoom = Math.min(width / 410, height / 290, 1.55);
    const ease = 1 - Math.exp(-delta / 145);
    // Matter rotates about the lowered centre of mass. Draw from the original chassis centre.
    const chassisOffset = Vector.rotate({ x: 0, y: -CENTRE_OF_MASS_DROP }, this.bus.angle);
    const chassisPosition = Vector.add(this.bus.position, chassisOffset);
    this.lookX += (chassisPosition.x - this.lookX) * ease;
    this.lookY += (chassisPosition.y - this.lookY) * ease;
    const camera = this.cameras.main;
    camera.setZoom(zoom);
    camera.centerOn(this.lookX + width * 0.14 / zoom, this.lookY - height * 0.12 / zoom);
    this.syncTerrain(this.bus.position.x, width / zoom);

    this.drawBackdrop(width / zoom, height / zoom);
    this.busArt.setPosition(chassisPosition.x, chassisPosition.y).setRotation(this.bus.angle);
    this.struts.clear().lineStyle(5, this.palette.tyre);
    for (const { body, art, x } of this.wheels) {
      art.setPosition(body.position.x, body.position.y).setRotation(body.angle);
      const anchor = Vector.add(chassisPosition, Vector.rotate({ x, y: 12 }, this.bus.angle));
      this.struts.lineBetween(anchor.x, anchor.y, body.position.x, body.position.y);
    }
  }

  drawBackdrop(width, height) {
    // A scroll-factor-zero object still receives the main camera's zoom.
    const camera = this.cameras.main;
    this.backdrop.clear().setPosition(
      (camera.width - width) / 2, (camera.height - height) / 2,
    );
    this.backdrop.fillStyle(this.palette.cloud, 0.9);
    const cloudShift = ((this.lookX * 0.08) % 310 + 310) % 310;
    for (let x = -cloudShift; x < width + 60; x += 310) {
      this.backdrop.fillEllipse(x + 95, height * 0.22, 107, 24)
        .fillEllipse(x + 106, height * 0.22 - 11, 51, 30);
    }
    this.drawHills(width, height, this.palette.farHills, 0.43, 0.16, 105);
    this.drawHills(width, height, this.palette.nearHills, 0.54, 0.32, 74);
  }

  drawHills(width, height, color, baseline, parallax, wavelength) {
    const points = [{ x: -24, y: height + 5 }];
    for (let x = -24; x < width + 25; x += 12) {
      const phase = (x + this.lookX * parallax) / wavelength;
      const y = height * baseline + Math.sin(phase) * 35 + Math.sin(phase * 0.56 + 2) * 19;
      points.push({ x, y });
    }
    points.push({ x: width + 24, y: height + 5 });
    this.backdrop.fillStyle(color).fillPoints(points, true);
  }

  drawBus() {
    const p = this.palette;
    const art = this.add.graphics();
    art.fillStyle(p.tyre).fillRoundedRect(-56, -20, 112, 41, 7);
    art.fillStyle(p.body).fillRoundedRect(-54, -19, 108, 36, 6);
    art.fillStyle(p.skirt).fillRoundedRect(-54, 11, 108, 8, 3);
    art.fillStyle(p.window).fillRoundedRect(-49, -13, 98, 16, 4);
    art.fillStyle(p.reflection).fillRoundedRect(-47, -12, 94, 4, 2);
    art.fillStyle(p.body);
    for (const x of [-27, -5, 17, 36]) art.fillRect(x, -14, 3, 18);
    art.fillStyle(p.headlight).fillRoundedRect(48, 6, 6, 5, 2);
    art.fillStyle(p.tailLight).fillRoundedRect(-54, 6, 5, 5, 2);
    return art;
  }

  drawWheel() {
    const p = this.palette;
    const art = this.add.graphics();
    art.fillStyle(p.tyre).fillCircle(0, 0, WHEEL_RADIUS);
    art.fillStyle(p.reflection).fillCircle(0, 0, 8);
    art.fillStyle(p.hub).fillCircle(0, 0, 5);
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 2 / 5;
      art.fillStyle(p.tyre).fillCircle(Math.cos(angle) * 5, Math.sin(angle) * 5, 1.2);
    }
    return art;
  }
}
