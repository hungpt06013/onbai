# GEMINI.md — Quy tắc vận hành tự động cho dự án `onbai`

Tài liệu này quy định quy trình làm việc bắt buộc dành cho AI khi thực hiện bất kỳ thay đổi nào (sửa lỗi, thêm tính năng, cập nhật đề ôn tập, chỉnh giao diện) trong repository `onbai` (`https://github.com/hungpt06013/onbai`).

---

## Tổng quan kiến trúc dự án (Tham chiếu nhanh)

- **Loại ứng dụng:** Static Single-Page Application (SPA) thuần HTML/CSS/JS, không dùng bundler hay `package.json`.
- **File lõi:**
  - `index.html`: Toàn bộ giao diện, CSS inline + Tailwind CSS (CDN), KaTeX (CDN), Firebase Realtime Database compat SDK (bộ đếm người online), router (`BASE_PATH = '/onbai'`), quiz engine, math engine (minigame Hằng đẳng thức) và cơ chế kiểm tra cập nhật (`version.json`).
  - `404.html`: Script điều hướng SPA cho GitHub Pages (`pathSegmentsToKeep = 1` cho `/onbai`), chuyển đường dẫn thành query `?p=/...` để `index.html` khôi phục bằng `history.replaceState`.
  - `version.json`: File phiên bản (được GitHub Actions ghi đè timestamp UTC khi build), `index.html` polling mỗi 30 giây để thông báo người dùng reload khi có bản mới.
  - `subjects/index.json`: Danh mục môn học và thư mục (`type: "folder"`, ví dụ `lop8_luutru`). Mỗi môn có `id` bắt đầu bằng `lop7_` hoặc `lop8_`, `label`, `subtitle`, `gradient`, `hoverGradient`, `icon`, tùy chọn `folder`, `typeFilter`, `lessonFilter` (true → hiện thanh chọn bài, cần trường `bai` trong từng câu hỏi, vd. `"bai": "Bài 4"`).
  - `subjects/*.json`: Ngân hàng câu hỏi từng môn (`{ "fullName": "...", "questions": [...] }`) với 3 loại câu hỏi (mỗi câu có thể có thêm trường tùy chọn `bai`): `mcq` (`q`, `o`, `c`), `tf` (`q`, `statements`, `answers`), `text` (`q`, `a`, tùy chọn `allValid`, `explain`).
- **Triển khai (Deploy):** GitHub Actions (`.github/workflows/pages.yml`) tự động build `_site/` và deploy lên **GitHub Pages** mỗi khi push lên nhánh `main`.
  - *Lưu ý:* Workflow chỉ copy `index.html`, `404.html`, `version.json` và thư mục `subjects/`. Nếu thêm file tĩnh mới ở thư mục gốc (CSS/JS/ảnh), bắt buộc phải cập nhật bước `Prepare site folder` trong `.github/workflows/pages.yml`.

---

## Mục 1 – Tác phong & Tự động hóa tuyệt đối

1. **Thực thi ngay lập tức:** Khi nhận yêu cầu sửa lỗi, thêm tính năng hoặc cập nhật dữ liệu, **THỰC HIỆN NGAY LẬP TỨC**. Không hỏi lại xác nhận không cần thiết, không giải thích dài dòng trước khi bắt tay vào làm.
2. **Đọc ngầm cấu trúc trước khi sửa:** Trước khi chỉnh sửa code hoặc dữ liệu, luôn tự đọc các phần liên quan trong `index.html`, `subjects/index.json`, file `subjects/<id>.json` mục tiêu và `.github/workflows/pages.yml` để đảm bảo:
   - Giữ đúng quy ước định tuyến `BASE_PATH = '/onbai'` và `<base href="/onbai/" />`.
   - Giữ đúng schema JSON của `subjects/index.json` và các loại câu hỏi `mcq` / `tf` / `text`.
   - Giữ nhất quán phong cách giao diện (Tailwind utility classes, Dark Mode overrides, KaTeX rendering) và luồng học tập hiện có.

---

## Mục 2 – Nguyên tắc bảo toàn dữ liệu & Trải nghiệm người dùng

1. **Bảo toàn dữ liệu bài tập:**
   - Không làm hỏng cấu trúc JSON, không làm mất `id`, đáp án đúng (`c`, `answers`, `a`), hoặc nội dung câu hỏi/giải thích hiện có khi thêm hoặc sửa đề.
   - Khi thêm môn học mới vào `subjects/<id>.json`, phải đăng ký đầy đủ metadata tương ứng trong `subjects/index.json` với tiền tố `lop7_` hoặc `lop8_` đúng lớp.
2. **Bảo toàn tiến độ & tùy chọn người dùng trong `localStorage`:**
   - Tuyệt đối không xóa, đổi tên key hoặc làm sai lệch cấu trúc dữ liệu đang lưu của người dùng nếu không có yêu cầu di trú (migration) an toàn, đặc biệt là:
     - `quizSavedState` (tiến độ làm bài đang dở, đáp án, điểm, hàng đợi random, vị trí cuộn).
     - Các key tùy chọn/trạng thái: `darkMode`, `navCollapsed`, `mobileNavStyle`, `warningsEnabled`, `lastNotifiedVersion`, `browserId`.
   - Không làm ảnh hưởng đến bộ đếm online Firebase Realtime Database (`onlineCount`).
3. **Trải nghiệm đa thiết bị (Responsive):**
   - Mọi thay đổi giao diện phải hiển thị mượt mà, không vỡ layout, không tràn ngang trên cả màn hình máy tính (desktop) lẫn điện thoại (mobile), đồng thời hoạt động đúng ở cả chế độ Sáng (Light) và Tối (Dark Mode).

---

## Mục 3 – Quy trình kiểm thử & Tự sửa lỗi (Self-healing)

Sau khi sửa code hoặc dữ liệu, bắt buộc thực hiện kiểm tra tự động trước khi commit:

1. **Kiểm tra cú pháp & dữ liệu:**
   - Xác thực toàn bộ file JSON trong `subjects/` và `version.json` hợp lệ (parse JSON không lỗi, đúng schema `fullName` + `questions` với `type` thuộc `mcq | tf | text`).
   - Kiểm tra cú pháp JavaScript nhúng trong `index.html` và `404.html` (trích xuất các thẻ `<script>` và kiểm tra bằng `node --check` hoặc parser tương đương để đảm bảo không có lỗi cú pháp).
2. **Kiểm tra runtime trên trình duyệt / local server:**
   - Khi có thay đổi về logic JS, routing, hoặc giao diện trong `index.html`: khởi chạy local HTTP server phục vụ repo dưới prefix `/onbai/` (hoặc kiểm tra qua headless browser / browser subagent) để xác nhận:
     - Trang chủ, màn hình lớp (`/onbai/lop7`, `/onbai/lop8`), mở môn học, làm bài, và minigame tải sạch sẽ.
     - **Không có lỗi console / uncaught runtime error / lỗi fetch 404** đối với `subjects/index.json` và `subjects/*.json`.
     - Giao diện desktop và mobile không vỡ layout.
3. **Vòng lặp tự sửa lỗi (Self-healing):**
   - Nếu phát hiện bất kỳ lỗi nào (**FAIL**) ở bước kiểm tra cú pháp, JSON, hoặc runtime, tự đọc log/lỗi, tự sửa code và chạy kiểm tra lại từ đầu cho đến khi **PASS 100%** mới được phép chuyển sang bước đóng gói và push.

---

## Mục 4 – Quy trình đóng gói, Cập nhật Web & Tự động Push lên GitHub

1. **Kiểm tra đồng bộ triển khai & chống dính cache:**
   - Đảm bảo mọi file mới cần phục vụ trên web đều được copy trong `.github/workflows/pages.yml` (mục `Prepare site folder`).
   - Lưu ý rằng các `fetch()` tới `subjects/index.json`, `subjects/*.json` và `/onbai/version.json` đã gắn query `?_=` + `Date.now()` và `{ cache: 'no-store' }`; khi push lên `main`, GitHub Actions sẽ tự tạo `version.json` mới để kích hoạt thông báo cập nhật cho người dùng đang mở trang. Nếu có thêm tài nguyên tĩnh mới (CSS/JS/ảnh), áp dụng cơ chế chống cache tương ứng.
2. **Xác minh Git & Remote:**
   - Chạy `git status` để kiểm tra đúng các file cần thay đổi (không commit nhầm file tạm/rác).
   - Chạy `git remote -v` để xác nhận `origin` trỏ đúng tới `https://github.com/hungpt06013/onbai` (hoặc `hungpt06013/onbai`).
3. **Commit & Push tự động:**
   - Chạy `git add -A` (hoặc add các file thuộc phạm vi thay đổi).
   - Commit với message ngắn gọn, rõ ràng mô tả đúng nội dung thay đổi.
   - Chạy `git push origin main` ngay lập tức để kích hoạt GitHub Actions deploy tự động lên GitHub Pages.

---

## Mục 5 – Báo cáo cuối cùng

Chỉ gửi báo cáo cho người dùng **sau khi mọi kiểm tra đã PASS 100% và `git push origin main` thành công**. Báo cáo phải ngắn gọn, trung thực và nêu rõ:
1. Danh sách các file đã tạo/sửa.
2. Tính năng vừa thêm hoặc lỗi vừa sửa.
3. Kết quả kiểm tra thực tế đã chạy (JSON validation, JS syntax check, runtime/UI check) và trạng thái push lên `origin/main`.


---

## Phụ lục – Phím tắt khi làm bài

- Trắc nghiệm: `1`,`2`,`3`,`4` chọn đáp án theo thứ tự đang hiện (thay A,B,C,D).
- Đúng/Sai: `Đ` (hoặc `D`) = Đúng, `S` = Sai, trả lời lần lượt từng ý a, b, c, d.
- `Backspace`: xóa đáp án vừa chọn.
- `Enter`: nộp bài / kiểm tra đáp án; nhấn thêm 1 lần để qua câu tiếp theo (chế độ làm bài đầy đủ: Enter = qua câu kế, ở câu cuối = nộp bài).
- Code nằm ở khối `PHÍM TẮT KHI LÀM BÀI` trong `index.html`.
