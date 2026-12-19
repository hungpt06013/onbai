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

// Dòng tính toán: lấy từ cờ `calc` ghi sẵn trong từng câu hỏi (subjects/*.json).
// Số giây cho một hồ sơ. mode: relaxed ×2 | normal ×1 | hard ×0,8 (free xử lý ở game: không có đồng hồ)
function bugDossierSeconds(lines, lv, mode) {
  const base = 30 + 5 * (lines.length - 3) + (lv.boss ? 15 : 0);
  let read = 8 + (lv.boss ? 15 : 0);
  lines.forEach(l => { read += 4 + l.text.replace(/<[^>]+>/g, '').length / 15 + (l.calc ? 20 : 0) + (l.media ? 12 : 0); });
  const mul = { relaxed: 2, normal: 1, hard: 0.8 }[mode] || 1;
  return Math.min(240, Math.max(15, Math.round(Math.max(base, read) * mul)));
}

function bugStripOpt(s) { return String(s).replace(/\s+/g, ' ').trim(); }

// Chủ đề trích từ câu dẫn: "... khi nói về X", "... về X" (cắt ở dấu phẩy, hai chấm, hỏi).
function bugStemTopic(stem) {
  const flat = String(stem || '').replace(/\s+/g, ' ').replace(/\([^)]*\)/g, '').trim();
  const m = flat.match(/(?:khi nói về|nói về|liên quan đến|\bvề) ([^,:?]+)/i);
  if (!m) return null;
  const t = m[1].trim();
  return t.length > 3 && !/đúng|sai|nhận định|ý sau|sau đây|phát biểu/i.test(t) ? t : null;
}
const BUG_WRONG_STEM = /(?<![\p{L}])(sai(?!\s+(số|lệch|khác|lầm))|không đúng|không chính xác|chưa đúng|chưa chính xác)(?![\p{L}])/giu;
const BUG_OTHER_NEG = [/\bKHÔNG\b/, /(?<![\p{L}])không(?![\p{L}])(?!\s+(khí|gian|bào|trung))/iu, /ngoại trừ/i, /(?<![\p{L}])trừ(?![\p{L}])/iu];
const BUG_GENERIC = /^\s*(chọn\s+)?(câu|phát biểu|nhận định|ý kiến|nội dung|thông tin|ý|kết luận)\s+nào\b/i;
const bugWords = s => String(s).trim().split(/\s+/).length;
const BUG_ALL = /^\s*(tất cả|toàn bộ)(?![\p{L}])[^.]{0,30}\.?\s*$/iu;                       // đáp án đúng "Tất cả các ý còn lại"
const BUG_NEG_SKIP = /(đồng ý|hay không|có hay|có nên không)/i;
const BUG_NEG_EMPH = /(?<![\p{L}])(KHÔNG(?:\s+PHẢI)?|không(?:\s+phải)?(?![\p{L}])(?!\s+(?:khí|gian|bào|trung))|ngoại trừ|trừ)(?![\p{L}])/giu;
const BUG_GEN2 = /(chọn|đáp án|nào|đúng|sai|sau đây|điền|phát biểu|nhận định)/i;
const BUG_BLANK_OLD = /\.{3,}|…+|_{3,}|\(\s*\d+\s*\)/g;
// Một chỗ trống: "......", "…(1)…", "(1)....", "______"; danh sách đánh số "(1) nội dung" KHÔNG tính là chỗ trống.
const BUG_BLANK2 = /(?:\.{2,}|…+|_{2,})\s*(?:\(\s*\d+\s*\)\s*(?:\.{2,}|…+|_{2,})?)?|\(\s*\d+\s*\)\s*(?:\.{2,}|…+|_{2,})/g;
function bugBlankCount(q) { return (String(q).match(BUG_BLANK2) || []).length; }
// Bỏ lời dẫn đầu câu kiểu "Điền vào chỗ trống cụm từ thích hợp:" / "Điền vào chỗ (...)."
function bugStripLead(q) {
  let s = String(q || '');
  s = s.replace(/^\s*điền vào chỗ\s*\(\s*(?:\.{2,}|…+)\s*\)\s*[.:]?\s*/i, '');
  s = s.replace(/^\s*(điền|hoàn thành|chọn|tìm)[^:.\n]{0,90}:\s+/i, '');
  s = s.replace(/\s*chọn các (?:cụm )?từ[^.]*điền vào chỗ trống[^.]*\.?\s*$/i, '');
  return s;
}
// Tách đáp án thành n phần cho n chỗ trống: "(1) a; (2) b" | "a; b" | "a / b" | "a, b"
function bugOptParts(o, n) {
  const t = bugStripOpt(o).replace(/[.;]+$/, '');
  if (n <= 1) return [t.replace(/^\(\s*\d+\s*\)\s*[:.]?\s*/, '')];
  let parts = null;
  if (/\(\s*\d+\s*\)/.test(t)) {
    const m = t.split(/\s*[;,]?\s*\(\s*\d+\s*\)\s*[:.]?\s*/).map(x => x.replace(/[;,]\s*$/, '').trim()).filter(x => x.length);
    if (m.length === n) parts = m;
  }
  if (!parts) for (const sep of [/\s*;\s*/, /\s+\/\s+/, /\s*,\s*/]) { const p = t.split(sep).map(x => x.trim()); if (p.length === n) { parts = p; break; } }
  return parts && parts.every(x => x.length) ? parts : null;
}
function bugFillBlanks(q, o) {
  const n = bugBlankCount(q); if (!n) return null;
  const parts = bugOptParts(o, n); if (!parts) return null;
  let i = 0; return q.replace(BUG_BLANK2, () => ' ' + parts[i++] + ' ').replace(/\s+/g, ' ').replace(/\s+([.,;:!?)])/g, '$1').trim();
}
// Câu có chữ sau dấu "?": gộp lại khi phần sau chỉ là gợi ý/dữ kiện ("(biết ...)", "Biết ...", "Hãy chọn câu trả lời đúng.")
function bugMergeTail(qq) {
  const flat = String(qq).replace(/\s+/g, ' ').trim();
  const i = flat.indexOf('?'); if (i < 0) return null;
  const before = flat.slice(0, i).trim(), rest = flat.slice(i + 1).trim();
  if (!rest || rest.includes('?') || /\(\s*[a-d1-9]\s*\)|\b[a-d]\)\s/i.test(rest)) return null;
  if (/^hãy chọn (câu|đáp án)[^.]*\.?$/i.test(rest)) return before + '?';
  if (/^\([^()]*\)\.?$/.test(rest)) return before + ' ' + rest.replace(/\.$/, '') + '?';
  if (/^(biết|coi|cho biết|giả sử|lấy)(?![\p{L}])/iu.test(rest) && rest.length < 200) return rest.replace(/\s*$/, '') + ' ' + before + '?';
  return null;
}

// Phân loại một câu mcq: { why } nếu loại, hoặc { kind:'normal'|'standalone'|'neg', q2 | items }.
//  normal     : ghép "câu hỏi + đáp án" thành nhận định
//  standalone : câu dẫn chung chung ("Nhận định nào sau đây đúng?") → dùng chính đáp án làm dòng
//  neg        : câu dẫn "đâu là ý SAI" → đáp án đúng là câu sai, các đáp án còn lại là câu đúng
function bugClassifyMcq(q) {
  if (!Array.isArray(q.o) || !(q.c >= 0 && q.c < q.o.length)) return { why: 'dữ liệu lỗi (c ngoài phạm vi)' };
  if (q.o.length < 3) return { why: 'ít hơn 3 đáp án' };
  const media = (q.img || q.table) ? { img: q.img || null, table: q.table || null } : null;
  let qq = bugStripLead(q.q);
  const calc = q.calc === true;
  const correct = q.o[q.c];
  const allMode = BUG_ALL.test(String(correct)) && bugWords(correct) <= 9;     // "Tất cả các ý còn lại": mọi đáp án khác đều ĐÚNG
  if (!allMode && BUG_OPT_BAD.some(r => r.test(correct))) return { why: 'đáp án đúng kiểu "Cả/Tất cả/Không có"' };
  // Bỏ các đáp án kiểu "Cả A và B / Tất cả / Không có đáp án" khỏi nhóm đáp án sai
  const keep = []; let ci = -1;
  q.o.forEach((o, i) => { if (i === q.c) { ci = keep.length; keep.push(o); } else if (!BUG_OPT_BAD.some(r => r.test(o))) keep.push(o); });
  if (keep.length < 3) return { why: 'bỏ đáp án "Cả/Tất cả" thì còn < 3 phương án' };
  const norm = keep.map(o => bugStripOpt(o).toLowerCase().replace(/[.;]$/, ''));
  if (new Set(norm).size < norm.length) return { why: 'đáp án trùng nhau' };
  if (qq.replace(/\s/g, '').length < 3) return { why: 'câu hỏi trống' };
  // Ngữ cảnh ngoài
  if (media) { if (/(đoạn (trích|văn)|tư liệu|đoạn thông tin)/i.test(qq)) return { why: 'cần đoạn tư liệu (chưa hỗ trợ)' }; }
  else if (BUG_CTX.test(qq)) return { why: 'tham chiếu hình/bảng/tư liệu không có' };
  if (/\?./s.test(qq.replace(/\?\s*$/, ''))) {
    const merged = bugMergeTail(qq);
    if (!merged) return { why: 'câu hỏi nhiều phần (có chữ sau dấu ?)' };
    qq = merged;
  }
  if (/(ghép|nối|chọn (phương án|đáp án|câu|phát biểu))/i.test(qq) && !BUG_GENERIC.test(qq)) return { why: 'dạng lệnh (chọn/ghép/nối)' };
  if (/stress|pronunc|underlined|different from|odd one|phát âm|trọng âm/i.test(qq)) return { why: 'câu ngữ âm/trọng âm (không hợp dạng nhận định)' };
  // Chỗ trống: nhiều chỗ trống chỉ nhận khi đáp án tách được thành đúng từng phần
  const nb = bugBlankCount(qq);
  if (nb > 1) { if (!keep.every(o => bugOptParts(o, nb))) return { why: 'nhiều chỗ trống' }; }
  else if (nb === 0 && (qq.match(BUG_BLANK_OLD) || []).length > 1) return { why: 'nhiều chỗ trống' };
  const L = o => String(o).length;
  if (qq.length > (/\(\s*[a-dA-D1-9]\s*\)/.test(qq) ? 380 : 520)) return { why: 'câu hỏi quá dài' };
  if (keep.some(o => L(o) > 300)) return { why: 'đáp án quá dài' };
  const full = keep.every(o => bugWords(o) >= 5 && /^[\p{Lu}\d"“(]/u.test(String(o).trim()));   // câu hoàn chỉnh: ≥5 từ, bắt đầu bằng chữ hoa
  // Phủ định
  const hasWrong = new RegExp(BUG_WRONG_STEM.source, 'iu').test(qq);
  const rest = qq.replace(BUG_WRONG_STEM, ' ');
  const otherNeg = BUG_OTHER_NEG.some(r => r.test(rest));
  if (hasWrong && otherNeg) return { why: 'phủ định kiểu loại trừ (không/trừ/ngoại trừ)' };
  if (hasWrong) {
    if (allMode) return { why: 'câu "chọn ý sai" kèm đáp án "Tất cả"' };
    if (!full) return { why: 'câu "chọn ý sai" nhưng đáp án không phải câu hoàn chỉnh' };
    const topic = bugStemTopic(qq);
    return { kind: 'neg', calc, items: keep.map((o, i) => ({ truth: i !== ci, text: bugStripOpt(o) })), topic, media, qid: q.id,
      explain: 'Đề gốc hỏi: «' + qq.replace(/\s+/g, ' ').trim() + '». Đây là nhận định sai.' };
  }
  if (otherNeg) {
    // Giữ nguyên chữ phủ định trong câu, in đậm để người chơi không đọc sót
    if (BUG_NEG_SKIP.test(qq)) return { why: 'phủ định kiểu loại trừ (không/trừ/ngoại trừ)' };
    qq = qq.replace(BUG_NEG_EMPH, '<b>$1</b>');
  }
  // Câu dẫn chung chung
  const stripped = qq.replace(/\s+/g, ' ').trim();
  const shortLen = stripped.replace(/\s/g, '').length < 22;
  const generic = BUG_GENERIC.test(stripped) || (shortLen && (bugWords(stripped) < 2 || BUG_GEN2.test(stripped)));
  if (allMode) {
    const others = keep.filter((_, i) => i !== ci);
    if (generic) {
      if (!full) return { why: 'câu hỏi quá chung / không có nội dung' };
      return { kind: 'all', calc, topic: bugStemTopic(qq), media, qid: q.id, items: others.map(o => ({ text: bugStripOpt(o) })) };
    }
    return { kind: 'all', calc, topic: null, media, qid: q.id, items: others.map(o => ({ text: bugComposeLine(qq, o) })) };
  }
  if (generic) {
    if (!full) return { why: 'câu hỏi quá chung / không có nội dung' };
    return { kind: 'standalone', q2: { id: q.id, q: qq, o: keep, c: ci, standalone: true, topic: bugStemTopic(qq), media, calc } };
  }
  return { kind: 'normal', q2: { id: q.id, q: qq, o: keep, c: ci, media, calc } };
}
// Lý do loại (hoặc null) — giữ lại cho script thống kê
function bugMcqExcludeReason(q) { const r = bugClassifyMcq(q); return r.why || null; }

// Ghép câu hỏi + một đáp án thành một nhận định.
function bugComposeLine(qText, optionText) {
  let q = bugStripLead(String(qText)).replace(/^\s*(điền (vào chỗ|từ)[^\n]*|chọn[^\n]*:|hãy chọn[^:\n]*:)\s*\n+/i, '');
  q = q.replace(/\s+/g, ' ').trim();
  if (bugBlankCount(q) >= 1) {
    const filled = bugFillBlanks(q, optionText);
    if (filled != null) return /[.!?]$/.test(filled) ? filled : filled + '.';
  }
  const o = bugStripOpt(optionText);
  const oNoDot = o.replace(/[.;]+$/, '');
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
      const r = bugClassifyMcq(q);
      if (r.why) excluded[r.why] = (excluded[r.why] || 0) + 1;
      else if (r.kind === 'neg') {
        r.items.forEach((it, i) => tf.push({ sid: subjectId, qid: r.qid + '#n' + i, truth: it.truth, text: it.text, topic: r.topic, explain: r.explain, media: r.media, src: 'neg', calc: r.calc }));
      } else if (r.kind === 'all') {
        r.items.forEach((it, i) => tf.push({ sid: subjectId, qid: r.qid + '#a' + i, truth: true, text: it.text, topic: r.topic, explain: null, media: r.media, src: 'all', calc: r.calc }));
      } else { r.q2.src = r.kind; mcq.push(r.q2); }
    } else if (q.type === 'tf') {
      const ctx = bugTfContext(q.q);
      if (!ctx.ok) { excluded[ctx.why] = (excluded[ctx.why] || 0) + q.statements.length; return; }
      const topic = ctx.topic;
      q.statements.forEach((s, i) => {
        if (String(s).trim().split(/\s+/).length < 5) { excluded['tf: statement quá ngắn'] = (excluded['tf: statement quá ngắn'] || 0) + 1; return; }
        const key = String(s).trim().toLowerCase();
        if (seenTf.has(key)) { excluded['tf: statement trùng'] = (excluded['tf: statement trùng'] || 0) + 1; return; }
        seenTf.add(key);
        tf.push({ sid: subjectId, qid: q.id + '#' + i, truth: q.answers[i], text: String(s).trim(), topic, explain: q.explain || null, calc: q.calc === true });
      });
    } else {
      excluded['type: text (chưa dùng)'] = (excluded['type: text (chưa dùng)'] || 0) + 1;
    }
  });
  return { subjectId, mcq, tf, excluded, kinds: { standalone: mcq.filter(x => x.src === 'standalone').length, neg: tf.filter(x => x.src === 'neg').length } };
}

function bugLineText(q, opt) {
  if (q.standalone) { const o = bugStripOpt(opt); return q.topic ? 'Về ' + q.topic + ': ' + o : o; }
  return bugComposeLine(q.q, opt);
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
      const hint = c.q.standalone ? 'Chủ đề: ' + (c.q.topic || opts.subjectName || 'môn đang chơi') : 'Chủ đề: «' + String(c.q.q).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/^(điền[^\n:]*:|chọn[^\n:]*:)/i, '').trim().split(' ').slice(0, 4).join(' ') + '…»';
      if (role === 'ok') return { key: c.key, kind: 'mcq', bug: false, text: bugLineText(c.q, correct), hint, media: c.q.media || null, calc: c.q.calc === true };
      const wrongIdx = c.q.o.map((_, k) => k).filter(k => k !== c.q.c);
      const k = wrongIdx[Math.floor(rng() * wrongIdx.length)];
      return { key: c.key, kind: 'mcq', bug: true, text: bugLineText(c.q, c.q.o[k]), fixText: bugLineText(c.q, correct), media: c.q.media || null, calc: c.q.calc === true,
        correctAnswer: correct, wrongAnswer: c.q.o[k], fixOptions: shuffle(c.q.o), hint };
    }
    return { key: c.key, kind: 'tf', bug: role === 'bug', text: bugTfLineText(c.t), explain: c.t.explain, media: c.t.media || null, calc: c.t.calc === true,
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
    chosen.forEach(l => { l.len = l.text.length; });
    const lens = chosen.map(l => l.len);
    const ratio = Math.max(...lens) > 200 ? 3.2 : (chosen.some(l => l.calc) ? 2.4 : 1.8);
    if (Math.max(...lens) / Math.max(1, Math.min(...lens)) > ratio) continue;   // độ dài gần nhau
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
module.exports = { bugDossierSeconds, bugBuildPool, bugMakeDossier, bugComposeLine, bugMcqExcludeReason, bugTfContext };
