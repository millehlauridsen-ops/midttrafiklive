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
const DISTRICTS = ["villas", "blocks", "city", "industry", "park"];

function sceneryRandom(seed, index) {
  let state = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export const BUS_CLIMB_PALETTE = {
  sky: 0xdce9ec,
  cloud: 0xf1f6f5,
  farHills: 0xc7e1d3,
  midHills: 0xa5ccaf,
  nearHills: 0x82b597,
  foliage: 0x4f8966,
  trunk: 0x586f64,
  shelter: 0x536e62,
  shelterGlass: 0xb7ccc5,
  villaWalls: [0xd9c8b2, 0xd8d7c5, 0xbbc5af],
  villaRoofs: [0x966b5d, 0x66786a, 0x777e70],
  towerWalls: [0x8a9f95, 0xb6b8aa, 0xa2b4ab, 0x9ca8b0],
  brickWalls: [0xa87968, 0xb38a70, 0xc3ac91],
  factoryWalls: [0x9ba09a, 0xaf9e89],
  buildingGlass: 0x667f78,
  hotel: 0xc3b09a,
  hotelTrim: 0x897462,
  museumBrick: 0xa37161,
  museumBrickShade: 0x8d6054,
  museumRing: [
    0x8a87b4, 0xa180ab, 0xbc7c95, 0xc68477, 0xd19c68, 0xd6b76e,
    0xb1bb73, 0x8eb184, 0x77ac9d, 0x78a9b5, 0x819dbb, 0x888bb8,
  ],
  grass: 0x5c8b54,
  grassEdge: 0x89b36b,
  soil: 0xac9277,
  subsoil: 0x9b8067,
  deepSoil: 0x846b58,
  strata: 0xd5bba0,
  body: 0xf3cb43,
  skirt: 0xd7ac2c,
  outline: 0x353d39,
  window: 0x344c50,
  door: 0x8d772e,
  tyre: 0x26302e,
  rim: 0x8c9a95,
  hub: 0xc5ccc6,
  headlight: 0xf4f1d8,
  tailLight: 0xa6463e,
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
    // Each run gets a new streetscape. Rebuilt chunks retain their original scenery.
    this.scenerySeed = Math.floor(Math.random() * 0x100000000);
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
    this.drawTerrain(art, points, start);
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

  drawTerrain(art, points, start) {
    const p = this.palette;
    this.drawScenery(art, start);
    const floor = [
      { x: start + CHUNK, y: FLOOR },
      { x: start, y: FLOOR },
    ];
    const subsoil = points.map(({ x, y }) => ({
      x, y: y + 67 + Math.sin(x / 68) * 7 + Math.sin(x / 31) * 3,
    }));
    const bedrock = points.map(({ x, y }) => ({
      x, y: y + 161 + Math.sin(x / 102) * 13 + Math.cos(x / 49) * 6,
    }));
    art.fillStyle(p.deepSoil).fillPoints([...bedrock, ...floor], true);
    art.fillStyle(p.subsoil).fillPoints([...subsoil, ...bedrock.slice().reverse()], true);
    art.fillStyle(p.soil).fillPoints([...points, ...subsoil.slice().reverse()], true);
    art.fillStyle(p.grass).fillPoints([
      ...points, ...points.slice().reverse().map(({ x, y }) => ({ x, y: y + 8 })),
    ], true);
    art.lineStyle(2, p.grassEdge).strokePoints(points);

    art.fillStyle(p.strata, 0.3);
    for (let offset = 13; offset < CHUNK; offset += 24) {
      const x = start + offset + Math.sin((start + offset) * 0.61) * 7;
      const y = surface(x) + 18 + (Math.sin(x * 0.83) + 1) * 21;
      art.fillEllipse(x, y, 4 + (Math.cos(x * 0.49) + 1) * 3, 1.5);
    }
  }

  drawScenery(art, start) {
    const p = this.palette;
    const index = start / CHUNK;
    const random = sceneryRandom(this.scenerySeed, index);
    const between = (min, max) => min + Math.floor(random() * (max - min + 1));
    const pick = (items) => items[between(0, items.length - 1)];
    const section = Math.floor((index + between(0, 1)) / 3);
    const sectionRandom = sceneryRandom(this.scenerySeed ^ 0x4ea2c95d, section);
    const district = index < 2 ? "villas" : index < 4 ? "city"
      : DISTRICTS[Math.floor(sectionRandom() * DISTRICTS.length)];

    switch (district) {
      case "villas":
        this.drawVilla(art, start + between(125, 153), between(0, 2), between(40, 58));
        this.drawVilla(art, start + between(289, 325), between(0, 2), between(43, 61));
        if (random() < 0.7) {
          this.drawVilla(art, start + between(399, 425), between(0, 2), between(39, 57));
        }
        break;

      case "blocks":
        for (const offset of [105, 235, 375]) {
          this.drawBlock(art, start + offset + between(-17, 17), between(56, 88),
            between(52, 83), pick(p.brickWalls));
        }
        break;

      case "city":
        for (const offset of [58, 310, 409]) {
          this.drawTower(art, start + offset + between(-10, 10), between(34, 59),
            between(66, 144), pick(p.towerWalls), random() > 0.5);
        }
        if (index === 2) {
          this.drawMuseum(art, start + 171);
        } else if (index === 3 || random() < 0.3) {
          this.drawHotel(art, start + between(160, 202), between(59, 76), between(91, 124));
        } else {
          this.drawBlock(art, start + between(153, 213), between(58, 96),
            between(50, 80), pick(p.brickWalls));
        }
        break;

      case "industry":
        this.drawWarehouse(art, start + between(111, 155), between(108, 136), pick(p.factoryWalls));
        this.drawWarehouse(art, start + between(318, 376), between(84, 125), pick(p.factoryWalls));
        break;

      case "park":
        for (const offset of [68, 98, 167, 292, 342, 397]) {
          if (random() < 0.8) {
            this.drawTree(art, start + offset + between(-9, 9), between(23, 49));
          }
        }
        break;
    }

    if (index === 0 || (district === "park" && random() < 0.5)) {
      this.drawShelter(art, start + between(213, 221));
    }
  }

  drawShelter(art, x) {
    const p = this.palette;
    const y = surface(x);
    art.fillStyle(p.shelter).fillRect(x - 15, y - 25, 30, 25);
    art.fillStyle(p.shelterGlass).fillRect(x - 13, y - 22, 26, 19);
    art.fillStyle(p.shelter).fillRect(x + 2, y - 22, 1.5, 19)
      .fillRect(x - 17, y - 27, 34, 3)
      .fillRect(x + 23, y - 31, 1.5, 31);
    art.fillStyle(p.shelterGlass).fillRect(x + 21, y - 32, 6, 8);
  }

  drawTree(art, x, height) {
    const p = this.palette;
    const y = surface(x);
    art.fillStyle(p.trunk).fillRect(x - 1, y - height * 0.58, 2, height * 0.58);
    art.fillStyle(p.foliage).fillPoints([
      { x, y: y - height },
      { x: x + height * 0.22, y: y - height * 0.66 },
      { x: x + height * 0.27, y: y - height * 0.4 },
      { x: x - height * 0.27, y: y - height * 0.4 },
      { x: x - height * 0.22, y: y - height * 0.66 },
    ], true);
  }

  drawVilla(art, x, variant, width) {
    const p = this.palette;
    const y = surface(x);
    const roof = y - 28 - variant * 2;
    const left = x - width / 2;
    art.fillStyle(p.villaWalls[variant]).fillRect(left, roof, width, y - roof + 32);
    art.fillStyle(p.villaRoofs[variant]);
    if (variant === 2) {
      art.fillRect(left - 3, roof - 4, width + 6, 6);
    } else {
      art.fillRect(x + width * 0.22, roof - 17, 5, 16)
        .fillTriangle(left - 4, roof + 2, x - variant * 10, roof - 17, left + width + 4, roof + 2);
    }
    art.fillStyle(p.buildingGlass)
      .fillRect(left + 7, roof + 9, 10, 9)
      .fillRect(left + width - 18, roof + 9, 11, 9)
      .fillRect(x - 3, roof + 12, 6, y - roof + 12);
  }

  drawTower(art, x, width, height, facade, glassBands = false) {
    const y = surface(x);
    const left = x - width / 2;
    const top = y - height;
    art.fillStyle(facade).fillRect(left, top, width, height + 40);
    art.fillStyle(this.palette.buildingGlass, 0.7);
    for (let row = top + 10; row < y - 7; row += 11) {
      if (glassBands) {
        art.fillRect(left + 5, row, width - 10, 4);
      } else {
        for (let column = left + 6; column < left + width - 8; column += 10) {
          art.fillRect(column, row, 5, 5);
        }
      }
    }
  }

  drawBlock(art, x, width, height, facade) {
    const p = this.palette;
    const y = surface(x);
    this.drawTower(art, x, width, height, facade);
    art.fillStyle(p.hotelTrim)
      .fillRect(x - width / 2 - 2, y - height - 4, width + 4, 5)
      .fillRect(x - width / 2, y - 19, width, 3);
    art.fillStyle(p.shelterGlass)
      .fillRect(x - width / 2 + 5, y - 14, width - 10, 12);
    art.fillStyle(facade).fillRect(x - 1, y - 14, 2, 12);
  }

  drawWarehouse(art, x, width, facade) {
    const p = this.palette;
    const y = surface(x);
    const left = x - width / 2;
    const roof = y - 33;
    art.fillStyle(facade).fillRect(left, roof, width, 76);
    art.fillStyle(p.hotelTrim);
    for (let i = 0; i < 3; i++) {
      const bay = left + i * width / 3;
      art.fillTriangle(bay, roof, bay + width / 3, roof - 12, bay + width / 3, roof);
    }
    art.fillStyle(p.buildingGlass)
      .fillRect(left + 8, roof + 9, width - 16, 5)
      .fillRect(x - 10, y - 16, 20, 20);
  }

  drawHotel(art, x, width, height) {
    const p = this.palette;
    const y = surface(x);
    this.drawTower(art, x, width, height, p.hotel);
    art.fillStyle(p.hotelTrim)
      .fillRect(x - width * 0.35, y - height - 7, width * 0.7, 7)
      .fillRect(x - 25, y - 25, 50, 4)
      .fillRect(x - 16, y - 21, 32, 23);
    art.fillStyle(p.shelterGlass).fillRect(x - 4, y - 19, 8, 21);
  }

  drawMuseum(art, x) {
    const p = this.palette;
    const roof = surface(x) - 65;
    art.fillStyle(p.museumBrick).fillRect(x - 47, roof, 94, 105);
    art.fillStyle(p.museumBrickShade).fillRect(x + 29, roof, 18, 105)
      .fillRect(x - 32, roof - 13, 2, 13)
      .fillRect(x + 29, roof - 13, 2, 13);
    art.fillStyle(p.buildingGlass).fillRect(x - 29, roof + 45, 37, 43);

    // Flat glass panels follow the front and back edges of the rooftop ring.
    const panels = p.museumRing;
    for (let i = 0; i < panels.length; i++) {
      const start = i * Math.PI * 2 / panels.length;
      const end = (i + 1) * Math.PI * 2 / panels.length;
      const left = x + Math.cos(start) * 48;
      const right = x + Math.cos(end) * 48;
      const leftY = roof - 18 - Math.sin(start) * 5;
      const rightY = roof - 18 - Math.sin(end) * 5;
      art.fillStyle(panels[i]).fillPoints([
        { x: left, y: leftY }, { x: right, y: rightY },
        { x: right, y: rightY + 9 }, { x: left, y: leftY + 9 },
      ], true);
    }
  }

  drawBackdrop(width, height) {
    // A scroll-factor-zero object still receives the main camera's zoom.
    const camera = this.cameras.main;
    this.backdrop.clear().setPosition(
      (camera.width - width) / 2, (camera.height - height) / 2,
    );
    this.backdrop.fillStyle(this.palette.cloud);
    const cloudShift = ((this.lookX * 0.08) % 540 + 540) % 540;
    for (let x = -cloudShift; x < width; x += 540) {
      this.backdrop.fillRoundedRect(x + 53, height * 0.235, 78, 4, 2)
        .fillRoundedRect(x + 75, height * 0.235 - 8, 92, 4, 2);
    }
    this.drawHills(width, height, this.palette.farHills, 0.39, 0.13, 118, 23);
    this.drawHills(width, height, this.palette.midHills, 0.47, 0.26, 89, 29);
    this.drawHills(width, height, this.palette.nearHills, 0.55, 0.42, 69, 34);
  }

  drawHills(width, height, color, baseline, parallax, wavelength, amplitude) {
    const points = [{ x: -24, y: height + 5 }];
    for (let x = -24; x < width + 25; x += 12) {
      const phase = (x + this.lookX * parallax) / wavelength;
      const y = height * baseline + Math.sin(phase) * amplitude + Math.sin(phase * 0.56 + 2) * 19;
      points.push({ x, y });
    }
    points.push({ x: width + 24, y: height + 5 });
    this.backdrop.fillStyle(color).fillPoints(points, true);
  }

  drawBus() {
    const p = this.palette;
    const art = this.add.graphics();
    art.fillStyle(p.outline).fillPoints([
      { x: -51, y: -20 }, { x: 45, y: -20 }, { x: 52, y: -17 },
      { x: 56, y: -8 }, { x: 56, y: 17 }, { x: 52, y: 21 },
      { x: -53, y: 21 }, { x: -56, y: 17 }, { x: -56, y: -15 },
    ], true);
    art.fillStyle(p.body).fillPoints([
      { x: -51, y: -18.5 }, { x: 45, y: -18.5 }, { x: 51, y: -15.5 },
      { x: 54.5, y: -8 }, { x: 54.5, y: 16.5 }, { x: 51.5, y: 19.5 },
      { x: -52.5, y: 19.5 }, { x: -54.5, y: 16.5 }, { x: -54.5, y: -14.5 },
    ], true);
    art.fillStyle(p.skirt).fillRect(-52, 13, 104, 5);
    art.fillStyle(p.window)
      .fillRect(-50, -12, 14, 14)
      .fillRect(-33, -12, 20, 14)
      .fillRect(-10, -12, 21, 14)
      .fillRect(14, -12, 9, 14)
      .fillRect(25, -12, 9, 14)
      .fillPoints([
        { x: 37, y: -12 }, { x: 50, y: -12 }, { x: 53.5, y: -5 },
        { x: 53.5, y: 2 }, { x: 37, y: 2 },
      ], true);
    art.lineStyle(0.8, p.door, 0.8).strokeRect(13, -13, 22, 28)
      .lineBetween(24, 2, 24, 15);
    art.fillStyle(p.headlight).fillRect(49, 8, 5.5, 3);
    art.fillStyle(p.tailLight).fillRect(-54.5, 7, 3, 5);
    return art;
  }

  drawWheel() {
    const p = this.palette;
    const art = this.add.graphics();
    art.fillStyle(p.tyre).fillCircle(0, 0, WHEEL_RADIUS);
    art.fillStyle(p.rim).fillCircle(0, 0, 7.5);
    art.fillStyle(p.hub).fillCircle(0, 0, 5.5);
    art.fillStyle(p.tyre).fillCircle(0, 0, 1.75);
    for (let i = 0; i < 4; i++) {
      const angle = i * Math.PI / 2;
      art.fillCircle(Math.cos(angle) * 4.2, Math.sin(angle) * 4.2, 0.85);
    }
    return art;
  }
}
