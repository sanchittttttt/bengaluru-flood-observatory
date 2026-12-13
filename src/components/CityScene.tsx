import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

type Lake = {
  name: string;
  x: number;
  z: number;
  rx: number;
  rz: number;
  rotation: number;
};

type Building = {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  rotation: number;
  type: number;
  color: THREE.Color;
};

type Instance = {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotation?: number;
  color?: THREE.ColorRepresentation;
};

const lakes: Lake[] = [
  { name: "UPSTREAM RESERVOIR", x: -126, z: 63, rx: 27, rz: 19, rotation: -0.25 },
  { name: "UPPER TANK", x: -64, z: 13, rx: 23, rz: 17, rotation: 0.24 },
  { name: "MID-CITY LAKE", x: 7, z: 49, rx: 26, rz: 19, rotation: -0.18 },
  { name: "EASTERN TANK", x: 67, z: -5, rx: 23, rz: 17, rotation: 0.3 },
  { name: "DOWNSTREAM LAKE", x: 126, z: -65, rx: 29, rz: 21, rotation: -0.2 },
];
const sensorCoordinates: [number, number][] = [
  [-137, 79], [-103, 70], [-72, 54], [-38, 42], [1, 38], [39, 20],
  [-116, 35], [-78, 20], [-37, 4], [11, -9], [62, -32], [101, -54],
];
const gatewayPosition: [number, number] = [137, -76];
const primaryRoute = [0, 1, 2, 3, 4, 5, 12];
const backupRoute = [0, 6, 7, 8, 9, 10, 11, 12];

const cityBounds = { x: 150, z: 117 };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function random(seed: number) {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function terrainHeight(x: number, z: number) {
  const broadHills = Math.sin(x * 0.035 + z * 0.022) * 0.85;
  const softRidges = Math.cos(z * 0.075 - x * 0.03) * 0.38;
  const elevation = Math.sin((x + z) * 0.13) * 0.12;
  const horizonHills = Math.max(0, (z + 32) / 78) * Math.sin(x * 0.105) * 2.1;
  return broadHills + softRidges + elevation + horizonHills;
}

function isNearLake(x: number, z: number, padding = 0) {
  return lakes.some((lake) => {
    const dx = x - lake.x;
    const dz = z - lake.z;
    const cosine = Math.cos(lake.rotation);
    const sine = Math.sin(lake.rotation);
    const localX = dx * cosine + dz * sine;
    const localZ = -dx * sine + dz * cosine;
    const rx = lake.rx + padding;
    const rz = lake.rz + padding;
    return (localX * localX) / (rx * rx) + (localZ * localZ) / (rz * rz) < 1;
  });
}

function makeTerrain() {
  const geometry = new THREE.PlaneGeometry(600, 480, 180, 144);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const colors: number[] = [];
  const low = new THREE.Color("#52634f");
  const high = new THREE.Color("#777a61");
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const height = terrainHeight(x, z);
    positions.setY(i, height - 0.2);
    const blend = clamp((height + 1.5) / 4.4, 0, 1);
    const color = low.clone().lerp(high, blend).multiplyScalar(0.96 + random(i) * 0.08);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function makeRibbon(points: THREE.Vector3[], width: number) {
  const curve = new THREE.CatmullRomCurve3(points);
  const sampled = curve.getPoints(Math.max(8, Math.ceil(curve.getLength() * 1.4)));
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < sampled.length; i += 1) {
    const tangent = curve.getTangentAt(i / (sampled.length - 1));
    const side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize().multiplyScalar(width / 2);
    const point = sampled[i];
    vertices.push(point.x + side.x, point.y, point.z + side.z);
    vertices.push(point.x - side.x, point.y, point.z - side.z);
    if (i < sampled.length - 1) {
      const current = i * 2;
      indices.push(current, current + 2, current + 1, current + 1, current + 2, current + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createRoadPaths() {
  const paths: { points: THREE.Vector3[]; width: number; arterial: boolean }[] = [];
  const roads = [
    ...Array.from({ length: 31 }, (_, index) => ({ axis: "x" as const, value: -150 + index * 10 })),
    ...Array.from({ length: 25 }, (_, index) => ({ axis: "z" as const, value: -120 + index * 10 })),
  ];

  roads.forEach(({ axis, value }) => {
    const from = axis === "x" ? -cityBounds.x : -cityBounds.z;
    const to = axis === "x" ? cityBounds.x : cityBounds.z;
    const points: THREE.Vector3[] = [];
    let active: THREE.Vector3[] = [];
    for (let coordinate = from; coordinate <= to + 0.1; coordinate += 2) {
      const x = axis === "x" ? coordinate : value;
      const z = axis === "x" ? value : coordinate;
      if (isNearLake(x, z, 0.8)) {
        if (active.length > 1) points.push(...active);
        active = [];
        continue;
      }
      active.push(new THREE.Vector3(x, terrainHeight(x, z) + 0.035, z));
      if (active.length > 1 && (coordinate === to || isNearLake(axis === "x" ? coordinate + 2 : value, axis === "x" ? value : coordinate + 2, 0.8))) {
        points.push(...active);
        active = [];
      }
    }
    if (active.length > 1) points.push(...active);
    const width = Math.abs(value % 20) < 0.1 ? 2.15 : 0.92;
    const segments: THREE.Vector3[][] = [];
    let segment: THREE.Vector3[] = [];
    for (const point of points) {
      if (segment.length && point.distanceTo(segment[segment.length - 1]) > 3) {
        if (segment.length > 1) segments.push(segment);
        segment = [];
      }
      segment.push(point);
    }
    if (segment.length > 1) segments.push(segment);
    segments.forEach((roadPoints) => paths.push({ points: roadPoints, width, arterial: width > 1 }));
  });
  return paths;
}

function createBuildings() {
  const buildings: Building[] = [];
  const palette = ["#9a9b91", "#a9a69a", "#727d80", "#b2aa98", "#68767c", "#898f88", "#9d8c7c"];
  let index = 0;
  for (let x = -148; x <= 148; x += 4.2) {
    for (let z = -115; z <= 115; z += 4.2) {
      const id = index + 1;
      index += 1;
      const px = x + (random(id * 1.7) - 0.5) * 1.6;
      const pz = z + (random(id * 3.1) - 0.5) * 1.6;
      const xRemainder = ((px + 150) % 10 + 10) % 10;
      const zRemainder = ((pz + 120) % 10 + 10) % 10;
      const roadX = Math.min(xRemainder, 10 - xRemainder);
      const roadZ = Math.min(zRemainder, 10 - zRemainder);
      if (roadX < 1.6 || roadZ < 1.6 || isNearLake(px, pz, 2)) continue;
      const centrality = Math.max(0, 1 - Math.hypot(px + 6, pz - 2) / 118);
      const heightNoise = random(id * 7.2);
      const highRiseChance = random(id * 9.4);
      let height = 3.2 + heightNoise * 5.3 + centrality * 9;
      if (highRiseChance > 0.97) height += 18 + random(id * 2.8) * 16;
      if (highRiseChance < 0.12) height *= 0.48;
      const width = 2.25 + random(id * 4.2) * 1.45;
      const depth = 2.15 + random(id * 5.9) * 1.5;
      const type = Math.floor(random(id * 11.6) * 3);
      buildings.push({
        x: px,
        z: pz,
        width,
        depth,
        height,
        rotation: (random(id * 13.5) - 0.5) * 0.13,
        type,
        color: new THREE.Color(palette[Math.floor(random(id * 17.2) * palette.length)]),
      });
    }
  }
  return buildings;
}

function LabelSprite({ label, markerColor = "#69c9df" }: { label: string; markerColor?: string }) {
  const { texture, width } = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 96;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Unable to create the lake-label canvas.");
    context.fillStyle = "rgba(22, 43, 46, 0.88)";
    context.strokeStyle = "rgba(196, 226, 220, 0.7)";
    context.lineWidth = 3;
    context.beginPath();
    context.roundRect(2, 2, 508, 92, 12);
    context.fill();
    context.stroke();
    context.fillStyle = markerColor;
    context.shadowColor = markerColor;
    context.shadowBlur = 12;
    context.beginPath();
    context.arc(29, 48, 9, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    context.fillStyle = "#eff5e9";
    context.font = "600 25px Segoe UI, Arial, sans-serif";
    context.textBaseline = "middle";
    context.letterSpacing = "2px";
    context.fillText(label, 52, 49, 438);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.minFilter = THREE.LinearFilter;
    map.magFilter = THREE.LinearFilter;
    return { texture: map, width: Math.min(25, label.length * 0.58 + 3.2) };
  }, [label, markerColor]);

  return (
    <sprite scale={[width, 2.1, 1]}>
      <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false} />
    </sprite>
  );
}

function createBuildingInstances(buildings: Building[], types: number[]) {
  return buildings.filter((building) => types.includes(building.type)).map((building) => ({
    x: building.x,
    y: terrainHeight(building.x, building.z) + building.height / 2 - 0.12,
    z: building.z,
    sx: building.width,
    sy: building.height,
    sz: building.depth,
    rotation: building.rotation,
    color: building.color,
  }));
}

function createWindowInstances(buildings: Building[]) {
  const lit: Instance[] = [];
  const unlit: Instance[] = [];
  buildings.forEach((building, buildingIndex) => {
    const floors = Math.min(20, Math.floor(building.height / 0.9));
    const columns = Math.max(1, Math.floor(building.width / 0.62));
    const depthColumns = Math.max(1, Math.floor(building.depth / 0.62));
    const cosine = Math.cos(building.rotation);
    const sine = Math.sin(building.rotation);
    const addWindow = (localX: number, localY: number, localZ: number, face: number, seed: number) => {
      const choice = random(seed);
      const window: Instance = {
        x: building.x + localX * cosine + localZ * sine,
        y: terrainHeight(building.x, building.z) - 0.12 + localY,
        z: building.z - localX * sine + localZ * cosine,
        sx: 0.36,
        sy: 0.27,
        sz: 1,
        rotation: building.rotation + face,
      };
      (choice > 0.73 ? lit : unlit).push(window);
    };
    for (let floor = 0; floor < floors; floor += 1) {
      const y = 0.55 + floor * (building.height / floors);
      for (let column = 0; column < columns; column += 1) {
        const x = (column - (columns - 1) / 2) * (building.width / (columns + 0.35));
        const frontZ = building.depth / 2 + 0.018;
        addWindow(x, y, frontZ, 0, buildingIndex * 131 + floor * 11 + column);
        addWindow(x, y, -frontZ, Math.PI, buildingIndex * 137 + floor * 13 + column);
      }
      for (let column = 0; column < depthColumns; column += 1) {
        const z = (column - (depthColumns - 1) / 2) * (building.depth / (depthColumns + 0.35));
        const sideX = building.width / 2 + 0.018;
        addWindow(sideX, y, z, Math.PI / 2, buildingIndex * 149 + floor * 17 + column);
        addWindow(-sideX, y, z, -Math.PI / 2, buildingIndex * 151 + floor * 19 + column);
      }
    }
  });
  return { lit, unlit };
}

function createTreeInstances() {
  const trunks: Instance[] = [];
  const crowns: Instance[] = [];
  const treeColors = ["#52694c", "#64784f", "#718159", "#566f5d", "#7d8156"];
  for (let i = 0; i < 4350; i += 1) {
    const x = (random(i * 1.23 + 4) - 0.5) * 300;
    const z = (random(i * 1.97 + 8) - 0.5) * 234;
    if (isNearLake(x, z, -1.3)) continue;
    if (Math.abs(x % 10) < 1 || Math.abs(z % 10) < 1) continue;
    const size = 0.65 + random(i * 3.2 + 1) * 0.78;
    const y = terrainHeight(x, z);
    trunks.push({ x, y: y + size * 0.72, z, sx: size * 0.17, sy: size * 0.75, sz: size * 0.17, color: "#695941" });
    crowns.push({
      x,
      y: y + size * 1.45,
      z,
      sx: size * (0.66 + random(i * 4.6) * 0.15),
      sy: size * (0.76 + random(i * 6.7) * 0.17),
      sz: size * (0.66 + random(i * 5.5) * 0.15),
      color: treeColors[Math.floor(random(i * 8.8) * treeColors.length)],
    });
  }
  return { trunks, crowns };
}

function createCityLights() {
  const lights: Instance[] = [];
  for (let x = -148; x <= 148; x += 10) {
    for (let z = -115; z <= 115; z += 10) {
      const seed = x * 13 + z * 5;
      if (isNearLake(x, z, 1) || random(seed + 12) < 0.26) continue;
      const offsetX = random(seed + 7) - 0.5;
      const offsetZ = random(seed + 9) - 0.5;
      const px = x + offsetX * 5.8;
      const pz = z + offsetZ * 5.8;
      const py = terrainHeight(px, pz);
      const rotation = (random(seed + 18) - 0.5) * 0.25;
      lights.push({ x: px, y: py + 1.9, z: pz, sx: 0.09, sy: 3.5, sz: 0.09, color: "#66716d" });
      lights.push({ x: px, y: py + 3.55, z: pz, sx: 0.95, sy: 0.075, sz: 0.075, rotation, color: "#77827b" });
    }
  }
  return lights;
}

function Instances({
  items,
  geometry,
  material,
  castShadow = false,
  receiveShadow = false,
}: {
  items: Instance[];
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  castShadow?: boolean;
  receiveShadow?: boolean;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const color = useMemo(() => new THREE.Color(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    items.forEach((item, index) => {
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.rotation ?? 0, 0);
      dummy.scale.set(item.sx, item.sy, item.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      if (item.color) mesh.setColorAt(index, color.set(item.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [color, dummy, items]);
  return (
    <instancedMesh ref={meshRef} args={[geometry, material, items.length]} castShadow={castShadow} receiveShadow={receiveShadow} frustumCulled />
  );
}

function BuildingDistrict({ buildings }: { buildings: Building[] }) {
  const buildingGeometry = useMemo(() => [
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1),
    new THREE.CylinderGeometry(0.42, 0.5, 1, 4, 1, false, Math.PI / 4),
  ], []);
  const buildingMaterials = useMemo(() => [
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.52, metalness: 0.17 }),
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.48, metalness: 0.22 }),
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.42, metalness: 0.28 }),
  ], []);
  const batches = useMemo(() => [0, 1, 2].map((type) => createBuildingInstances(buildings, [type])), [buildings]);
  const windows = useMemo(() => createWindowInstances(buildings), [buildings]);
  const windowGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const unlitWindowMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: "#354751", roughness: 0.32, metalness: 0.42 }), []);
  const litWindowMaterial = useMemo(() => new THREE.MeshStandardMaterial({
    color: "#f6d79d",
    emissive: "#c58236",
    emissiveIntensity: 0.52,
    roughness: 0.3,
    metalness: 0.12,
  }), []);
  const rooftopDetails = useMemo(() => buildings.filter((_, index) => random(index * 23 + 51) > 0.72).map((building, index) => ({
    x: building.x + (random(index * 5) - 0.5) * building.width * 0.45,
    y: terrainHeight(building.x, building.z) + building.height + 0.15,
    z: building.z + (random(index * 9) - 0.5) * building.depth * 0.45,
    sx: 0.6 + random(index * 11) * 0.7,
    sy: 0.28 + random(index * 13) * 0.25,
    sz: 0.48 + random(index * 17) * 0.6,
    color: "#707c7d",
  })), [buildings]);
  const roofGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const roofMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.76 }), []);

  return (
    <group>
      {buildingGeometry.map((geometry, index) => (
        <Instances key={index} items={batches[index]} geometry={geometry} material={buildingMaterials[index]} castShadow receiveShadow />
      ))}
      <Instances items={windows.unlit} geometry={windowGeometry} material={unlitWindowMaterial} />
      <Instances items={windows.lit} geometry={windowGeometry} material={litWindowMaterial} />
      <Instances items={rooftopDetails} geometry={roofGeometry} material={roofMaterial} />
    </group>
  );
}

function RoadNetwork() {
  const roads = useMemo(() => createRoadPaths(), []);
  const markerInstances = useMemo(() => {
    const markers: Instance[] = [];
    roads.forEach((road, roadIndex) => {
      if (!road.arterial) return;
      for (let i = 1; i < road.points.length - 1; i += 5) {
        const point = road.points[i];
        const next = road.points[i + 1];
        const angle = Math.atan2(next.x - point.x, next.z - point.z);
        markers.push({ x: point.x, y: point.y + 0.027, z: point.z, sx: 0.12, sy: 0.025, sz: 0.82, rotation: angle, color: "#b9a875" });
      }
      if (roadIndex % 3 === 0) {
        const point = road.points[Math.floor(road.points.length / 2)];
        markers.push({ x: point.x, y: point.y + 0.045, z: point.z, sx: 2.8, sy: 0.025, sz: 0.12, color: "#e1d6b7" });
      }
    });
    return markers;
  }, [roads]);
  const markingGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const markingMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.66 }), []);

  return (
    <group>
      {roads.map((road, index) => (
        <mesh key={index} geometry={makeRibbon(road.points, road.width)} receiveShadow>
          <meshStandardMaterial color={road.arterial ? "#333a3d" : "#404749"} roughness={0.92} metalness={0.02} />
        </mesh>
      ))}
      <Instances items={markerInstances} geometry={markingGeometry} material={markingMaterial} />
      <Flyover />
    </group>
  );
}

function Flyover() {
  const deck = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const supports = useMemo(() => {
    const items: Instance[] = [];
    for (let index = 0; index < 11; index += 1) {
      const x = -132 + index * 26.4;
      const z = 17 + x * 0.23;
      items.push({
        x,
        y: 1.25 + terrainHeight(x, z) / 2,
        z,
        sx: 0.5,
        sy: 2.7,
        sz: 0.58,
        color: "#777b76",
      });
    }
    return items;
  }, []);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.82 }), []);
  return (
    <group>
      <mesh position={[0, 2.8, 17]} rotation={[0, -0.23, 0]} scale={[100, 0.48, 3.4]} geometry={deck} castShadow receiveShadow>
        <meshStandardMaterial color="#41494b" roughness={0.77} metalness={0.12} />
      </mesh>
      <mesh position={[0, 3.08, 17]} rotation={[0, -0.23, 0]} scale={[100, 0.1, 0.16]} geometry={deck}>
        <meshStandardMaterial color="#c0ab78" roughness={0.55} />
      </mesh>
      <Instances items={supports} geometry={deck} material={material} castShadow />
    </group>
  );
}

function LakeWater({ lake, index }: { lake: Lake; index: number }) {
  const ringCount = 72;
  const geometry = useMemo(() => {
    const vertices = [0, 0, 0];
    const indices: number[] = [];
    const variation: number[] = [];
    for (let i = 0; i < ringCount; i += 1) {
      const angle = (i / ringCount) * Math.PI * 2;
      const wave = 1 + Math.sin(angle * 3 + index) * 0.055 + Math.sin(angle * 7 + index * 2.2) * 0.028;
      const x = Math.cos(angle) * lake.rx * wave;
      const z = Math.sin(angle) * lake.rz * wave;
      vertices.push(x, Math.sin(angle * 5 + index) * 0.035, z);
      variation.push(Math.cos(angle * 3) * 0.08 + 0.45);
      if (i > 0) indices.push(0, i, i + 1);
    }
    indices.push(0, ringCount, 1);
    const water = new THREE.BufferGeometry();
    water.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    water.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: ringCount + 1 }, (_, i) => {
      const value = i === 0 ? 0.55 : variation[i - 1];
      return [0.09 + value * 0.08, 0.34 + value * 0.15, 0.44 + value * 0.16];
    }).flat(), 3));
    water.setIndex(indices);
    water.computeVertexNormals();
    return water;
  }, [index, lake.rx, lake.rz]);
  const shoreline = useMemo(() => {
    const points = Array.from({ length: ringCount + 1 }, (_, i) => {
      const angle = (i / ringCount) * Math.PI * 2;
      const wave = 1 + Math.sin(angle * 3 + index) * 0.055 + Math.sin(angle * 7 + index * 2.2) * 0.028;
      return new THREE.Vector3(Math.cos(angle) * lake.rx * wave, 0.14, Math.sin(angle) * lake.rz * wave);
    });
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 120, 0.22, 5, false);
  }, [index, lake.rx, lake.rz]);
  const material = useMemo(() => new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.16,
    metalness: 0.2,
    emissive: "#0c4253",
    emissiveIntensity: 0.24,
    side: THREE.DoubleSide,
  }), []);

  return (
    <group position={[lake.x, 2.15, lake.z]} rotation={[0, lake.rotation, 0]}>
      <mesh geometry={geometry} material={material} receiveShadow />
      <mesh geometry={shoreline}>
        <meshStandardMaterial color="#7a8060" roughness={0.97} />
      </mesh>
      <group position={[0, 0.8, 0]}>
        <LabelSprite label={lake.name} />
      </group>
    </group>
  );
}

function Waterways() {
  const ribbons = useMemo(() => {
    const channels: { geometry: THREE.BufferGeometry; points: THREE.Vector3[] }[] = [];
    for (let index = 0; index < lakes.length - 1; index += 1) {
      const from = lakes[index];
      const to = lakes[index + 1];
      const directionX = to.x - from.x;
      const directionZ = to.z - from.z;
      const distance = Math.hypot(directionX, directionZ);
      const shoreFraction = (lake: Lake, direction: number[]) => {
        const cosine = Math.cos(lake.rotation);
        const sine = Math.sin(lake.rotation);
        const localX = direction[0] * cosine + direction[1] * sine;
        const localZ = -direction[0] * sine + direction[1] * cosine;
        const radius = 1 / Math.sqrt((localX * localX) / (lake.rx * lake.rx) + (localZ * localZ) / (lake.rz * lake.rz));
        return Math.min(radius / distance, 0.43);
      };
      const startFraction = shoreFraction(from, [directionX / distance, directionZ / distance]) * 0.94;
      const endFraction = 1 - shoreFraction(to, [-directionX / distance, -directionZ / distance]) * 0.94;
      const startX = from.x + directionX * startFraction;
      const startZ = from.z + directionZ * startFraction;
      const endX = from.x + directionX * endFraction;
      const endZ = from.z + directionZ * endFraction;
      const middleX = (from.x + to.x) / 2 + (index % 2 === 0 ? 2 : -2);
      const middleZ = (from.z + to.z) / 2 + (index % 2 === 0 ? -1.5 : 1.5);
      const points = [
        new THREE.Vector3(startX, 2.24, startZ),
        new THREE.Vector3((startX * 2 + middleX) / 3, 2.23, (startZ * 2 + middleZ) / 3),
        new THREE.Vector3(middleX, 2.2, middleZ),
        new THREE.Vector3((endX * 2 + middleX) / 3, 2.17, (endZ * 2 + middleZ) / 3),
        new THREE.Vector3(endX, 2.15, endZ),
      ];
      channels.push({ geometry: makeRibbon(points, 3.6), points });
    }
    return channels;
  }, []);
  const flowMarkers = useMemo(() => {
    const markers: Instance[] = [];
    ribbons.forEach(({ points }, index) => {
      const point = points[Math.floor(points.length * 0.65)];
      const next = points[Math.floor(points.length * 0.7)];
      if (!point || !next) return;
      markers.push({
        x: point.x,
        y: point.y + 0.07,
        z: point.z,
        sx: 0.42,
        sy: 0.14,
        sz: 0.5,
        rotation: Math.atan2(next.x - point.x, next.z - point.z),
        color: index % 2 ? "#87d1dd" : "#a1dce5",
      });
    });
    return markers;
  }, [ribbons]);
  const arrowGeometry = useMemo(() => {
    const geometry = new THREE.ConeGeometry(0.32, 0.8, 3);
    geometry.rotateX(Math.PI / 2);
    return geometry;
  }, []);
  const arrowMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#227c9d", emissiveIntensity: 0.42 }), []);
  return (
    <group>
      {ribbons.map(({ geometry }, index) => (
        <mesh key={index} geometry={geometry}>
          <meshStandardMaterial color="#168fae" roughness={0.18} metalness={0.16} emissive="#08718b" emissiveIntensity={0.48} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <Instances items={flowMarkers} geometry={arrowGeometry} material={arrowMaterial} />
    </group>
  );
}

function Vegetation() {
  const trees = useMemo(createTreeInstances, []);
  const trunkGeometry = useMemo(() => new THREE.CylinderGeometry(0.56, 0.8, 1, 6), []);
  const canopyGeometry = useMemo(() => new THREE.IcosahedronGeometry(0.7, 1), []);
  const trunkMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95 }), []);
  const canopyMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.88 }), []);
  return (
    <group>
      <Instances items={trees.trunks} geometry={trunkGeometry} material={trunkMaterial} castShadow />
      <Instances items={trees.crowns} geometry={canopyGeometry} material={canopyMaterial} castShadow />
    </group>
  );
}

function StreetLighting() {
  const lights = useMemo(createCityLights, []);
  const geometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.75 }), []);
  const bulbs = useMemo(() => lights.filter((_, index) => index % 2 === 1).map((item) => ({
    ...item,
    x: item.x + item.sx * 0.25,
    y: item.y + 0.1,
    z: item.z,
    sx: 0.18,
    sy: 0.14,
    sz: 0.18,
    color: "#f3d09a",
  })), [lights]);
  const bulbMaterial = useMemo(() => new THREE.MeshStandardMaterial({
    color: "#ffd997",
    emissive: "#ffb94e",
    emissiveIntensity: 1.1,
    roughness: 0.4,
  }), []);
  return (
    <group>
      <Instances items={lights} geometry={geometry} material={material} />
      <Instances items={bulbs} geometry={geometry} material={bulbMaterial} />
    </group>
  );
}

function SensorNodes({
  buildings,
  failedNodes,
  onToggleNode,
}: {
  buildings: Building[];
  failedNodes: number[];
  onToggleNode: (node: number) => void;
}) {
  const nodes = sensorCoordinates;
  const gateway = gatewayPosition;
  const roofHeight = (x: number, z: number) => {
    let nearest: Building | undefined;
    let nearestDistance = Infinity;
    buildings.forEach((building) => {
      const distance = Math.hypot(building.x - x, building.z - z);
      if (distance < nearestDistance) {
        nearest = building;
        nearestDistance = distance;
      }
    });
    if (nearest && nearestDistance < 5.2) {
      return terrainHeight(nearest.x, nearest.z) + nearest.height + 1.1;
    }
    return terrainHeight(x, z) + 2.2;
  };
  return (
    <group>
      {nodes.map(([x, z], index) => {
        const isFailed = failedNodes.includes(index);
        const y = roofHeight(x, z);
        return (
          <group
            key={index}
            position={[x, y, z]}
            onClick={(event) => {
              event.stopPropagation();
              onToggleNode(index);
            }}
            onPointerOver={() => { document.body.style.cursor = "pointer"; }}
            onPointerOut={() => { document.body.style.cursor = ""; }}
          >
            <mesh position={[0, 0.9, 0]}>
              <sphereGeometry args={[2.8, 12, 8]} />
              <meshBasicMaterial color={isFailed ? "#ff655f" : "#6affaa"} transparent opacity={0.12} depthWrite={false} />
            </mesh>
            <mesh>
              <cylinderGeometry args={[0.065, 0.09, 1.2, 6]} />
              <meshStandardMaterial color={isFailed ? "#c6665f" : "#85928a"} metalness={0.5} roughness={0.4} />
            </mesh>
            <mesh position={[0, 0.68, 0]}>
              <sphereGeometry args={[0.62, 16, 12]} />
              <meshBasicMaterial
                color={isFailed ? "#ff6158" : "#88ffb4"}
                toneMapped={false}
              />
            </mesh>
            <mesh position={[0, 0.68, 0]}>
              <torusGeometry args={[1.02, 0.065, 8, 32]} />
              <meshBasicMaterial color={isFailed ? "#ff655f" : "#58ffab"} toneMapped={false} />
            </mesh>
            <group position={[0, 2.3, 0]}>
              <LabelSprite
                label={`R${String(index + 1).padStart(2, "0")} ${isFailed ? "OFFLINE" : index < 6 ? "PRIMARY" : "BACKUP"}`}
                markerColor={isFailed ? "#ff625c" : index < 6 ? "#65efa6" : "#ffbc68"}
              />
            </group>
          </group>
        );
      })}
      <group position={[gateway[0], roofHeight(gateway[0], gateway[1]) + 0.5, gateway[1]]}>
        <mesh>
          <cylinderGeometry args={[0.07, 0.11, 1, 8]} />
          <meshStandardMaterial color="#b4a57b" metalness={0.52} roughness={0.38} />
        </mesh>
        <mesh position={[0, 0.55, 0]}>
          <octahedronGeometry args={[0.94, 1]} />
          <meshBasicMaterial color="#ffc26e" toneMapped={false} />
        </mesh>
        <group position={[0, 1.15, 0]}>
          <LabelSprite label="DOWNSTREAM GATEWAY" markerColor="#f6bc75" />
        </group>
      </group>
    </group>
  );
}

function MeshLinks({
  buildings,
  failedNodes,
  rainActive,
  rainSeconds,
  failoverAt,
}: {
  buildings: Building[];
  failedNodes: number[];
  rainActive: boolean;
  rainSeconds: number;
  failoverAt: number | null;
}) {
  const { primaryPoints, backupPoints } = useMemo(() => {
    const networkSites = [
      ...sensorCoordinates.map(([x, z]) => ({ x, z })),
      { x: gatewayPosition[0], z: gatewayPosition[1] },
    ].map(({ x, z }) => {
      let nearest: Building | undefined;
      let distance = Infinity;
      buildings.forEach((building) => {
        const candidate = Math.hypot(building.x - x, building.z - z);
        if (candidate < distance) {
          nearest = building;
          distance = candidate;
        }
      });
      return new THREE.Vector3(x, nearest ? terrainHeight(nearest.x, nearest.z) + nearest.height + 1.8 : terrainHeight(x, z) + 2.5, z);
    });
    const makeRoute = (route: number[]) => route.map((index) => networkSites[index]);
    return {
      primaryPoints: makeRoute(primaryRoute),
      backupPoints: makeRoute(backupRoute),
    };
  }, [buildings]);
  const makeRouteGeometry = (points: THREE.Vector3[]) => {
    const positions: number[] = [];
    const indices: number[] = [];
    for (let index = 0; index < points.length - 1; index += 1) {
      const from = points[index];
      const to = points[index + 1];
      const midpoint = from.clone().lerp(to, 0.5);
      midpoint.y += 10;
      const curve = new THREE.QuadraticBezierCurve3(from, midpoint, to);
      const tube = new THREE.TubeGeometry(curve, 18, 0.82, 6, false);
      const vertexOffset = positions.length / 3;
      positions.push(...Array.from(tube.attributes.position.array));
      const tubeIndices = tube.index?.array;
      if (tubeIndices) {
        for (const tubeIndex of tubeIndices) indices.push(vertexOffset + tubeIndex);
      }
      tube.dispose();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  };
  const primaryGeometry = useMemo(() => makeRouteGeometry(primaryPoints), [primaryPoints]);
  const backupGeometry = useMemo(() => makeRouteGeometry(backupPoints), [backupPoints]);
  const packetRefs = useRef<(THREE.Mesh | null)[]>([]);
  const packetGeometry = useMemo(() => new THREE.SphereGeometry(1, 12, 8), []);
  const primaryPacketMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: "#b6ffd2", toneMapped: false, depthTest: false }), []);
  const backupPacketMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ffd18b", toneMapped: false, depthTest: false }), []);
  const alertPacketMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: "#e5fbff", toneMapped: false, depthTest: false }), []);
  const routeAOffline = failedNodes.some((node) => primaryRoute.includes(node));
  const routeBOffline = failedNodes.some((node) => backupRoute.includes(node));

  useFrame(({ clock }) => {
    const time = clock.getElapsedTime();
    packetRefs.current.forEach((packet, index) => {
      if (!packet) return;
      const failoverActive = routeAOffline && !routeBOffline;
      const route = index === 1 || (index === 2 && failoverActive) ? backupPoints : primaryPoints;
      const routeUnavailable = index === 0
        ? routeAOffline
        : index === 1
          ? !failoverActive || routeBOffline
          : !rainActive || (routeAOffline && routeBOffline);
      const progress = index === 2
        ? Math.min(routeAOffline && failoverAt !== null
          ? Math.max(0, rainSeconds - failoverAt) / 8
          : rainSeconds / 12, 1)
        : (time * 0.08 + index * 0.48) % 1;
      const position = sampleRoute(route, progress);
      packet.position.copy(position);
      packet.visible = !routeUnavailable;
    });
  });

  return (
    <group>
      <mesh geometry={primaryGeometry} renderOrder={4}>
        <meshBasicMaterial color={routeAOffline ? "#ff625c" : "#55f2a4"} transparent opacity={0.98} depthTest={false} toneMapped={false} />
      </mesh>
      {routeAOffline && <mesh geometry={backupGeometry} renderOrder={5}>
        <meshBasicMaterial color={routeBOffline ? "#ff625c" : routeAOffline ? "#55f2a4" : "#ffc06c"} transparent opacity={0.98} depthTest={false} toneMapped={false} />
      </mesh>}
      {Array.from({ length: 3 }, (_, index) => (
        <mesh
          key={index}
          ref={(mesh) => { packetRefs.current[index] = mesh; }}
          geometry={packetGeometry}
          material={index === 0 ? primaryPacketMaterial : index === 1 ? backupPacketMaterial : alertPacketMaterial}
          scale={index === 2 ? 2.7 : 1.65}
          renderOrder={6}
        />
      ))}
    </group>
  );
}

function sampleRoute(points: THREE.Vector3[], progress: number) {
  const lengths = points.slice(0, -1).map((point, index) => point.distanceTo(points[index + 1]));
  const totalLength = lengths.reduce((sum, length) => sum + length, 0);
  let distance = progress * totalLength;
  for (let index = 0; index < lengths.length; index += 1) {
    if (distance <= lengths[index]) {
      const localProgress = distance / lengths[index];
      const point = points[index].clone().lerp(points[index + 1], localProgress);
      point.y += Math.sin(localProgress * Math.PI) * 10 + 1.6;
      return point;
    }
    distance -= lengths[index];
  }
  return points[points.length - 1].clone();
}

function HeavyRain({ active, rainSeconds }: { active: boolean; rainSeconds: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const drops = useMemo(() => Array.from({ length: 1800 }, (_, index) => ({
    x: (random(index * 2.83 + 48) - 0.5) * 330,
    y: 38 + random(index * 5.17 + 3) * 104,
    z: (random(index * 3.19 + 21) - 0.5) * 264,
    speed: 72 + random(index * 7.31 + 14) * 78,
  })), []);
  const rainMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    color: "#f1fbff",
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    depthTest: false,
  }), []);
  const rainGeometry = useMemo(() => new THREE.BoxGeometry(0.16, 4.5, 0.16), []);

  useFrame((_, delta) => {
    if (!active || !mesh.current) return;
    const instance = mesh.current;
    drops.forEach((drop, index) => {
      drop.y -= drop.speed * Math.min(delta, 0.05);
      if (drop.y < 0.6) drop.y = 66 + random(index * 1.7 + Math.floor(performance.now() / 120)) * 90;
      dummy.position.set(drop.x - drop.y * 0.045, drop.y, drop.z + drop.y * 0.025);
      dummy.rotation.set(0, 0, -0.08);
      dummy.updateMatrix();
      instance.setMatrixAt(index, dummy.matrix);
    });
    instance.instanceMatrix.needsUpdate = true;
  });

  if (!active) return null;
  return (
    <group>
      <instancedMesh ref={mesh} args={[rainGeometry, rainMaterial, drops.length]} frustumCulled={false} />
      {lakes.map((lake) => (
        <FloodExtent key={lake.name} lake={lake} rainSeconds={rainSeconds} />
      ))}
    </group>
  );
}

function FloodExtent({ lake, rainSeconds }: { lake: Lake; rainSeconds: number }) {
  const surface = useRef<THREE.Mesh>(null);
  const geometry = useMemo(() => new THREE.CircleGeometry(1, 64), []);
  const material = useMemo(() => new THREE.MeshBasicMaterial({
    color: "#45bcd2",
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    side: THREE.DoubleSide,
  }), []);
  useFrame(() => {
    if (!surface.current) return;
    const floodLevel = THREE.MathUtils.clamp(rainSeconds / 8, 0, 1);
    const scale = 1 + floodLevel * 1.35;
    surface.current.scale.set(scale * lake.rx, scale * lake.rz, 1);
    const floodMaterial = surface.current.material as THREE.MeshBasicMaterial;
    floodMaterial.opacity = 0.22 + floodLevel * 0.3;
  });
  return (
    <mesh
      ref={surface}
      position={[lake.x, 2.36, lake.z]}
      rotation={[-Math.PI / 2, 0, lake.rotation]}
      geometry={geometry}
      material={material}
    />
  );
}

function DistantHills() {
  const hills = useMemo(() => Array.from({ length: 15 }, (_, index) => {
    const x = -237 + index * 33.75;
    const z = -198 - random(index * 2.2) * 21;
    return {
      x,
      z,
      sx: 28 + random(index * 3.1) * 30,
      sy: 3 + random(index * 5.2) * 6,
      sz: 22 + random(index * 8.1) * 27,
      color: ["#64715d", "#737764", "#687362", "#7c7965"][index % 4],
    };
  }), []);
  const geometry = useMemo(() => new THREE.SphereGeometry(1, 24, 16), []);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1 }), []);
  return <Instances items={hills.map((hill) => ({ ...hill, y: terrainHeight(hill.x, hill.z) + hill.sy * 0.82 }))} geometry={geometry} material={material} />;
}

export function CityScene({
  rainActive,
  rainSeconds,
  failedNodes,
  onToggleNode,
  failoverAt,
}: {
  rainActive: boolean;
  rainSeconds: number;
  failedNodes: number[];
  onToggleNode: (node: number) => void;
  failoverAt: number | null;
}) {
  const terrain = useMemo(makeTerrain, []);
  const buildings = useMemo(createBuildings, []);
  const roadbed = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), []);

  return (
    <>
      <color attach="background" args={["#a4b8c2"]} />
      <fog attach="fog" args={["#a4b8c2", 520, 1450]} />
      <hemisphereLight args={["#dce8f1", "#485044", 1.7]} />
      <ambientLight intensity={0.45} />
      <directionalLight
        position={[-62, 90, 38]}
        color="#ffd6a2"
        intensity={2.2}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-90}
        shadow-camera-right={90}
        shadow-camera-top={90}
        shadow-camera-bottom={-90}
        shadow-bias={-0.00015}
      />
      <directionalLight position={[42, 36, -52]} color="#bdd8e5" intensity={0.7} />
      <mesh geometry={terrain} receiveShadow>
        <primitive object={roadbed} attach="material" />
      </mesh>
      <DistantHills />
      <RoadNetwork />
      <Vegetation />
      <BuildingDistrict buildings={buildings} />
      <StreetLighting />
      <Waterways />
      {lakes.map((lake, index) => <LakeWater key={lake.name} lake={lake} index={index} />)}
      <SensorNodes buildings={buildings} failedNodes={failedNodes} onToggleNode={onToggleNode} />
      <MeshLinks
        buildings={buildings}
        failedNodes={failedNodes}
        rainActive={rainActive}
        rainSeconds={rainSeconds}
        failoverAt={failoverAt}
      />
      <HeavyRain active={rainActive} rainSeconds={rainSeconds} />
    </>
  );
}
