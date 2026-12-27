# GEMINI.md — Quy tắc vận hành tự động cho dự án `onbai`

Tài liệu này là quy chuẩn bắt buộc dành cho AI khi thực hiện bất kỳ công việc nào (sửa lỗi, thêm tính năng, cập nhật đề ôn tập, chỉnh giao diện) trong repository `onbai` (`https://github.com/hungpt06013/onbai`).

---

## Tổng quan kiến trúc dự án (Đã khảo sát thực tế)

- **Loại ứng dụng:** Static Single-Page Application (SPA) thuần HTML/CSS/JS — **không** có `package.json`, bundler, linter cấu hình sẵn, hay test framework.
- **Cấu trúc file chính:**
  - `index.html` (~5.430 dòng): Toàn bộ giao diện, CSS inline, Tailwind CSS (CDN), KaTeX 0.16.11 (CDN — **chỉ** dùng cho minigame Hằng đẳng thức, không parse trong câu hỏi quiz), Firebase Realtime Database compat SDK 10.7.1 (`onlineCount` / node `presence`), router (`BASE_PATH = '/onbai'`), quiz engine, bộ lọc dạng câu (`typeFilter`), bộ lọc theo bài/phần (`lessonFilter`, hỗ trợ 2 cấp `phan` → `bai`), phím tắt khi làm bài, game **Săn Bug Kiến Thức**, minigame **Hằng đẳng thức** (`MathEngine`), và cơ chế tự động kiểm tra cập nhật (`version.json` mỗi 30 giây).
  - `404.html`: Script điều hướng SPA cho GitHub Pages (`pathSegmentsToKeep = 1` cho `/onbai`), chuyển đường dẫn thành query `?p=/...&q=...[&bf=1]` để `index.html` khôi phục bằng `history.replaceState` và giữ cờ điều hướng Back/Forward (`bf=1`).
  - `version.json`: File phiên bản JSON (`{"version":"..."}`), được GitHub Actions tự ghi đè timestamp UTC khi deploy lên GitHub Pages.
  - `README.md`: Ghi chú ngắn của chủ repo (không chứa hướng dẫn kỹ thuật).
  - `tools/bug-gen-check.js`: Script Node.js kiểm tra bộ sinh đề (pure functions) cho game **Săn Bug Kiến Thức**. Chạy bằng `node tools/bug-gen-check.js [seed] [số hồ sơ mẫu]`.
  - `images/`: Thư mục chứa hình ảnh nội bộ (thay thế URL ngoài như postimage).
  - `subjects/index.json`: Danh mục 33 mục gồm 32 môn học và 1 thư mục (`type: "folder"`, hiện có `lop8_luutru`). Mỗi môn có `id` tiền tố `lop7_` hoặc `lop8_`, `label`, `subtitle`, `gradient`, `hoverGradient`, `icon`, và tùy chọn `folder`, `typeFilter`, `lessonFilter` (`true` → hiện thanh chọn bài dựa trên trường `bai`; nếu có thêm trường `phan` từ 2 phần trở lên thì hiện thanh chọn 2 cấp `Phần → Bài/Đề/Chương`).
  - `subjects/draft.json`: File mẫu nội bộ (không đăng ký trong `index.json`), tài liệu hóa đầy đủ schema của mọi dạng câu hỏi và trường tùy chọn.
  - `subjects/lop7_*.json` (7 môn) và `subjects/lop8_*.json` (25 môn): Ngân hàng câu hỏi JSON với cấu trúc `{ "fullName": "...", "questions": [...] }`:
    - `mcq`: Trắc nghiệm — `q`, `o` (mảng đáp án, hỗ trợ HTML cơ bản như `<u>`, `<b>`, `<sub>`, `<sup>`, `<br>`), `c` (chỉ số 0-based **hoặc** mảng chỉ số khi có nhiều đáp án cùng đúng).
    - `tf`: Đúng/Sai — `q`, `statements` (1–6 mệnh đề, nhãn a–f; 1 mệnh đề thì ẩn nhãn), `answers` (mảng boolean tương ứng; mỗi ý đúng tính `1/total` điểm).
    - `text`: Điền đáp án — `q`, `a` (mảng đáp án chấp nhận, `a[0]` là đáp án chính theo SGK), tùy chọn `allValid: true` (mọi đáp án trong `a` đúng ngang nhau, không hiện "SGK gọi là").
    - Trường tùy chọn dùng chung: `id`, `img` (1 URL chuỗi hoặc mảng URL), `table` (`{ "headers": [...], "rows": [[...]] }`), `hint`, `explain`, `calc` (`true` cho câu tính toán — game Săn Bug Kiến Thức dùng cờ này để gắn nhãn và cộng thêm thời gian đọc), `phan` (vd. `"Phần 2: Đề cương học tập"`), `bai` (vd. `"Bài 4"` cho `lessonFilter`).
    - **Quy ước công thức:** Không viết cú pháp LaTeX (`$...$`, `\dfrac`, `\cdot`, `\%`, …) trong file câu hỏi JSON vì quiz engine hiển thị trực tiếp chuỗi/HTML và không chạy KaTeX cho câu hỏi. Dùng HTML cơ bản (`<sub>`, `<sup>`, …) hoặc ký tự Unicode (`₂`, `₃`, `×`, `·`, `°`, `→`, `−`, …); xem mẫu trong `lop8_gk1hoa.json` (vd. `C% = (m<sub>ct</sub> / m<sub>dd</sub>) × 100%.`).
- **Định tuyến (Routing):**
  - `BASE_PATH = '/onbai'`, các route hợp lệ: `/onbai/`, `/onbai/lop7`, `/onbai/lop7/<slug>`, `/onbai/lop8`, `/onbai/lop8/<slug>`, `/onbai/minigame`, `/onbai/minigame/hangdangthuc`.
  - `<slug>` là `id` môn/thư mục đã bỏ tiền tố `lop7_` hoặc `lop8_` (ví dụ `lop8_tx1ly` → `/onbai/lop8/tx1ly`).
- **Phím tắt khi làm bài (khối `PHÍM TẮT KHI LÀM BÀI` trong `index.html`):**
  - Trắc nghiệm: `1`–`4` chọn đáp án theo thứ tự đang hiển thị.
  - Đúng/Sai: `Đ` (hoặc `D`) = Đúng, `S` = Sai, trả lời lần lượt từng ý a, b, c, d.
  - `Backspace`: xóa đáp án vừa chọn.
  - `Enter`: nộp bài / kiểm tra đáp án; nhấn thêm 1 lần để qua câu tiếp theo (ở chế độ làm bài đầy đủ: `Enter` qua câu kế, ở câu cuối thì nộp bài; câu viết hỗ trợ tự focus ô nhập khi nhấn `Enter`).
- **Cách chạy thử trên máy (Local):**
  - Vì dự án dùng đường dẫn gốc `/onbai/` (`BASE_PATH = '/onbai'` và fetch `/onbai/version.json`), cần chạy local HTTP server phục vụ nội dung repo dưới tiền tố `/onbai/` (dùng Node.js có sẵn trên máy; **không** giả định máy có Python hay npm scripts).
  - Mở trực tiếp `index.html` bằng giao thức `file://` sẽ không chạy đúng router và các lệnh `fetch()`.
- **Nền tảng triển khai (Deploy):**
  - **GitHub Pages** thông qua GitHub Actions (`.github/workflows/pages.yml`), tự động chạy khi push lên nhánh `main` (hoặc `workflow_dispatch`).
  - Workflow tạo lại `version.json`, copy `index.html`, `404.html`, `version.json`, `subjects/`, `tools/` và `images/` vào `_site/`, sau đó upload artifact và deploy lên GitHub Pages.

---

## Mục 1 – Tác phong & Tự động hóa tuyệt đối

1. **Thực thi ngay lập tức:** Khi nhận yêu cầu sửa lỗi, thêm tính năng hoặc cập nhật đề ôn tập, **THỰC HIỆN NGAY LẬP TỨC**. Không hỏi lại xác nhận không cần thiết, không giải thích dài dòng trước khi bắt tay vào làm.
2. **Đọc ngầm cấu trúc trước khi sửa:** Trước khi chỉnh sửa bất kỳ file nào, luôn tự đọc các phần liên quan trong `index.html`, `404.html`, `subjects/index.json`, `subjects/draft.json`, file `subjects/<id>.json` mục tiêu, `tools/bug-gen-check.js` (nếu động đến game Săn Bug hoặc schema câu hỏi) và `.github/workflows/pages.yml` để đảm bảo:
   - Giữ đúng quy ước `BASE_PATH = '/onbai'`, `pathSegmentsToKeep = 1`, và các route hiện có.
   - Giữ đúng schema JSON của `subjects/index.json` và 3 loại câu hỏi `mcq` / `tf` / `text` (kể cả `c` mảng, `allValid`, `img`, `table`, `hint`, `explain`, `calc`, `phan`, `bai`).
   - Giữ nhất quán phong cách giao diện (Tailwind CSS, Dark Mode, KaTeX) và luồng học tập hiện có.

---

## Mục 2 – Nguyên tắc bảo toàn dữ liệu & Trải nghiệm người dùng

1. **Bảo toàn dữ liệu câu hỏi & bài ôn tập:**
   - Tuyệt đối không làm hỏng cấu trúc JSON, không làm mất `id`, `q`, đáp án (`o`, `statements`, `a`), đáp án đúng (`c`, `answers`), `img`, `table`, `hint`, `explain`, `calc`, `phan` hoặc `bai` hiện có khi chỉnh sửa.
   - Không dùng cú pháp LaTeX (`$...$`, `\dfrac`, `\cdot`, `\%`, …) trong dữ liệu câu hỏi `subjects/*.json` (KaTeX chỉ dùng cho minigame Hằng đẳng thức); thay bằng HTML cơ bản (`<sub>`, `<sup>`, `<u>`, `<b>`, `<br>`) hoặc ký tự Unicode (`₂`, `₃`, `×`, `·`, `°`, `→`, `−`, …).
   - Không viết giải thích kiểu "ý A, ý B" trong `mcq` vì thứ tự đáp án bị xáo trộn khi làm bài.
   - Khi thêm môn học mới tại `subjects/<id>.json`, phải đăng ký đầy đủ metadata trong `subjects/index.json` với tiền tố `lop7_` hoặc `lop8_` đúng lớp; giữ nguyên `subjects/draft.json` làm file mẫu nội bộ (không đưa vào `subjects/index.json`).
   - Nếu sửa logic sinh đề **Săn Bug Kiến Thức**, đồng bộ cả hàm thuần trong `tools/bug-gen-check.js` và bản dán trong `index.html`.
2. **Bảo toàn tiến độ học tập & tùy chọn người dùng trong `localStorage`:**
   - Tuyệt đối không xóa, đổi tên key hoặc làm sai lệch schema các key sau nếu không có migration an toàn:
     - `quizSavedState`: Tiến độ làm bài đang dở.
     - Các key giao diện/cập nhật: `darkMode`, `navCollapsed`, `mobileNavStyle`, `fullNavHidden`, `randomNavHidden`, `warningsEnabled`, `lastNotifiedVersion`.
     - Các key bộ đếm online: `browserId`, `activeTabs_<browserId>`.
   - Không làm hỏng logic đếm người online trên Firebase Realtime Database (`presence` / `onlineCount`).
3. **Trải nghiệm đa thiết bị (Responsive) & Chủ đề màu:**
   - Mọi thay đổi giao diện phải hiển thị gọn gàng, không tràn ngang, không vỡ layout trên cả desktop (≥ 1024px) lẫn mobile (< 1024px, cả chế độ `inline` và `drawer` của thanh điều hướng câu hỏi), đồng thời hoạt động đúng ở cả Light Mode lẫn Dark Mode.

---

## Mục 3 – Quy trình kiểm thử & Tự sửa lỗi (Self-healing)

Sau khi sửa code hoặc dữ liệu, bắt buộc thực hiện kiểm tra tự động trước khi commit:

1. **Kiểm tra dữ liệu JSON & Schema:**
   - Parse toàn bộ file `subjects/*.json` và `version.json` bằng Node.js (`node -e ...`) để đảm bảo JSON hợp lệ 100%, mọi môn trong `subjects/index.json` (trừ `type: "folder"`) đều có file tương ứng, và mọi câu hỏi tuân thủ đúng schema `mcq` / `tf` / `text` (`c` nằm trong phạm vi `o`, `answers.length === statements.length`, `a` là mảng không rỗng).
2. **Kiểm tra cú pháp JavaScript:**
   - Trích xuất toàn bộ các thẻ `<script>` inline trong `index.html` và `404.html` rồi kiểm tra cú pháp bằng Node.js (`new Function(...)` hoặc `node --check`) để đảm bảo không có lỗi cú pháp.
3. **Kiểm tra công cụ nội bộ (khi sửa đề hoặc game Săn Bug):**
   - Chạy `node tools/bug-gen-check.js` để xác nhận bộ sinh đề cho game Săn Bug Kiến Thức không phát sinh lỗi.
4. **Kiểm tra runtime & giao diện (khi sửa JS/HTML/CSS/routing):**
   - Khởi chạy local HTTP server phục vụ repo dưới prefix `/onbai/` và kiểm tra các luồng chính (trang chủ, `/onbai/lop7`, `/onbai/lop8`, mở môn học, lọc dạng/bài, nộp bài, phím tắt, Săn Bug Kiến Thức, minigame Hằng đẳng thức):
     - Không có lỗi console, không có uncaught runtime error, không có lỗi fetch 404 tới `subjects/index.json`, `subjects/*.json`, hoặc `/onbai/version.json`.
     - Layout desktop và mobile không vỡ.
5. **Vòng lặp tự sửa lỗi (Self-healing):**
   - Nếu bất kỳ bước kiểm tra nào **FAIL**, tự đọc log/lỗi, tự sửa code/dữ liệu và chạy kiểm tra lại từ đầu cho đến khi **PASS 100%** mới được chuyển sang bước đóng gói & push.

---

## Mục 4 – Quy trình đóng gói, Cập nhật Web & Tự động Push lên GitHub

1. **Đồng bộ danh sách file deploy & chống dính cache:**
   - Vì dự án không có bước build (`npm run build`), kiểm tra `.github/workflows/pages.yml` (bước `Prepare site folder`): nếu thêm file/thư mục tĩnh mới cần phục vụ trên web, bắt buộc thêm lệnh `cp` tương ứng vào workflow.
   - Giữ nguyên cơ chế chống dính cache: query `?_=<Date.now()>` và `{ cache: 'no-store' }` cho các lệnh `fetch()` dữ liệu (`subjects/index.json`, `subjects/*.json`, `/onbai/version.json`). Khi push lên `main`, GitHub Actions tự tạo `version.json` mới để kích hoạt thông báo cập nhật cho người dùng.
2. **Xác minh Git & Remote:**
   - Chạy `git status` để chắc chắn không commit nhầm file tạm/rác.
   - Chạy `git remote -v` để xác nhận `origin` trỏ đúng tới `https://github.com/hungpt06013/onbai`.
3. **Commit & Push tự động:**
   - Chạy `git add -A` (hoặc add đúng các file thuộc phạm vi thay đổi).
   - Commit với message ngắn gọn, rõ ràng mô tả đúng nội dung vừa làm.
   - Chạy `git push origin main` ngay lập tức để kích hoạt GitHub Actions deploy tự động lên GitHub Pages.

---

## Mục 5 – Báo cáo cuối cùng

Chỉ gửi báo cáo cho người dùng **sau khi mọi kiểm tra đã PASS 100% và `git push origin main` thành công**. Báo cáo phải ngắn gọn, trung thực và gồm:
1. Danh sách các file đã tạo/sửa.
2. Tính năng vừa thêm hoặc lỗi vừa sửa.
3. Kết quả kiểm tra thực tế đã chạy (JSON/schema, cú pháp JS, `tools/bug-gen-check.js` nếu liên quan, runtime/UI nếu có) và trạng thái push lên `origin/main`.
