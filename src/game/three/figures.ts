// Assemble articulated figures and pose their joints for walking, work and combat.

import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MaterialBank } from './materials';
import type { Team, UnitKind } from '../types';

export const trades = ['gardener', 'carpenter', 'porter', 'sweeper'] as const;
type Role = UnitKind | (typeof trades)[number] | 'crew';
const libraries = new WeakMap<MaterialBank, Map<string, T.Group>>();

function joint(parent: T.Group, name: string, x: number, y: number, z: number) {
  const part = new T.Group();
  part.name = name;
  part.position.set(x, y, z);
  parent.add(part);

  return part;
}

function sculpt(role: Role, team: Team, variety: number, mats: MaterialBank) {
  const root = new T.Group();
  const torso = joint(root, 'torso', 0, 0.86, 0);
  const head = joint(torso, 'head', 0, 0.64, 0);
  const civil = trades.some((t) => t === role);
  const skin = ['#c89572', '#946952', '#d6aa88', '#795443', '#ba8866'][variety % 5];
  const hair = ['#5b4233', '#895e48', '#c3b49c', '#403839'][variety % 4];
  const wool = civil
    ? ['#857357', '#607665', '#9c6552', '#687b89', '#867387'][variety % 5]
    : mats.teamBody[team].color;
  const trim = civil ? '#ccba91' : mats.teamAccent[team].color;
  const linen = '#d7c6a4';
  const iron = '#677783';
  const silver = '#a8b9b4';
  const brass = '#b99a5c';
  const hide = '#634d40';
  const oak = '#826548';
  const plate = role === 'grunt' || role === 'tough';
  const robed = ['laser', 'pyro', 'priest'].includes(role);

  // Merge pieces that move together, keeping each joint free to rotate.
  const bins = new Map<T.Group, T.BufferGeometry[]>();

  function add(
    part: T.Group,
    geo: T.BufferGeometry,
    color: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
  ) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv');
    g.translate(x, y, z);
    const rgb = new Float32Array(g.attributes.position.count * 3);
    const ink = new T.Color(color);
    for (let i = 0; i < rgb.length; i += 3) ink.toArray(rgb, i);
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    if (!bins.has(part)) bins.set(part, []);
    bins.get(part)!.push(g);
  }

  const oval = (
    p: T.Group,
    c: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => add(p, new T.SphereGeometry(1, 10, 7).scale(w, h, d), c, x, y, z);

  const turn = (
    p: T.Group,
    c: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    shape: number[][],
    depth = 1,
  ) =>
    add(
      p,
      new T.LatheGeometry(
        shape.map(([r, h]) => new T.Vector2(r, h)),
        12,
      ).scale(1, 1, depth),
      c,
      x,
      y,
      z,
    );

  const bar = (
    p: T.Group,
    c: T.ColorRepresentation,
    a: number[],
    b: number[],
    r: number,
    r2 = r,
  ) => {
    const from = new T.Vector3(...a);
    const to = new T.Vector3(...b);
    const delta = to.clone().sub(from);
    const geo = new T.CylinderGeometry(r2, r, delta.length(), 8);
    geo.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(T.Object3D.DEFAULT_UP, delta.normalize()),
    );
    const mid = from.lerp(to, 0.5);
    add(p, geo, c, mid.x, mid.y, mid.z);
  };

  const panel = (
    p: T.Group,
    c: T.ColorRepresentation,
    pts: number[][],
    z: number,
    depth = 0.024,
  ) => {
    const shape = new T.Shape(pts.map(([x, y]) => new T.Vector2(x, y)));
    add(p, new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), c, 0, 0, z);
  };

  function foldedCoat(
    p: T.Group,
    c: T.ColorRepresentation,
    low: number,
    radius: number,
    waist: number,
  ) {
    const points = [
      [0.01, low + 0.015],
      [radius, low],
      [radius * 0.91, low + 0.17],
      [waist, 0.13],
    ];

    const g = new T.LatheGeometry(
      points.map(([r, y]) => new T.Vector2(r, y)),
      24,
    );
    const pos = g.getAttribute('position');

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = pos.getY(i);
      const a = Math.atan2(x, z);
      const fold = (0.025 * Math.cos(8 * a) + 0.018 * Math.cos(5 * a + 0.5)) * (0.13 - y);
      const r = Math.hypot(x, z) + fold;

      pos.setXYZ(
        i,
        Math.sin(a) * r,
        y + 0.035 * Math.sin(3 * a + 0.5) * (0.13 - y),
        Math.cos(a) * r * 0.78,
      );
    }

    g.computeVertexNormals();
    add(p, g, c, 0, 0, 0);
  }

  const chest = role === 'tough' ? 0.232 : 0.197;
  turn(
    torso,
    plate ? iron : role === 'priest' ? linen : wool,
    0,
    0,
    0,
    [
      [0.147, -0.03],
      [0.144, 0.15],
      [chest, 0.4],
      [chest * 0.93, 0.49],
      [0.08, 0.54],
    ],
    0.71,
  );

  const hem = robed ? -0.53 : civil && variety % 2 === 1 ? -0.42 : -0.18;
  foldedCoat(
    torso,
    role === 'priest' ? linen : plate ? iron : wool,
    hem,
    robed ? 0.247 : 0.207,
    0.14,
  );

  if (plate) {
    const points =
      role === 'grunt'
        ? [
            [-0.11, 0.44],
            [0.1, 0.44],
            [0.092, 0.09],
            [0.115, -0.21],
            [0.019, -0.3],
            [-0.087, -0.23],
          ]
        : [
            [-0.16, 0.34],
            [-0.068, 0.45],
            [0.156, 0.14],
            [0.12, 0.072],
          ];

    panel(torso, wool, points, 0.127);

    for (const side of [-1, 1]) {
      oval(torso, silver, side * chest, 0.44, -0.002, 0.109, 0.097, 0.119);
      bar(
        torso,
        brass,
        [side * (chest - 0.057), 0.397, 0.083],
        [side * (chest + 0.066), 0.407, 0.082],
        0.012,
      );
    }

    if (role === 'tough')
      for (let i = 0; i < 3; i++)
        oval(torso, brass, -0.108 + i * 0.084, 0.34 - i * 0.079, 0.169, 0.023, 0.022, 0.012);
  } else if (role === 'laser' || role === 'priest') {
    const stole = role === 'priest' ? brass : trim;

    for (const side of [-1, 1]) {
      panel(
        torso,
        stole,
        [
          [side * 0.125, 0.44],
          [side * 0.059, 0.43],
          [side * 0.081, -0.44],
          [side * 0.149, -0.41],
        ],
        0.135,
      );

      for (let i = 0; i < 2; i++)
        bar(
          torso,
          role === 'priest' ? linen : brass,
          [side * 0.089, -0.37 + i * 0.057, 0.166],
          [side * 0.132, -0.36 + i * 0.057, 0.166],
          0.009,
        );
    }

    oval(torso, brass, 0, 0.37, 0.156, 0.033, 0.043, 0.012);
  }

  turn(
    torso,
    hide,
    0,
    0.12,
    0,
    [
      [0.147, -0.029],
      [0.15, 0.029],
    ],
    0.8,
  );

  bar(torso, civil ? linen : brass, [-0.16, 0.44, 0.071], [0.11, 0.1, 0.1], 0.023);
  if (!civil && role !== 'crew') {
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.071;
      panel(
        torso,
        i % 2 === 0 ? trim : wool,
        [
          [x - 0.04, 0.46],
          [x + 0.04, 0.48],
          [x * 1.34 + 0.055, -0.16],
          [x * 1.36, -0.24 - Math.abs(i) * 0.025],
          [x * 1.34 - 0.05, -0.18],
        ],
        -0.147 - Math.cos(i) * 0.024,
      );
    }
  }

  oval(torso, skin, 0, 0.54, 0, 0.065, 0.081, 0.065);
  oval(head, skin, 0, 0.027, 0.012, 0.096, 0.133, 0.091);
  oval(head, skin, 0, 0.019, 0.096, 0.026, 0.044, 0.028);

  for (const s of [-1, 1]) {
    oval(head, skin, s * 0.09, 0.025, 0.001, 0.022, 0.043, 0.023);
    oval(head, hair, s * 0.041, 0.056, 0.089, 0.023, 0.008, 0.009);
    oval(head, '#483e36', s * 0.039, 0.039, 0.093, 0.009, 0.009, 0.005);
  }

  if (role === 'tough' || role === 'porter' || role === 'laser') {
    oval(head, hair, 0, -0.044, 0.048, 0.083, 0.063, 0.058);
    oval(head, skin, 0, -0.015, 0.093, 0.042, 0.016, 0.012);
  }

  if (plate || role === 'crew') {
    turn(
      head,
      role === 'tough' ? iron : silver,
      0,
      0.07,
      0,
      [
        [0.108, -0.012],
        [0.117, 0.025],
        [0.098, 0.091],
        [0.031, 0.143],
        [0, 0.145],
      ],
      0.98,
    );

    turn(
      head,
      role === 'grunt' ? brass : hide,
      0,
      0.075,
      0,
      [
        [0.109, 0],
        [0.111, 0.021],
      ],
      1,
    );

    if (role === 'tough') {
      turn(
        head,
        iron,
        0,
        0.09,
        0,
        [
          [0.102, -0.022],
          [0.154, -0.015],
          [0.125, 0.015],
          [0.094, 0.056],
        ],
        1,
      );

      for (const side of [-1, 1]) oval(head, hide, side * 0.092, 0, 0, 0.021, 0.072, 0.06);
    }

    if (role === 'grunt') {
      for (const side of [-1, 1])
        oval(head, silver, side * 0.089, 0.005, -0.005, 0.02, 0.068, 0.061);
      bar(head, brass, [0, 0.08, 0.105], [0, -0.004, 0.111], 0.013);
      oval(head, trim, 0, 0.184, -0.032, 0.023, 0.044, 0.076);
    }
  } else if (role === 'sniper' || role === 'pyro' || role === 'priest') {
    const hood = role === 'priest' ? linen : trim;
    oval(head, hood, 0, 0.047, -0.033, 0.117, 0.159, 0.107);
    for (const side of [-1, 1]) oval(head, hood, side * 0.091, 0.036, 0.025, 0.03, 0.118, 0.058);
    oval(head, hood, 0, 0.132, 0.029, 0.101, 0.056, 0.083);

    turn(
      torso,
      role === 'pyro' ? '#925b46' : role === 'priest' ? linen : trim,
      0,
      0.42,
      0,
      [
        [0.242, -0.04],
        [0.205, 0.075],
        [0.109, 0.14],
      ],
      0.72,
    );

    if (role === 'pyro') {
      panel(
        torso,
        '#a36345',
        [
          [-0.206, 0.425],
          [0.2, 0.44],
          [0.145, 0.292],
          [-0.096, 0.221],
        ],
        0.132,
      );

      oval(torso, brass, 0.094, 0.371, 0.174, 0.026, 0.026, 0.016);

      for (const side of [-1, 1])
        turn(
          torso,
          '#ac744c',
          side * 0.15,
          0.041,
          0.069,
          [
            [0.034, -0.061],
            [0.052, -0.038],
            [0.05, 0.018],
            [0.024, 0.043],
          ],
          0.89,
        );
    }

    if (role === 'sniper') bar(torso, hide, [-0.153, 0.41, 0.107], [0.126, 0.085, 0.119], 0.028);
  } else {
    oval(head, hair, 0, 0.103, -0.016, 0.099, 0.079, 0.093);
    if (role === 'laser' || role === 'gardener') {
      const ink = role === 'laser' ? trim : '#b79a63';
      turn(
        head,
        ink,
        0,
        0.114,
        0,
        [
          [0.19, -0.025],
          [0.174, -0.003],
          [0.109, 0.018],
          [0.094, 0.085],
          [0.065, 0.1],
          [0, 0.104],
        ],
        0.86,
      );

      if (role === 'laser') oval(head, brass, -0.078, 0.2, -0.007, 0.021, 0.085, 0.028);
    } else if (variety % 2) oval(head, hair, 0, 0.087, -0.108, 0.069, 0.061, 0.062);
    else
      turn(
        head,
        trim,
        0,
        0.11,
        0,
        [
          [0.1, -0.015],
          [0.112, 0.015],
          [0.096, 0.054],
          [0.022, 0.08],
        ],
        0.92,
      );
  }

  for (const side of [-1, 1]) {
    const leg = joint(root, 'leg' + side, side * 0.091, 0.86, 0);

    bar(leg, plate ? iron : hide, [0, 0, 0], [0, -0.399, 0.019], 0.088, 0.058);
    const knee = joint(leg, 'knee' + side, 0, -0.373, 0.019);
    bar(knee, role === 'grunt' ? silver : hide, [0, 0, 0], [0, -0.387, -0.037], 0.066, 0.046);
    oval(knee, hide, 0, -0.429, 0.018, 0.066, 0.058, 0.119);

    turn(
      knee,
      plate ? silver : hide,
      0,
      -0.24,
      -0.016,
      [
        [0.046, -0.14],
        [0.068, 0.1],
        [0.064, 0.14],
      ],
      1,
    );

    turn(
      knee,
      plate ? iron : '#85664c',
      0,
      -0.12,
      -0.014,
      [
        [0.063, -0.01],
        [0.072, 0.021],
      ],
      1,
    );

    const arm = joint(torso, 'arm' + side, side * chest, 0.451, 0);

    const sleeve = plate ? iron : civil ? linen : trim;
    bar(arm, sleeve, [0, 0, 0], [side * 0.041, -0.246, 0.014], 0.077, 0.048);
    oval(arm, plate ? silver : sleeve, 0, -0.025, 0, 0.09, 0.094, 0.093);
    const sleeveInk = new T.Color(sleeve).lerp(new T.Color('#484357'), 0.46);
    bar(arm, sleeveInk, [side * 0.016, -0.104, 0.066], [side * 0.055, -0.125, 0.059], 0.007, 0.002);
    bar(arm, sleeveInk, [side * 0.054, -0.161, 0.053], [side * 0.017, -0.179, 0.061], 0.006, 0.002);

    const fore = joint(arm, 'elbow' + side, side * 0.041, -0.246, 0.014);
    bar(fore, plate ? hide : skin, [0, 0, 0], [0, -0.202, 0.069], 0.049, 0.035);
    oval(fore, plate ? hide : skin, 0, -0.213, 0.075, 0.046, 0.056, 0.042);
  }

  const left = root.getObjectByName('elbow-1') as T.Group;
  const right = root.getObjectByName('elbow1') as T.Group;
  const grip = joint(right, 'grip', 0, -0.212, 0.078);
  if (role === 'grunt') {
    panel(
      grip,
      silver,
      [
        [-0.032, 0.07],
        [0.03, 0.07],
        [0.031, 0.55],
        [0, 0.73],
        [-0.038, 0.54],
      ],
      0,
    );

    bar(grip, brass, [-0.104, 0.06, 0], [0.106, 0.06, 0], 0.021);
    bar(grip, hide, [0, -0.091, 0], [0, 0.048, 0], 0.028);
    const shield = joint(left, 'shield', -0.048, -0.13, 0.14);
    const outline = [
      [-0.166, 0.23],
      [0.025, 0.263],
      [0.174, 0.199],
      [0.145, -0.106],
      [0.026, -0.295],
      [-0.126, -0.203],
    ];

    panel(shield, brass, outline, 0);
    panel(
      shield,
      wool,
      outline.map(([x, y]) => [x * 0.89, y * 0.91]),
      0.026,
    );

    panel(
      shield,
      linen,
      [
        [-0.1, 0.092],
        [0.018, 0.178],
        [0.122, 0.086],
        [0.019, 0.119],
      ],
      0.052,
    );
  } else if (role === 'sniper') {
    const bow = joint(left, 'bow', -0.077, -0.19, 0.084);
    bow.rotation.set(1.08, 0, 0.16);

    for (const s of [-1, 1]) {
      bar(bow, oak, [0, 0, 0], [0.01, s * 0.41, 0.068], 0.03, 0.021);
      bar(bow, oak, [0.01, s * 0.41, 0.068], [0, s * 0.67, -0.069], 0.021, 0.01);
    }

    bar(bow, linen, [0, -0.67, -0.069], [0, 0.67, -0.069], 0.006);
    bar(torso, hide, [-0.12, 0.1, -0.15], [0.08, 0.52, -0.2], 0.063);
    for (let i = 0; i < 3; i++)
      bar(torso, linen, [0.05 + i * 0.032, 0.48, -0.2], [0.115 + i * 0.032, 0.65, -0.21], 0.012);
  } else if (robed || role === 'tough') {
    bar(grip, oak, [0, -0.62, 0], [0, 0.87, 0], 0.025, 0.018);
    bar(grip, brass, [0, 0.66, 0], [0, 0.83, 0], 0.036);
    if (role === 'tough') {
      panel(
        grip,
        silver,
        [
          [-0.035, 0.72],
          [-0.18, 0.64],
          [-0.159, 0.86],
          [-0.048, 0.94],
          [0.018, 0.86],
          [0.12, 0.89],
          [0.02, 0.78],
        ],
        0,
      );

      oval(left, '#af7356', 0, -0.2, 0.125, 0.087, 0.095, 0.081);
    } else if (role === 'priest') {
      add(grip, new T.TorusGeometry(0.085, 0.014, 6, 14), brass, 0, 0.91, 0);
      oval(grip, '#ffe5a5', 0, 0.91, 0.002, 0.031, 0.047, 0.03);
    } else {
      const gem = role === 'pyro' ? '#ffab49' : '#8bdacf';
      add(grip, new T.OctahedronGeometry(0.082).scale(0.82, 1.85, 0.82), gem, 0, 0.915, 0);
      for (const s of [-1, 1]) bar(grip, brass, [0, 0.758, 0], [s * 0.08, 0.92, 0], 0.016, 0.009);
    }
  } else if (role === 'gardener' || role === 'sweeper') {
    bar(grip, oak, [0, -0.71, 0.17], [0, 0.22, -0.05], 0.021);
    if (role === 'gardener') bar(grip, iron, [-0.12, -0.7, 0.17], [0.12, -0.7, 0.17], 0.032);
    else
      turn(
        grip,
        '#bc9a68',
        0,
        -0.69,
        0.17,
        [
          [0.09, -0.08],
          [0.083, -0.04],
          [0.022, 0.094],
        ],
        0.73,
      );
  } else if (role === 'carpenter') {
    bar(grip, oak, [0, -0.11, 0], [0, 0.21, 0], 0.023);
    bar(grip, iron, [-0.09, 0.21, 0], [0.1, 0.21, 0], 0.043);
    panel(
      torso,
      hide,
      [
        [-0.112, 0.37],
        [0.116, 0.37],
        [0.151, -0.21],
        [-0.142, -0.18],
      ],
      0.121,
    );
  } else if (role === 'porter') {
    turn(
      left,
      oak,
      0,
      -0.34,
      0.092,
      [
        [0.075, -0.07],
        [0.107, 0.076],
        [0.105, 0.095],
      ],
      0.85,
    );

    add(left, new T.TorusGeometry(0.078, 0.009, 5, 12), hide, 0, -0.209, 0.092);
  }

  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
        float rim = abs(dot(normal, normalize(vViewPosition)));
        float pencil =
            (1. - smoothstep(.08, .43, rim)) * (1. - smoothstep(5., 19., vViewPosition.z));
        outgoingLight *= mix(vec3(1.), vec3(.59, .59, .70), pencil);
        #include <opaque_fragment>
      `,
    );
  };

  for (const [part, pieces] of bins) {
    const merged = mergeGeometries(pieces)!;
    pieces.forEach((g) => g.dispose());
    const mesh = new T.Mesh(merged, mat);
    mesh.userData.sharedFigure = true;
    mesh.castShadow = mesh.receiveShadow = true;
    part.add(mesh);
  }

  mats.skin.addEventListener('dispose', function release() {
    root.traverse((p) => {
      if (p instanceof T.Mesh) p.geometry.dispose();
    });
    mat.dispose();
    mats.skin.removeEventListener('dispose', release);
  });

  const size = civil
    ? 0.35 * (0.94 + (variety % 3) * 0.026)
    : role === 'crew'
      ? 0.252
      : role === 'tough'
        ? 0.39
        : 0.378;

  root.scale.setScalar(size);
  return root;
}

export function makeFigure(role: Role, team: Team, mats: MaterialBank, variety = 0) {
  let library = libraries.get(mats);
  if (!library) libraries.set(mats, (library = new Map()));
  const key = [role, team, variety].join('/');
  if (!library.has(key)) library.set(key, sculpt(role, team, variety, mats));

  // The clones share geometry, but each figure needs its own joint rotations.
  const root = library.get(key)!.clone();
  const torso = root.getObjectByName('torso')!;
  const [leftArm, rightArm] = [-1, 1].map((s) => root.getObjectByName('arm' + s)!);
  const [leftElbow, rightElbow] = [-1, 1].map((s) => root.getObjectByName('elbow' + s)!);
  const [leftLeg, rightLeg] = [-1, 1].map((s) => root.getObjectByName('leg' + s)!);
  const [leftKnee, rightKnee] = [-1, 1].map((s) => root.getObjectByName('knee' + s)!);
  const head = root.getObjectByName('head')!;
  const grip = root.getObjectByName('grip')!;
  const walkCadence = trades.some((trade) => trade === role) ? 13 : 7.1;

  function pose(time: number, walking = false, attack = 0, work = false, douse = 0) {
    const stride = walking ? Math.sin(time * walkCadence) : 0;
    const breath = Math.sin(time * 2.6);

    const swing = Math.sin(Math.PI * attack);
    const beat = 0.5 + 0.5 * Math.sin(time * (role === 'carpenter' ? 4.8 : 2.5));
    leftLeg.rotation.x = stride * 0.54;
    rightLeg.rotation.x = -stride * 0.54;
    leftKnee.rotation.x = Math.max(0, -stride) * 0.53;
    rightKnee.rotation.x = Math.max(0, stride) * 0.53;
    leftArm.rotation.set(-0.19 - stride * 0.29, 0, -0.075);
    rightArm.rotation.set(-0.15 + stride * 0.29, 0, 0.075);
    leftElbow.rotation.x = -0.2;
    rightElbow.rotation.x = -0.22;
    torso.rotation.set(0.024 + breath * 0.013, 0, stride * 0.045);
    torso.position.x = 0;
    torso.position.y = 0.86 + Math.abs(stride) * 0.028;
    head.rotation.y = Math.sin(time * 0.86) * 0.09;
    head.rotation.x = 0;
    grip.rotation.set(0.65, 0, -0.22);

    if (role === 'grunt') {
      grip.rotation.set(0.89 + 1.3 * swing, 0.27, -0.38 + 0.41 * swing);
      rightArm.rotation.set(-0.38 - 1.55 * swing, -0.13 + 0.93 * swing, 0.18 - 0.87 * attack);
      leftElbow.rotation.x = -0.78;
      torso.rotation.y = 0.52 * swing - 0.41 * attack;
    } else if (role === 'sniper') {
      leftArm.rotation.x = -0.73 - 0.65 * attack;
      rightArm.rotation.set(-0.53 - swing, 0.28, -0.08 - 0.69 * swing);
      rightElbow.rotation.x = -0.79 - 0.72 * swing;
    } else if (role === 'tough') {
      grip.rotation.set(0.62, 0, -0.29);
      leftArm.rotation.x = -0.29 - 2.2 * swing;
      leftElbow.rotation.x = -0.48 - 0.36 * attack;
      torso.rotation.y = 0.59 * attack;
    } else if (['priest', 'pyro', 'laser'].includes(role)) {
      grip.rotation.x = 0.9 + 1.42 * swing;
      rightArm.rotation.x = -0.25 - 1.1 * swing;
      rightArm.rotation.z = 0.14 + 0.34 * swing;
      leftArm.rotation.x = -0.2 - 0.88 * attack;
      torso.rotation.x -= 0.17 * swing;
    } else if (work) {
      grip.rotation.x = 0.44;
      if (role === 'gardener' || role === 'sweeper') {
        torso.rotation.x = 0.19 + 0.21 * beat;
        rightArm.rotation.x = -0.49 + 0.41 * beat;
        leftArm.rotation.x = -0.3 - 0.32 * beat;
        torso.rotation.y = (beat - 0.5) * (role === 'sweeper' ? 0.83 : 0.27);
      } else if (role === 'carpenter') {
        rightArm.rotation.x = -0.25 - 1.3 * beat;
        rightElbow.rotation.x = -0.3 - 0.65 * beat;
        leftArm.rotation.x = -0.76;
      } else {
        leftArm.rotation.x = -0.55 - 0.82 * beat;
        leftElbow.rotation.x = -0.47;
        torso.rotation.y = (beat - 0.5) * 0.65;
      }
    }

    if (!walking && !work && role !== 'crew') {
      const rest = 1 - T.MathUtils.smoothstep(attack, 0, 0.18);
      const shift = rest * Math.sin(time * 1.17 + 0.62 * Math.sin(time * 0.53));
      const glance = rest * Math.sin(time * 0.78 + 0.83 * Math.sin(time * 0.41));
      const adjust = rest * T.MathUtils.smoothstep(Math.sin(time * 0.94), 0.18, 0.94);
      torso.position.x += 0.071 * shift;
      torso.position.y += rest * (0.025 * breath - 0.023 * Math.abs(shift));
      torso.rotation.z -= 0.083 * shift;
      torso.rotation.y += 0.21 * glance;
      head.rotation.y += 0.34 * glance;
      head.rotation.x += 0.075 * adjust;
      rightArm.rotation.x -= 0.32 * adjust;
      rightElbow.rotation.x -= 0.27 * adjust;
      leftArm.rotation.x += 0.12 * shift - (role === 'grunt' ? 0.24 : 0.1) * adjust;
      grip.rotation.z += 0.16 * shift;
    }

    if (douse > 0) {
      rightArm.rotation.set(-0.59 - 1.42 * douse, -0.16, 0.13);
      rightElbow.rotation.x = -0.58 + 0.45 * douse;
      torso.rotation.x = -0.09 + 0.24 * douse;
      grip.rotation.x = 0.37 + 1.47 * douse;
    }
  }

  pose(0);
  return { root, pose };
}
