// 피부, 대나무, 주칠의 재질과 조명 (three.js r170). 하모니카 화면의 skin.js를 대금에 맞게 줄였다.
// 그늘은 정점 값 _shade: x = 가려진 정도, z = 손목에서 팔꿈치 쪽 거리 / 0.3m
import * as THREE from "three";

export const ghost = { value: 1 }; // 손을 비쳐 보이게 할 때의 불투명도
export const open = { L: { value: new THREE.Vector3() }, R: { value: new THREE.Vector3() } }; // 검지, 중지, 약지를 뗀 정도(0~1). 뗀 자리의 그늘을 걷는다
const uniforms = { uWrap: { value: new THREE.Vector3(0.36, 0.17, 0.11) }, uFade: { value: new THREE.Vector2(0.09, 0.175) }, uGhost: ghost };

const softShadow = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/shadow = texture2DCompare\( shadowMap, shadowCoord\.xy, shadowCoord\.z \);/g, `{
    float turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), sum = 0.0;
    for (int i = 0; i < 16; i++) { float r = sqrt((float(i) + 0.5) / 16.0), t = float(i) * 2.399963 + turn; sum += texture2DCompare(shadowMap, shadowCoord.xy + shadowRadius * r * vec2(cos(t), sin(t)), shadowCoord.z); }
    shadow = sum / 16.0; }`);
const VARY = "#include <common>\n attribute vec4 _shade; varying float vAo, vAlong;";
const FILL = (more) => `#include <begin_vertex>\n vAo = clamp(_shade.x + ${more}, 0.0, 1.0); vAlong = _shade.z * 0.3;`, OFF = "(vec3(128.0 / 255.0))";

export function woodMaterial(m) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uOpenL: open.L, uOpenR: open.R });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", VARY + "\n attribute vec4 _liftl, _liftr; uniform vec3 uOpenL, uOpenR;").replace("#include <begin_vertex>", FILL(`2.0 * (dot(_liftl.xyz - ${OFF}, uOpenL) + dot(_liftr.xyz - ${OFF}, uOpenR))`));
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n varying float vAo, vAlong;").replace("#include <shadowmap_pars_fragment>", softShadow)
      .replace("#include <aomap_fragment>", "#include <aomap_fragment>\n float open = clamp(vAo, 0.0, 1.0); reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= smoothstep(0.0, 0.7, open); reflectedLight.directSpecular *= smoothstep(0.0, 0.4, open);");
  };
  m.customProgramCacheKey = () => "wood"; return m;
}

// 색마다 다르게 감기는 확산광과 붉게 번지는 그림자 경계로 살 속의 빛을 흉내 낸다
function skinLight(sh) {
  const chunk = THREE.ShaderChunk;
  const direct = chunk.lights_physical_pars_fragment.replace(/reflectedLight\.directDiffuse \+= irradiance \* BRDF_Lambert\( material\.diffuseColor \);\s*\}/, `
    float nA = dot(geometryNormal, directLight.direction), nB = dot(gSoftN, directLight.direction);
    vec3 nl = vec3(mix(nA, nB, 0.92), mix(nA, nB, 0.55), mix(nA, nB, 0.12)), dw = clamp((nl + uWrap) / (1.0 + uWrap), 0.0, 1.0);
    reflectedLight.directDiffuse += dw * dw * (vec3(1.0) + 0.35 * uWrap) * directLight.color * BRDF_Lambert( material.diffuseColor );
  }`);
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <lights_physical_pars_fragment>", direct).replace("#include <shadowmap_pars_fragment>", softShadow)
    .replace("#include <lights_fragment_begin>", chunk.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\([^;]*\)) : 1\.0;/, "directLight.color *= ( directLight.visible && receiveShadow ) ? pow( vec3( $1 ), vec3( 0.55, 0.95, 1.15 ) ) : vec3( 1.0 );"))
    .replace("#include <aomap_fragment>", `#include <aomap_fragment>
      float occ = clamp(vAo * 1.18, 0.0, 1.0) * mix(1.0, gOrt.r, 0.8); vec3 shade = pow(vec3(occ), vec3(0.72, 1.0, 1.16)); float gloss = clamp(occ * occ * 1.1, 0.0, 1.0);
      reflectedLight.indirectDiffuse *= shade; reflectedLight.directDiffuse *= mix(vec3(1.0), shade, 0.35);
      reflectedLight.indirectSpecular *= gloss; reflectedLight.directSpecular *= mix(1.0, gloss, 0.5);
      clearcoatSpecularIndirect *= gloss; clearcoatSpecularDirect *= mix(1.0, gloss, 0.5);`);
}
export function skinMaterial(t) {
  const m = new THREE.MeshPhysicalMaterial({ map: t.color, normalMap: t.normal, normalScale: new THREE.Vector2(1, -1), roughness: 1, metalness: 0, clearcoat: 0.1, clearcoatRoughness: 0.4, transparent: true, vertexColors: true });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, { uOrt: { value: t.orm }, uOpen: t.open });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", VARY + "\n attribute vec4 _lift; uniform vec3 uOpen;").replace("#include <begin_vertex>", FILL(`2.0 * dot(_lift.xyz - ${OFF}, uOpen)`));
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n uniform vec3 uWrap; uniform sampler2D uOrt; uniform vec2 uFade; uniform float uGhost; varying float vAo, vAlong; vec3 gSoftN; vec3 gOrt;")
      .replace("#include <map_fragment>", "gOrt = texture2D(uOrt, vMapUv).rgb; diffuseColor.rgb = texture2D(map, vMapUv).rgb; diffuseColor.a = uGhost * (1.0 - smoothstep(uFade.x, uFade.y, vAlong));")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(gOrt.g, 0.2, 1.0);")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        vec3 eye = normalize(vViewPosition); normal = normalize(mix(normal, nonPerturbedNormal, 0.75 * (1.0 - smoothstep(0.1, 0.5, dot(nonPerturbedNormal, eye))))); normal = normalize(normal + eye * max(0.0, 0.1 - dot(normal, eye)));
        gSoftN = normalize(mix(nonPerturbedNormal, normal, 0.28));`)
      .replace("#include <clearcoat_normal_fragment_maps>", "clearcoatNormal = normalize(mix(nonPerturbedNormal, normal, 0.6));");
    skinLight(sh);
  };
  m.customProgramCacheKey = () => "skin"; return m;
}

export function studio(renderer) {
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer), c = document.createElement("canvas"); c.width = 4; c.height = 256; const x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 0, 256);
  for (const [p, v] of [[0, "#eef1ee"], [0.25, "#bcc6c2"], [0.45, "#7e8a86"], [0.55, "#4c5855"], [0.8, "#4a5350"], [1, "#6a6d66"]]) g.addColorStop(p, v); x.fillStyle = g; x.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 32), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide })));
  const panel = (w, h, color, power, at) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(...at); m.lookAt(0, 0, 0); s.add(m); };
  panel(7, 6, 0xfff4e6, 5, [-6, 7, 6]); panel(3, 7, 0xe8f3ff, 2, [9, 3, 2]); panel(9, 3, 0xffffff, 2, [1, 8, -6]);
  const e = pm.fromScene(s, 0.02).texture; pm.dispose(); return e;
}
