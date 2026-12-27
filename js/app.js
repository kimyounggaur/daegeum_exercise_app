// 운지: 국립국악원 『대금 정악보』 9쪽 대금 안공표. 1 = 막음, 0 = 엶, h = 반만 막음.
// 앞 세 자리가 왼손(1·2·3공 = 검지·중지·약지), 뒤 세 자리가 오른손(4·5·6공 = 검지·중지·약지)
const NOTES = `배임 㑣 B♭3 시♭ 저취 111111
배이 侇 B3 시 저취 11111h
배남 㑲 C4 도 저취 111110
배무 㒇 D♭4 레♭ 저취 111101
배응 㒣 D4 레 저취 111100
황 黃 E♭4 미♭ 저취 111000
대 大 E4 미 저취 11h000
태 太 F4 파 저취 110001
협 夾 G♭4 솔♭ 저취 101001
고 姑 G4 솔 저취 100001
중 仲 A♭4 라♭ 저취 011001
유 蕤 A4 라 저취 000000
임 林 B♭4 시♭ 평취 011111
이 夷 B4 시 평취 11111h
남 南 C5 도 평취 111110
무 無 D♭5 레♭ 평취 111101
응 應 D5 레 평취 111100
청황 潢 E♭5 미♭ 평취 111000
청대 汏 E5 미 평취 11h000
청태 汰 F5 파 평취 110000
청협 浹 G♭5 솔♭ 평취 101000
청고 㴌 G5 솔 평취 100001
청중 㳞 A♭5 라♭ 평취 000001
청유 㶋 A5 라 평취 011100
청임 淋 B♭5 시♭ 역취 011101
청이 洟 B5 시 역취 111001
청남 湳 C6 도 역취 110001
청무 潕 D♭6 레♭ 역취 100001
청응 㶐 D6 레 역취 100111
중청황 㶂 E♭6 미♭ 역취 000111`.split("\n").map((t, i) => { const [name, han, pitch, sol, reg, holes] = t.split(" "); return { i, name, han, pitch, sol, reg, holes }; });
const REG = { 저취: "낮은 단, 입김이 느립니다", 평취: "중간 단", 역취: "높은 단, 입김이 가장 빠릅니다" };
const FINGER = ["검지", "중지", "약지"], SHAPES = { L: ["111", "11h", "110", "101", "100", "011", "000"], R: ["111", "11h", "110", "101", "100", "001", "000"] };
// 닿는 마디와 치수(mm): 『창작을 위한 국악기 이해와 활용 1』 143쪽 그림 2, 151쪽
const HOLES = [["왼손 검지", "끝마디, ㄷ자로 굽힘", 10.1, 45.9], ["왼손 중지", "끝마디, ㄷ자로 굽힘", 9.7, 44.7], ["왼손 약지", "끝마디, 폄", 9.7, 44.7], ["오른손 검지", "가운데 마디", 10.2, 43.8], ["오른손 중지", "가운데 마디", 9.5, 42.0], ["오른손 약지", "끝마디", 9.7, null]];

const $ = (id) => document.getElementById(id), cls = (c) => ({ 1: "x", h: "h", 0: "" })[c];
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const s = { note: 0, L: "111", R: "111", view: "eye" };
let stage = null, playing = 0;

const dots = (holes, from = 0) => [...holes].map((c, k) => make("i", { className: `${from + k < 3 ? "l" : "r"} ${cls(c)}` }));
const spoken = (holes) => [...holes].map((c, k) => `${k + 1}공 ${{ 1: "막음", h: "반막음", 0: "엶" }[c]}`).join(", ");

// ------------------------------------------------ 고르기
function build() {
  for (const reg of Object.keys(REG)) {
    const row = make("div", { className: "reg" });
    for (const n of NOTES.filter((x) => x.reg === reg)) {
      const b = make("button", { type: "button", id: "n" + n.i }, make("b", { textContent: n.name }), make("span", { textContent: n.pitch }), make("span", { className: "dots" }, ...dots(n.holes)));
      b.setAttribute("aria-label", `${n.name}, ${n.pitch}, ${n.sol}, ${reg}. ${spoken(n.holes)}`); b.onclick = () => { halt(); pick(n.i); }; row.append(b);
    }
    $("regs").append(make("div", { className: "regh" }, make("b", { textContent: reg }), REG[reg]), row);
  }
  $("regs").addEventListener("keydown", (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); halt(); pick((s.note + d + 30) % 30); $("n" + s.note).focus(); });
  for (const side of "LR") for (const code of SHAPES[side]) {
    const from = side === "L" ? 0 : 3, used = NOTES.filter((n) => n.holes.slice(from, from + 3) === code), closed = FINGER.filter((_, k) => code[k] === "1"), half = FINGER.filter((_, k) => code[k] === "h");
    const say = closed.length === 3 ? "모두 막음" : half.length ? `${half[0]} 반막음` : closed.length ? `${closed.join("·")}만` : "모두 엶";
    const b = make("button", { type: "button", id: side + code }, make("span", { className: "big" }, ...dots(code, from)), make("b", { textContent: say }), make("span", { textContent: `${used.length}개 음` }));
    b.setAttribute("aria-label", `${side === "L" ? "왼손" : "오른손"} ${say}. ${used.length}개 음에 씁니다`); b.onclick = () => { halt(); shape(side, code); }; $(side === "L" ? "sl" : "sr").append(b);
  }
  $("holes").append(...HOLES.map(([who, how, d, next], k) => { const tr = make("tr", { className: k < 3 ? "l" : "r" }); [["구멍", `${k + 1}공`], ["손가락", who], ["닿는 마디", how], ["구멍 지름", d.toFixed(1) + "mm"], ["다음 구멍까지", next ? next.toFixed(1) + "mm" : "마지막 구멍"]].forEach(([l, t], c) => { const td = make("td", { textContent: t, className: c > 2 ? "num" : "" }); td.dataset.l = l; tr.append(td); }); return tr; }));
  $("tube").append(...HOLES.map(([who], k) => make("div", { className: k < 3 ? "l" : "r" }, make("i"), make("span", { textContent: who }))));
  for (const [id, label] of Object.entries({ eye: "연주자 쪽", front: "앞", top: "위", under: "아래", left: "왼손", right: "오른손", whole: "대금 전체" })) { const b = make("button", { type: "button", textContent: label }); b.dataset.view = id; b.onclick = () => look(id); $("views").append(b); }
  $("play").onclick = () => (playing ? halt() : play()); $("ghost").onclick = () => { const on = $("ghost").getAttribute("aria-pressed") !== "true"; $("ghost").setAttribute("aria-pressed", on); stage?.ghost(on); };
}
function look(id) { s.view = id; views(id); stage?.look(id); }
function views(id) { for (const b of $("views").children) b.setAttribute("aria-pressed", b.dataset.view === id); }
function pick(i) { const n = NOTES[i]; s.note = i; s.L = n.holes.slice(0, 3); s.R = n.holes.slice(3); paint(); stage?.pose(s.L, s.R); }
function shape(side, code) {
  s[side] = code; const now = s.L + s.R, same = NOTES.filter((n) => n.holes === now), old = NOTES[s.note]?.reg; s.note = (same.find((n) => n.reg === old) ?? same[0])?.i ?? -1; paint(); stage?.pose(s.L, s.R);
}
function play() { let i = -1; const next = () => { if (++i >= 30) return halt(); pick(i); playing = setTimeout(next, 1100); }; $("play").setAttribute("aria-pressed", true); $("play").textContent = "멈추기"; next(); }
function halt() { if (!playing) return; clearTimeout(playing); playing = 0; $("play").setAttribute("aria-pressed", false); $("play").textContent = "낮은 음부터 차례로 보기"; }

// ------------------------------------------------ 글로 보여 주기
function sentence(holes) {
  const part = (from, hand) => { const f = FINGER.filter((_, k) => holes[from + k] === "1"); return f.length ? `${hand} ${f.join("·")}` : ""; }, on = [part(0, "왼손"), part(3, "오른손")].filter(Boolean), half = [...holes].findIndex((c) => c === "h");
  if (!on.length) return "여섯 구멍을 모두 엽니다."; if (holes === "111111") return "여섯 구멍을 모두 막습니다.";
  return `${on.join(", ")}로 막습니다.${half >= 0 ? ` ${half < 3 ? "왼손" : "오른손"} 약지는 구멍을 반만 막습니다.` : ""}`;
}
function paint() {
  pics();
  const holes = s.L + s.R, n = NOTES[s.note];
  for (const b of document.querySelectorAll(".reg button")) b.setAttribute("aria-pressed", b.id === "n" + s.note);
  for (const side of "LR") for (const code of SHAPES[side]) $(side + code).setAttribute("aria-pressed", s[side] === code);
  [...$("tube").children].forEach((d, k) => { d.className = `${k < 3 ? "l" : "r"} ${cls(holes[k])}`; }); $("tube").setAttribute("aria-label", spoken(holes));
  if (n) {
    $("now").replaceChildren(make("span", { className: "yul" }, n.name, make("span", { className: "han", textContent: n.han })), make("small", { textContent: `${n.pitch}, 계이름 ${n.sol}, ${n.reg}` }));
    const twin = NOTES.filter((x) => x.holes === holes && x !== n);
    $("say").textContent = sentence(holes) + (twin.length ? ` ${twin.map((x) => `${x.name}(${x.reg})`).join(", ")}도 손 모양은 같고 입김만 다릅니다.` : "");
  } else {
    $("now").replaceChildren(make("span", { className: "yul none", textContent: "안공표에 없는 짝" }), make("small", { textContent: "왼손과 오른손 모양을 따로 골랐습니다" }));
    $("say").textContent = sentence(holes) + " 이 짝으로 내는 음은 안공표에 없습니다.";
  }
}

// ------------------------------------------------ 완성 그림: 대금, 오른손, 왼손 조각 그림을 겹친다
const PICS = { player: ["연주자 쪽", 1200, 1008], front: ["앞", 1200, 888], top: ["위", 1200, 1104] }; let near = false, turn = 0;
async function pics() {
  const holes = s.L + s.R, n = NOTES[s.note], my = ++turn, name = n ? `${n.name} ${n.pitch}` : "안공표에 없는 짝";
  $("cap").replaceChildren(...(n ? [make("span", { className: "yul" }, n.name + " ", make("span", { className: "han", textContent: n.han })), make("span", { textContent: `${n.pitch}, ${n.reg}. ${sentence(holes)}` })] : [make("span", { className: "yul", textContent: name }), make("span", { textContent: sentence(holes) })]));
  if (!near) return;
  await Promise.all(Object.entries(PICS).map(async ([v, [say, width, height]]) => {
    const list = ["T", "R_" + s.R, "L_" + s.L].map((k) => Object.assign(new Image(), { width, height, alt: "", src: `img/l/${v}_${k}.webp` })); await Promise.all(list.map((i) => i.decode().catch(() => 0)));
    if (my !== turn) return; const box = $("pile-" + v); box.replaceChildren(...list); box.setAttribute("aria-label", `${name}을(를) 쥔 두 손, ${say}에서 본 그림. ${spoken(holes)}`);
  }));
}
function pictures() {
  for (const [v, [, w, h]] of Object.entries(PICS)) $("pile-" + v).style.aspectRatio = `${w}/${h}`;
  new IntersectionObserver((e, o) => { if (e.some((x) => x.isIntersecting)) { near = true; o.disconnect(); pics(); } }, { rootMargin: "600px" }).observe($("pics"));
  for (const [id, d] of [["prev", 29], ["next", 1]]) $(id).onclick = () => { halt(); pick(s.note < 0 ? 0 : (s.note + d) % 30); };
}

// ------------------------------------------------ 강사에게 물을 것. at: 보여 줄 음과 시점, 고른 답의 set은 3D 모양에 곧바로 쓴다
const ASK = [
  { q: "왼손 모양과 팔꿈치", say: "손목을 뒤로 51도 젖히고 팔꿈치는 앞쪽 아래에 두었습니다. 검지와 중지는 ㄷ자, 약지는 폈습니다", at: [0, "left"], pick: [["이대로 맞음"], ["팔꿈치를 더 든다"], ["팔꿈치를 더 내린다"]] },
  { q: "왼손 새끼손가락", say: "교재 사진처럼 3공 옆 관 위에 살짝 얹었습니다", at: [0, "left"], pick: [["관 위에 얹는다", { pinky: false }], ["살짝 든다", { pinky: true }]], now: 0 },
  { q: "손가락을 떼는 높이", say: "자료에 없어 12mm로 정했습니다. 여섯 구멍을 모두 여는 유로 견줘 봅니다", at: [11, "front"], pick: [["8mm", { h: 8 }], ["12mm", { h: 12 }], ["20mm", { h: 20 }]], now: 1 },
  { q: "반만 막을 때 여는 쪽", say: "대, 청대, 이, 배이에 씁니다. 위에서 보면 구멍의 절반이 보입니다. 배이의 오른손 약지를 보세요", at: [1, "right"], pick: [["관 끝 쪽을 연다", { open: "foot" }], ["머리 쪽을 연다", { open: "head" }]], now: 0 },
  { q: "수업에서 쓰는 대금", say: "운지는 정악대금 안공표를 따랐습니다. B♭관 대금이면 음 11개의 운지가 다릅니다", pick: [["정악대금"], ["B♭관 대금"], ["둘 다"]] },
], answers = ASK.map(() => -1);
function ask() {
  ASK.forEach((x, i) => {
    const row = make("div", { className: "pick" }); row.setAttribute("role", "group"); row.setAttribute("aria-label", x.q);
    x.pick.forEach(([label, set], k) => { const b = make("button", { type: "button" }, label); if (x.now === k) b.append(make("small", { textContent: "지금" })); b.setAttribute("aria-pressed", false); b.onclick = () => { halt(); answers[i] = k; [...row.children].forEach((e, n) => e.setAttribute("aria-pressed", n === k)); if (set && stage) Object.assign(stage.opt, set); if (x.at) { pick(x.at[0]); look(x.at[1]); } tell(); }; row.append(b); });
    $("qs").append(make("li", {}, make("div", {}, make("h3", { textContent: x.q }), make("p", { textContent: x.say })), row));
  });
  $("memo").oninput = tell; $("copy").onclick = copy;
}
const reply = () => ["대금 손 모양 확인", ...ASK.map((x, i) => `${i + 1}. ${x.q}: ${x.pick[answers[i]]?.[0] ?? "답 없음"}`), ...($("memo").value.trim() ? [`덧붙일 말: ${$("memo").value.trim()}`] : [])].join("\n");
function tell() { $("copied").textContent = `5개 가운데 ${answers.filter((v) => v >= 0).length}개 답함`; if (!$("answer").hidden) $("answer").value = reply(); }
async function copy() {
  const text = reply(), box = $("answer"); let ok = false; try { await navigator.clipboard.writeText(text); ok = true; } catch { /* 막힌 화면에서는 아래 글상자를 쓴다 */ }
  box.hidden = false; box.value = text; if (!ok) { box.focus(); box.select(); try { ok = document.execCommand("copy"); } catch { ok = false; } } $("copied").textContent = ok ? "복사했습니다. 대화에 붙여 넣으세요" : "아래 글을 길게 눌러 복사하세요";
}

build(); ask(); pictures(); paint(); views(s.view);
const wait = $("wait"), bar = wait.querySelector("b");
import("./stage.js").then((m) => m.start({ canvas: $("view"), box: $("stage"), tags: { L: $("tagL"), R: $("tagR") }, calm, state: s, progress: (v) => { bar.style.width = `${3 + 97 * v}%`; }, free: () => views("") }))
  .then((x) => { stage = window.view3d = x; x.pose(s.L, s.R, true); wait.hidden = true; })
  .catch((e) => { console.error(e); wait.replaceChildren(make("span", { textContent: /[가-힣]/.test(e.message) ? e.message : "3D를 불러오지 못했습니다. 새로 고침해 주세요. 아래 운지는 그대로 볼 수 있습니다." })); });
Object.assign(window, { NOTES, pick, shape, look });
