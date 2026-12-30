# XoSoVN Live Worker (Cloudflare Workers — Kiến trúc AI 3 Tầng Miễn Phí)

Cloudflare Worker phục vụ trọn gói website **XoSoVN Live & Smart** trên `https://xoso.dulieu.top` với 2 năng lực cốt lõi:

1. **Cập nhật kết quả xổ số trực tiếp từng phút** (`16:15` Miền Nam, `17:15` Miền Trung, `18:00` Vietlott, `18:15` Miền Bắc) + Edge Cache 30 giây trong giờ quay + Cron Trigger mỗi 2 phút (`16:00–18:59` giờ VN).
2. **Kiến trúc AI 3 tầng tự động chuyển mạch (Text/JSON & Vision/OCR)** chạy hoàn toàn phía máy chủ:
   - **Tầng 1 (Ưu tiên số 1 — 0 VNĐ, không cần API Key ngoài):** Cloudflare Workers AI (`env.AI.run`) qua `[ai] binding = "AI"` trong `wrangler.toml`.
   - **Tầng 2 (Dự phòng 1 — 0 VNĐ, tốc độ siêu nhanh):** Groq API (`GROQ_API_KEY` hoặc nhiều key xoay vòng trong `GROQ_API_KEYS`).
   - **Tầng 3 (Dự phòng cuối — tương thích ngược):** Google Gemini API (`GEMINI_API_KEY` hoặc nhiều key xoay vòng trong `GEMINI_API_KEYS`).

---

## Endpoints AI

- `GET /api/health` — kiểm tra trạng thái sẵn sàng của cả 3 tầng AI (`aiTiers`).
- `POST /api/ai/deep-analysis` — phân tích thống kê chuyên sâu (Text/JSON) tự động chuyển mạch Tầng 1 → Tầng 2 → Tầng 3.
- `POST /api/ai/vision-ocr` — nhận diện chữ số vé số / hình ảnh (Vision/OCR) tự động chuyển mạch Tầng 1 → Tầng 2 → Tầng 3.

---

## Cách cấu hình tùy chọn (Chỉ cần tối thiểu 1 tầng là chạy!)

Tầng 1 (`Cloudflare Workers AI`) tự động bật sẵn ngay khi deploy nhờ `[ai] binding = "AI"` trong `wrangler.toml` (không cần cấu hình thêm khóa ngoài).

Nếu muốn bật thêm tầng dự phòng trên **Cloudflare Dashboard → `xosovn-live-worker` → Settings → Variables and Secrets** (chọn **Type: Secret**):

- **Tầng 2 (Groq — miễn phí tại `console.groq.com`):**
  - `GROQ_API_KEY` (1 khóa) hoặc `GROQ_API_KEYS` (nhiều khóa cách nhau bằng dấu phẩy để tự xoay vòng khi hết hạn mức).
- **Tầng 3 (Google Gemini):**
  - `GEMINI_API_KEY` (1 khóa) hoặc `GEMINI_API_KEYS` (nhiều khóa cách nhau bằng dấu phẩy).
- **Tùy chọn nâng cao (Text Variable):**
  - `CF_AI_TEXT_MODELS`, `CF_AI_VISION_MODELS`, `GROQ_TEXT_MODELS`, `GROQ_VISION_MODELS`, `GEMINI_MODELS`, `ALLOWED_ORIGIN`, `AI_TIMEOUT_MS` (mặc định `18000`).

> `keep_vars = true` đã được bật sẵn trong `wrangler.toml` nên các biến/khóa cấu hình trên Cloudflare Dashboard luôn được giữ nguyên sau mỗi lần cập nhật.
