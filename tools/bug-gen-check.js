#!/usr/bin/env node
// Kiểm tra sinh đề cho game "Săn Bug Kiến Thức".
// Dùng: node tools/bug-gen-check.js [seed] [số hồ sơ mẫu]
// Phần "BUG GENERATOR" là hàm thuần, sẽ được dán nguyên vào index.html khi làm UI.
const fs = require('fs');
const path = require('path');

// ===================== BUG GENERATOR (hàm thuần) =====================
const BUG_NEG = [/\bKHÔNG\b/, /\bkhông\b(?!\s+(khí|gian|bào|trung))/i, /ngoại trừ/i, /\btrừ\b/i, /\bsai\b/i, /chưa (đúng|chính xác)/i];
const BUG_OPT_BAD = [/không phải/i, /cả hai/i, /cả (ba|bốn)/i, /đều (đúng|sai)/i, /^\s*[A-D]\s*(và|,|\.)/, /^\s*cả\b/i, /tất cả/i, /không có đáp án/i, /đáp án khác/i, /còn lại/i, /^\s*không\s+(có\s+)?(ý|câu)/i];
const BUG_CTX = /(hình|bảng|biểu đồ|sơ đồ|đồ thị|tư liệu|đoạn (trích|văn|tư)|bản đồ|lược đồ|bức tranh|ảnh)\s*(sau|bên|dưới|trên|vẽ|minh họa|trong)|(hình ảnh|bảng|biểu đồ|sơ đồ|đồ thị|lược đồ)\b/i;
const BUG_BLANK = /\.{3,}|…+|_{3,}|\(\s*\d+\s*\)/g;

// Dòng có tính toán: có số cùng đơn vị đo/đại lượng (gam, mol, %, N, Pa, cm ...). Năm tháng lịch sử không bị tính.
const BUG_UNIT = /(\d\s*(gam|g|kg|mol|ml|mL|l|lít|cm|mm|m|km|N|Pa|J|W|V|A|Ω|°C|%|amu|M)\b|\d\s*%|\d\s*(cm|m|km)[²³2-3]|N\/m|kg\/m|g\/mol|g\/cm)/;
function bugIsCalcText(s) {
  const t = String(s).replace(/<[^>]+>/g, '');
  return /\d/.test(t) && BUG_UNIT.test(t);
}
// Số giây cho một hồ sơ. mode: relaxed ×2 | normal ×1 | hard ×0,8 (free xử lý ở game: không có đồng hồ)
function bugDossierSeconds(lines, lv, mode) {
  const base = 30 + 5 * (lines.length - 3) + (lv.boss ? 15 : 0);
  let read = 8 + (lv.boss ? 15 : 0);
  lines.forEach(l => { read += 4 + l.text.replace(/<[^>]+>/g, '').length / 15 + (l.calc ? 20 : 0); });
  const mul = { relaxed: 2, normal: 1, hard: 0.8 }[mode] || 1;
  return Math.min(240, Math.max(15, Math.round(Math.max(base, read) * mul)));
}

function bugStripOpt(s) { return String(s).replace(/\s+/g, ' ').trim(); }

// Trả về lý do loại (string) hoặc null nếu đủ điều kiện làm nguồn A.
function bugMcqExcludeReason(q) {
  if (!Array.isArray(q.o) || !(q.c >= 0 && q.c < q.o.length)) return 'dữ liệu lỗi (c ngoài phạm vi)';
  if (q.img) return 'có img';
  if (q.table) return 'có table';
  if (q.o.length < 4) return 'ít hơn 4 đáp án';
  const qq = String(q.q || '');
  if (qq.replace(/\s/g, '').length < 22 || /^(câu|phát biểu|nhận định|ý kiến|nội dung) nào\b/i.test(qq.trim())) return 'câu hỏi quá chung / không có nội dung';
  if (BUG_NEG.some(r => r.test(qq))) return 'có chữ phủ định';
  if (q.o.some(o => BUG_OPT_BAD.some(r => r.test(o)))) return 'đáp án kiểu "Cả/Tất cả/Không có"';
  if (BUG_CTX.test(qq)) return 'tham chiếu hình/bảng/tư liệu';
  if (/\?./s.test(qq.replace(/\?\s*$/, ''))) return 'câu hỏi nhiều phần (có chữ sau dấu ?)';
  if (/(ghép|nối|chọn (phương án|đáp án|câu|phát biểu))/i.test(qq)) return 'dạng lệnh (chọn/ghép/nối)';
  if (/stress|pronunc|underlined|different from|odd one|phát âm|trọng âm/i.test(qq)) return 'câu ngữ âm/trọng âm (không hợp dạng nhận định)';
  const blanks = (qq.match(BUG_BLANK) || []).length;
  if (blanks > 1) return 'nhiều chỗ trống';
  if (qq.length > (bugIsCalcText(qq) ? 300 : 220)) return 'câu hỏi quá dài';
  if (q.o.some(o => String(o).length > 140)) return 'đáp án quá dài';
  const norm = q.o.map(o => bugStripOpt(o).toLowerCase().replace(/[.;]$/, ''));
  if (new Set(norm).size < norm.length) return 'đáp án trùng nhau';
  return null;
}

// Ghép câu hỏi + một đáp án thành một nhận định.
function bugComposeLine(qText, optionText) {
  let q = String(qText).replace(/^\s*(điền (vào chỗ|từ)[^\n]*|chọn[^\n]*:|hãy chọn[^:\n]*:)\s*\n+/i, '');
  q = q.replace(/\s+/g, ' ').trim();
  let o = bugStripOpt(optionText);
  const oNoDot = o.replace(/[.;]+$/, '');
  if (BUG_BLANK.test(q)) {
    BUG_BLANK.lastIndex = 0;
    q = q.replace(BUG_BLANK, oNoDot);
    return /[.!?]$/.test(q) ? q : q + '.';
  }
  BUG_BLANK.lastIndex = 0;
  if (/\?$/.test(q)) return q.replace(/\?+$/, '') + ' → ' + o;
  if (/:$/.test(q)) return q.replace(/:+$/, '') + ': ' + o;
  q = q.replace(/\.+$/, '');
  return q + ' ' + oNoDot + '.';
}

// Ngữ cảnh của câu tf: { ok, topic, why }. Chỉ nhận câu tf mà statement tự đứng được (có chủ đề trong q, hoặc q chỉ là lệnh Đ/S chung).
function bugTfContext(qText) {
  const q = String(qText || '').trim();
  if (/\n|đọc|đoạn|tư liệu|bối cảnh|tình huống|bảng|hình|biểu đồ|sơ đồ|bản đồ/i.test(q) || q.length > 200) return { ok: false, why: 'tf: cần ngữ cảnh ngoài (đoạn/hình/tình huống)' };
  const flat = q.replace(/\s+/g, ' ').replace(/\([^)]*\)/g, '').trim();
  const m = flat.match(/(?:khi nói về|nói về|liên quan đến|khi phản ánh(?: đúng)?|\bvề) ([^,:?]+)/i);
  if (m) {
    const t = m[1].trim();
    if (t.length > 3 && !/đúng|sai|nhận định|ý sau|sau đây/i.test(t)) return { ok: true, topic: t };
  }
  if (flat.length < 60 && /^(xác định|xét tính)/i.test(flat)) return { ok: true, topic: null };
  return { ok: false, why: 'tf: câu dẫn không rõ chủ đề' };
}

// Biến một ngân hàng câu hỏi thành kho "dòng" dùng để ghép hồ sơ.
function bugBuildPool(subjectId, questions) {
  const mcq = [], tf = [], excluded = {};
  const seenTf = new Set();
  questions.forEach(q => {
    if (q.type === 'mcq') {
      const why = bugMcqExcludeReason(q);
      if (why) excluded[why] = (excluded[why] || 0) + 1; else mcq.push(q);
    } else if (q.type === 'tf') {
      const ctx = bugTfContext(q.q);
      if (!ctx.ok) { excluded[ctx.why] = (excluded[ctx.why] || 0) + q.statements.length; return; }
      const topic = ctx.topic;
      q.statements.forEach((s, i) => {
        if (String(s).trim().split(/\s+/).length < 5) { excluded['tf: statement quá ngắn'] = (excluded['tf: statement quá ngắn'] || 0) + 1; return; }
        const key = String(s).trim().toLowerCase();
        if (seenTf.has(key)) { excluded['tf: statement trùng'] = (excluded['tf: statement trùng'] || 0) + 1; return; }
        seenTf.add(key);
        tf.push({ sid: subjectId, qid: q.id + '#' + i, truth: q.answers[i], text: String(s).trim(), topic, explain: q.explain || null });
      });
    } else {
      excluded['type: text (chưa dùng)'] = (excluded['type: text (chưa dùng)'] || 0) + 1;
    }
  });
  return { subjectId, mcq, tf, excluded };
}

function bugTfLineText(item) {
  return item.topic ? 'Về ' + item.topic + ': ' + item.text : item.text;
}

// Chọn dòng cho một hồ sơ. rng: () => [0,1). opts: { lines, bugs, clean, recent:Set }
function bugTokens(s) { return new Set(String(s).toLowerCase().replace(/<[^>]+>/g, ' ').split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3)); }
function bugOverlap(a, b) { let n = 0; a.forEach(w => { if (b.has(w)) n++; }); return n / Math.max(1, Math.min(a.size, b.size)); }

function bugMakeDossier(pool, rng, opts) {
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const recent = opts.recent || new Set();
  const nBugs = opts.clean ? 0 : opts.bugs, nOk = opts.lines - nBugs;
  // "ứng viên": mcq làm được cả dòng đúng lẫn dòng lỗi; tf chỉ làm đúng 1 vai theo đáp án.
  const all = [];
  pool.mcq.forEach(q => all.push({ kind: 'mcq', base: pool.subjectId + ':' + q.id, key: pool.subjectId + ':' + q.id, q, canOk: true, canBug: true }));
  pool.tf.forEach(t => all.push({ kind: 'tf', base: pool.subjectId + ':' + String(t.qid).split('#')[0], key: pool.subjectId + ':' + t.qid, t, canOk: t.truth === true, canBug: t.truth === false }));
  let fresh = all.filter(c => !recent.has(c.key));
  const needFresh = opts.lines * 2;
  if (fresh.filter(c => c.canBug).length < needFresh || fresh.filter(c => c.canOk).length < needFresh) fresh = all; // môn quá ít câu
  const build = (c, role) => {
    if (c.kind === 'mcq') {
      const correct = c.q.o[c.q.c];
      const hint = 'Chủ đề: «' + String(c.q.q).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/^(điền[^\n:]*:|chọn[^\n:]*:)/i, '').trim().split(' ').slice(0, 4).join(' ') + '…»';
      if (role === 'ok') return { key: c.key, kind: 'mcq', bug: false, text: bugComposeLine(c.q.q, correct), hint };
      const wrongIdx = c.q.o.map((_, k) => k).filter(k => k !== c.q.c);
      const k = wrongIdx[Math.floor(rng() * wrongIdx.length)];
      return { key: c.key, kind: 'mcq', bug: true, text: bugComposeLine(c.q.q, c.q.o[k]), fixText: bugComposeLine(c.q.q, correct),
        correctAnswer: correct, wrongAnswer: c.q.o[k], fixOptions: shuffle(c.q.o), hint };
    }
    return { key: c.key, kind: 'tf', bug: role === 'bug', text: bugTfLineText(c.t), explain: c.t.explain,
      hint: c.t.topic ? 'Chủ đề: ' + c.t.topic : 'Chủ đề: ' + (opts.subjectName || 'môn đang chơi') };
  };
  for (let attempt = 0; attempt < 120; attempt++) {
    // Ưu tiên (xác suất cao hơn, không chắc chắn) câu người chơi từng sai: "cuộc đua mũ" với trọng số
    const weak = opts.weak || {};
    const order = list => list.map(c => ({ c, k: -Math.log(1 - rng()) / (1 + 3 * Math.min(3, weak[c.key] || 0)) })).sort((a, b) => a.k - b.k).map(x => x.c);
    const bugCands = order(fresh.filter(c => c.canBug)), okCands = order(fresh.filter(c => c.canOk));
    const chosen = [], bases = new Set(), toks = [];
    const tryAdd = (c, role) => {
      if (bases.has(c.base)) return false;
      const line = build(c, role);
      const tk = bugTokens(line.text);
      if (toks.some(t => bugOverlap(t, tk) > 0.5)) return false;   // tránh các dòng "tiết lộ" nhau
      bases.add(c.base); toks.push(tk); chosen.push(line); return true;
    };
    let nb = 0, no = 0;
    for (const c of bugCands) { if (nb >= nBugs) break; if (tryAdd(c, 'bug')) nb++; }
    for (const c of okCands) { if (no >= nOk) break; if (tryAdd(c, 'ok')) no++; }
    if (nb < nBugs || no < nOk) continue;
    chosen.forEach(l => { l.len = l.text.length; l.calc = bugIsCalcText(l.text); });
    const lens = chosen.map(l => l.len);
    if (Math.max(...lens) / Math.max(1, Math.min(...lens)) > (chosen.some(l => l.calc) ? 2.4 : 1.8)) continue;   // độ dài gần nhau
    return { lines: shuffle(chosen), subjectId: pool.subjectId };
  }
  return null;
}
// ===================== HẾT PHẦN HÀM THUẦN =====================

function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

if (require.main === module) {
  const seed = parseInt(process.argv[2] || '7', 10), nSamples = parseInt(process.argv[3] || '20', 10);
  const rng = mulberry32(seed);
  const dir = path.join(__dirname, '..', 'subjects');
  const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'))).filter(s => s.type !== 'folder').map(s => s.id);
  const pools = [];
  console.log('=== 1. THỐNG KÊ THEO MÔN ===');
  let T = { all: 0, mcq: 0, eligMcq: 0, tfLines: 0, tfTrue: 0, tfFalse: 0 };
  idx.forEach(id => {
    const d = JSON.parse(fs.readFileSync(path.join(dir, id + '.json')));
    const pool = bugBuildPool(id, d.questions);
    pools.push(pool);
    const nMcq = d.questions.filter(q => q.type === 'mcq').length;
    const tfT = pool.tf.filter(t => t.truth).length, tfF = pool.tf.length - tfT;
    T.all += d.questions.length; T.mcq += nMcq; T.eligMcq += pool.mcq.length; T.tfLines += pool.tf.length; T.tfTrue += tfT; T.tfFalse += tfF;
    const usable = pool.mcq.length + pool.tf.length;
    console.log(`\n${id}  (${d.questions.length} câu, ${nMcq} mcq)`);
    console.log(`  mcq đủ điều kiện: ${pool.mcq.length}/${nMcq} | dòng tf: ${pool.tf.length} (đúng ${tfT}, sai ${tfF}) | tổng nguồn: ${usable}`);
    const ex = Object.entries(pool.excluded).sort((a, b) => b[1] - a[1]);
    if (ex.length) console.log('  loại: ' + ex.map(([k, v]) => `${k}=${v}`).join('; '));
    const win = Math.floor(usable / 4.1);
    console.log(`  → cửa sổ "không lặp" tối đa khoảng ${Math.min(20, win)} hồ sơ` + (win < 20 ? '  ⚠ ít hơn 20' : ''));
  });
  console.log('\nTỔNG:', JSON.stringify(T));

  console.log(`\n=== 2. ${nSamples} HỒ SƠ MẪU (seed ${seed}) ===`);
  const big = pools.filter(p => p.mcq.length + p.tf.length >= 12);
  const posCount = {};
  for (let n = 1; n <= nSamples; n++) {
    const pool = big[Math.floor(rng() * big.length)];
    const level = n % 4 === 0 ? { lines: 5, bugs: 2 } : n % 4 === 1 ? { lines: 3, bugs: 1 } : n % 4 === 2 ? { lines: 4, bugs: 1 } : { lines: 5, bugs: 1 };
    const d = bugMakeDossier(pool, rng, level);
    console.log(`\n--- Hồ sơ ${n} [${pool.subjectId}] ${level.lines} dòng, ${level.bugs} lỗi ---`);
    if (!d) { console.log('  (không ghép được)'); continue; }
    d.lines.forEach((l, i) => {
      if (l.bug) posCount[i] = (posCount[i] || 0) + 1;
      console.log(`  ${i + 1}. ${l.bug ? '✘ LỖI' : '✔ đúng'} [${l.kind}] ${l.text}`);
      if (l.bug && l.fixText) console.log(`        ↳ bản đúng: ${l.fixText}`);
      if (l.bug && l.explain) console.log(`        ↳ explain: ${l.explain.slice(0, 120)}`);
    });
  }
  console.log('\nPhân bố vị trí dòng lỗi trong mẫu:', JSON.stringify(posCount));

  console.log('\n=== 3. KIỂM TRA ĐỘ ỔN ĐỊNH (mỗi môn 400 hồ sơ 5 dòng/1 lỗi; 200 hồ sơ boss 2 lỗi) ===');
  const gpos = [0, 0, 0, 0, 0];
  pools.forEach(pool => {
    let fail = 0, failBoss = 0;
    for (let i = 0; i < 400; i++) { const d = bugMakeDossier(pool, rng, { lines: 5, bugs: 1 }); if (!d) fail++; else d.lines.forEach((l, k) => { if (l.bug) gpos[k]++; }); }
    for (let i = 0; i < 200; i++) if (!bugMakeDossier(pool, rng, { lines: 5, bugs: 2 })) failBoss++;
    console.log(`  ${pool.subjectId.padEnd(18)} nguồn=${String(pool.mcq.length + pool.tf.length).padStart(3)} | thất bại 5d/1lỗi: ${fail}/400 | boss: ${failBoss}/200`);
  });
  console.log('  Phân bố vị trí dòng lỗi (tổng):', JSON.stringify(gpos));
}
module.exports = { bugDossierSeconds, bugIsCalcText, bugBuildPool, bugMakeDossier, bugComposeLine, bugMcqExcludeReason, bugTfContext };
