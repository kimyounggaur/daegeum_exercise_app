// 3D 무대. GLB의 좌표: m, 원점 = 취구 중심, +x = 관 끝(연주자의 오른쪽), +y = 구멍이 뚫린 쪽, +z = 연주자 쪽
import * as THREE from "three";
import { GLTFLoader } from "../vendor/GLTFLoader.js";
import { OrbitControls } from "../vendor/OrbitControls.js";
import { MeshoptDecoder } from "../vendor/meshopt_decoder.module.js";
import { skinMaterial, woodMaterial, studio, ghost as clear, open as air } from "./skin.js";
import { BYTES } from "./size.js";
import { TURN } from "./shapes.js";

const TILT = (27 * Math.PI) / 180; // 관을 연주자 쪽으로 돌린 각도. 교재 사진에서 잰 값(24~30도의 가운데)
const mix = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => t * t * (3 - 2 * t);
// 보는 쪽: 방향, 보는 곳(m), 화면에 담을 가로·세로(m)
const EYE = {
  eye: [[-0.2, 0.82, 0.66], [0.395, -0.034, 0.024], [0.44, 0.315]],
  front: [[0.08, 0.2, -1], [0.40, -0.045, 0.0], [0.44, 0.27]],
  top: [[0, 1, 0.08], [0.395, 0, 0.0], [0.44, 0.33]],
  under: [[0.05, -1, -0.35], [0.40, -0.01, 0.01], [0.44, 0.30]],
  left: [[0.05, 0.22, -1], [0.352, -0.012, -0.005], [0.22, 0.17]],
  right: [[0.06, 0.9, 0.7], [0.488, 0, 0.012], [0.22, 0.17]],
  whole: [[-0.24, 0.64, 0.9], [0.309, -0.02, 0], [0.84, 0.36]],
};

async function read(url, total, on) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + " " + r.status); if (!r.body) return r.text();
  const rd = r.body.getReader(), dec = new TextDecoder(); let got = 0, out = "";
  for (;;) { const { done, value } = await rd.read(); if (done) break; got += value.length; out += dec.decode(value, { stream: true }); on(Math.min(1, got / total)); } return out;
}

export async function start({ canvas, box, tags, calm, state, progress, free }) {
  if (!document.createElement("canvas").getContext("webgl2")) throw new Error("이 브라우저에서는 3D 화면을 열 수 없습니다. 크롬, 사파리, 엣지의 최신 버전에서 열어 주세요.");
  const pic = new THREE.TextureLoader(), tex = async (name, color) => { const t = await pic.loadAsync(`./tex/${name}.jpg`); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (color) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const [text, color, orm, nL, nR, bColor, bNormal, bOrm, tColor, tNormal] = await Promise.all([read("./data/daegeum.glb.txt", BYTES, (v) => progress(v * 0.9)), tex("skin-color", true), tex("skin-orm"), tex("skin-normal-L"), tex("skin-normal-R"), tex("bamboo-color", true), tex("bamboo-normal"), tex("bamboo-orm"), tex("thread-color", true), tex("thread-normal")]);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer, ""); progress(0.97);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0, 0); renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.9; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.BasicShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(); scene.environment = studio(renderer); scene.environmentIntensity = 0.95;
  const key = new THREE.DirectionalLight(0xfff6ea, 2.4), cam = key.shadow.camera; key.castShadow = true; key.shadow.mapSize.setScalar(2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.0006; key.shadow.radius = 0.003; cam.left = cam.bottom = -0.3; cam.right = cam.top = 0.3; cam.near = 0.3; cam.far = 2.2; key.target.position.set(0.405, 0, 0);
  const rim = new THREE.DirectionalLight(0xcfe6ff, 0.8); rim.target = key.target; scene.add(key, key.target, rim, new THREE.HemisphereLight(0xf2f7ff, 0xa88f7c, 0.7));

  const rig = gltf.scene.getObjectByName("Daegeum_Rig"); rig.rotation.x = TILT; scene.add(gltf.scene);
  const hands = { L: gltf.scene.getObjectByName("LeftHand"), R: gltf.scene.getObjectByName("RightHand") }, skin = { L: skinMaterial({ color, normal: nL, orm, open: air.L }), R: skinMaterial({ color, normal: nR, orm, open: air.R }) };
  for (const [k, h] of Object.entries(hands)) {
    h.material = skin[k]; h.castShadow = h.receiveShadow = true; h.frustumCulled = false; h.renderOrder = 2;
    // 비쳐 볼 때 손가락이 겹쳐 얼룩지지 않게 깊이만 먼저 그린다
    const pre = new THREE.SkinnedMesh(h.geometry, new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })); pre.bind(h.skeleton, h.bindMatrix); pre.morphTargetInfluences = h.morphTargetInfluences; pre.morphTargetDictionary = h.morphTargetDictionary; pre.renderOrder = 1; pre.visible = false; pre.frustumCulled = false; h.add(pre); h.userData.pre = pre;
  }
  const part = (n) => gltf.scene.getObjectByName("Daegeum_" + n), std = (o) => woodMaterial(new THREE.MeshPhysicalMaterial(o));
  const LOOK = { Outer: std({ map: bColor, color: new THREE.Color(0.74, 0.69, 0.66), normalMap: bNormal, normalScale: new THREE.Vector2(1, -1), roughnessMap: bOrm, roughness: 1, clearcoat: 0.22, clearcoatRoughness: 0.2 }), Inner: std({ color: new THREE.Color(0.36, 0.028, 0.016), roughness: 0.4, side: THREE.DoubleSide }), Cut: std({ color: new THREE.Color(0.56, 0.33, 0.15), roughness: 0.62 }), Wraps: std({ map: tColor, color: new THREE.Color(0.8, 0.76, 0.72), normalMap: tNormal, normalScale: new THREE.Vector2(1, -1), roughness: 0.62 }), Cover: std({ color: new THREE.Color(0.7, 0.7, 0.69), roughness: 0.32, metalness: 1 }), Straps: std({ color: new THREE.Color(0.05, 0.03, 0.022), roughness: 0.62 }), Cheong: std({ color: new THREE.Color(0.86, 0.74, 0.62), roughness: 0.32, transparent: true, opacity: 0.62, side: THREE.DoubleSide }) };
  for (const [n, m] of Object.entries(LOOK)) { const o = part(n); o.material = m; o.castShadow = n !== "Cheong"; o.receiveShadow = true; o.frustumCulled = false; }

  // 비쳐 볼 때만 구멍 테를 보인다. 막은 구멍은 속을 채운다
  const HOLE = [[309.25, 10.1], [355.15, 9.7], [399.85, 9.7], [444.5, 10.2], [488.25, 9.5], [530.25, 9.7]], marks = new THREE.Group(); marks.visible = false; rig.add(marks);
  const spots = HOLE.map(([x, d], k) => {
    const r = d / 2000, flat = (g, o) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: k < 3 ? 0x62d0be : 0xff8f73, transparent: true, opacity: o, depthTest: false, side: THREE.DoubleSide, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.position.set(x / 1000, 0.0174, 0); m.renderOrder = 5; marks.add(m); return m; };
    flat(new THREE.RingGeometry(r, r + 0.0009, 48), 1); const half = new THREE.CircleGeometry(r, 32, Math.PI / 2, Math.PI), full = new THREE.CircleGeometry(r, 48), fill = flat(full, 0.72); return (c) => { fill.visible = c !== "0"; fill.geometry = c === "h" ? half : full; fill.scale.x = c === "h" && opt.open === "head" ? -1 : 1; };
  });

  const camera = new THREE.PerspectiveCamera(16, 1, 0.05, 14), controls = new OrbitControls(camera, canvas); controls.enableDamping = !calm; controls.dampingFactor = 0.12; controls.minDistance = 0.3; controls.maxDistance = 6; controls.zoomToCursor = true;
  let dirty = true, fly = null, move = null, stop = false;
  // 빛은 보는 쪽을 따라온다. 앞에서든 연주자 쪽에서든 손이 어둡지 않다
  const right = new THREE.Vector3(), toward = new THREE.Vector3(), up = new THREE.Vector3();
  function light() {
    toward.subVectors(camera.position, controls.target).normalize(); right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
    key.position.copy(key.target.position).addScaledVector(right, -0.6).addScaledVector(up, 0.85).addScaledVector(toward, 0.95); rim.position.copy(key.target.position).addScaledVector(right, 0.8).addScaledVector(up, 0.5).addScaledVector(toward, -0.7); renderer.shadowMap.needsUpdate = true;
  }
  controls.addEventListener("change", () => { dirty = true; }); controls.addEventListener("start", () => { fly = null; state.view = ""; free(); });

  function look(id, now) {
    const [dir, at, size] = EYE[id] ?? EYE.eye, to = new THREE.Vector3(...at), t = Math.tan((camera.fov * Math.PI) / 360), d = Math.max(size[1] / 2 / t, size[0] / 2 / (t * camera.aspect)), eye = new THREE.Vector3(...dir).normalize().multiplyScalar(d).add(to);
    if (now || calm) { fly = null; controls.target.copy(to); camera.position.copy(eye); controls.update(); dirty = true; return; }
    const a = camera.position.clone().sub(controls.target), b = eye.clone().sub(to), from = controls.target.clone(), sa = new THREE.Spherical().setFromVector3(a), sb = new THREE.Spherical().setFromVector3(b), t0 = performance.now();
    if (sb.theta - sa.theta > Math.PI) sb.theta -= 2 * Math.PI; if (sa.theta - sb.theta > Math.PI) sb.theta += 2 * Math.PI;
    fly = (n) => { const q = ease(clamp((n - t0) / 750, 0, 1)); controls.target.lerpVectors(from, to, q); camera.position.setFromSpherical(new THREE.Spherical(mix(sa.radius, sb.radius, q), mix(sa.phi, sb.phi, q), mix(sa.theta, sb.theta, q))).add(controls.target); controls.update(); dirty = true; if (q >= 1) fly = null; };
  }
  // 손 모양과 강사가 고른 답(떼는 높이 h mm, 반만 막을 때 여는 쪽 open, 왼손 새끼 pinky)을 마디 회전, 고침 모양의 세기, 뗀 정도로 바꾼다
  const opt = { h: 12, open: "foot", pinky: false }, FG = ["index", "middle", "ring"], bones = {};
  for (const k of "LR") { bones[k] = {}; for (const f of [...FG, "pinky"]) bones[k][f] = ["proximal", "intermediate", "distal"].map((n) => gltf.scene.getObjectByName(`${k}_${f}-finger-phalanx-${n}`)); }
  const quat = (a) => new THREE.Quaternion(...a);
  function shape(k, code) {
    const d = hands[k].morphTargetDictionary, w = new Array(hands[k].morphTargetInfluences.length).fill(0), turn = { pinky: TURN[k][0].pinky }, air = [0, 0, 0];
    [...code].forEach((c, i) => {
      const f = FG[i], half = opt.open === "head" ? "ring_half_b" : "ring_half"; turn[f] = c === "0" ? TURN[k][`${f}_${opt.h}`] : c === "h" ? TURN[k][half] : TURN[k][0][f];
      if (c === "0") { w[d[f + "_open"]] = 1; air[i] = 1; } if (c === "h") { w[d[half]] = 1; air[i] = 0.5; }
    });
    if (opt.pinky && k === "L") { turn.pinky = TURN.L.pinky_open; w[d.pinky_open] = 1; }
    return { w, air, q: Object.fromEntries(Object.entries(turn).map(([f, a]) => [f, a.map(quat)])) };
  }
  const now_ = (k) => ({ w: [...hands[k].morphTargetInfluences], air: [...air[k].value], q: Object.fromEntries(Object.entries(bones[k]).map(([f, a]) => [f, a.map((b) => b.quaternion.clone())])) });
  function pose(L, R, now) {
    [...(L + R)].forEach((c, k) => spots[k](c));
    const to = { L: shape("L", L), R: shape("R", R) }, from = { L: now_("L"), R: now_("R") }, t0 = performance.now(), T = now || calm ? 0 : 260;
    const set = (t) => {
      for (const k of "LR") { to[k].w.forEach((v, i) => { hands[k].morphTargetInfluences[i] = mix(from[k].w[i], v, t); }); for (const f in bones[k]) bones[k][f].forEach((b, i) => b.quaternion.slerpQuaternions(from[k].q[f][i], to[k].q[f][i], t)); air[k].value.fromArray(to[k].air.map((v, i) => mix(from[k].air[i], v, t))); }
      renderer.shadowMap.needsUpdate = dirty = true;
    };
    if (!T) { move = null; set(1); return; } move = (n) => { const t = ease(clamp((n - t0) / T, 0, 1)); set(t); if (t >= 1) move = null; };
  }
  function ghost(on) { clear.value = on ? 0.48 : 1; marks.visible = on; for (const h of Object.values(hands)) { h.userData.pre.visible = on; h.castShadow = !on; } renderer.shadowMap.needsUpdate = dirty = true; }
  function resize() { const { clientWidth: w, clientHeight: h } = box; if (!w || !h) return; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true; if (state.view) look(state.view, true); }
  // 이름표 자리: 손목 언저리(손목에서 팔꿈치 쪽 33~57mm)의 가운데. 손목은 어느 음에서나 그대로다
  const ANCHOR = { L: new THREE.Vector3(), R: new THREE.Vector3() }, WRIST = { L: 0.045, R: 0.045 }, v = new THREE.Vector3(); gltf.scene.updateMatrixWorld(true);
  for (const k of "LR") { const h = hands[k], S = h.geometry.attributes._shade; h.skeleton.update(); let n = 0; for (let i = 0; i < S.count; i += 7) { const a = S.getZ(i) * 0.3; if (a > WRIST[k] - 0.012 && a < WRIST[k] + 0.012) { ANCHOR[k].add(h.getVertexPosition(i, v).applyMatrix4(h.matrixWorld)); n++; } } ANCHOR[k].divideScalar(n || 1); }
  function label() {
    const { clientWidth: w, clientHeight: h } = box; for (const k of "LR") { v.copy(ANCHOR[k]).project(camera); const t = tags[k], x = clamp((v.x * 0.5 + 0.5) * w, 40, w - 40), y = clamp((-v.y * 0.5 + 0.5) * h, 74, h - 24); t.hidden = Math.abs(v.x) > 1.25 || Math.abs(v.y) > 1.6 || state.view === "left" || state.view === "right"; t.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; }
  }
  function draw() { light(); renderer.render(scene, camera); label(); }
  new ResizeObserver(resize).observe(box); resize(); look(state.view || "eye", true);
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault()); canvas.addEventListener("webglcontextrestored", () => { scene.environment = studio(renderer); renderer.shadowMap.needsUpdate = dirty = true; });
  (function loop(n) { requestAnimationFrame(loop); if (stop || document.hidden) return; move?.(n); fly?.(n); if (!fly) controls.update(); if (dirty) { dirty = false; draw(); } })(performance.now());
  progress(1);
  return { pose, look, ghost, draw, opt, THREE, scene, camera, controls, renderer, hands, rig, EYE, set stop(v) { stop = v; } };
}
