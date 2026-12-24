# XoSoVN Live Worker (Cloudflare Workers Miễn Phí)

Cloudflare Worker giúp website **XoSoVN Live & Smart** chạy trên GitHub Pages có đầy đủ 2 tính năng thời gian thực (miễn phí 100.000 lượt truy cập/ngày):

1. **Cập nhật kết quả xổ số trực tiếp từng phút** ngay trong giờ quay thưởng (`16:15` Miền Nam, `17:15` Miền Trung, `18:00` Vietlott, `18:15` Miền Bắc) từ Minh Ngọc, XSKT RSS và Vietlott Open Data (bộ đệm Edge Cache 30 giây trong giờ quay + Cron Trigger tự động mỗi 2 phút từ `16:00–18:59` giờ VN).
2. **AI Phân tích Thống kê Chuyên sâu (Pro AI)** an toàn phía máy chủ với khóa bí mật `GEMINI_API_KEY` lưu trong Cloudflare Secrets (không lộ khóa ra trình duyệt).

---

## Cách triển khai nhanh trong 3 bước

### Bước 1: Triển khai Worker lên Cloudflare (miễn phí)

```bash
cd cloudflare-worker
npm install
npx wrangler login
npx wrangler secret put GEMINI_API_KEY
npm run deploy
```

> Khi chạy `npx wrangler secret put GEMINI_API_KEY`, dán khóa Gemini API của bạn vào rồi nhấn Enter.
> Sau khi chạy `npm run deploy`, Cloudflare sẽ trả về đường dẫn dạng:
> `https://xosovn-live-worker.<tai-khoan-cua-ban>.workers.dev`

### Bước 2: Gắn đường dẫn Worker vào GitHub Pages

1. Mở kho lưu trữ GitHub **XoSoVN** → **Settings** → **Secrets and variables** → **Actions**.
2. Chọn thẻ **Variables** → bấm **New repository variable**.
3. Tạo biến:
   - **Name**: `VITE_API_BASE_URL`
   - **Value**: `https://xosovn-live-worker.<tai-khoan-cua-ban>.workers.dev` (không có dấu `/` ở cuối)
4. Chạy lại workflow **Deploy XoSoVN to GitHub Pages** (hoặc đẩy một commit mới).

### Bước 3 (Tùy chọn): Tự động deploy Worker mỗi khi đẩy code lên GitHub

Trong GitHub **Settings → Secrets and variables → Actions → Secrets**, thêm 2 bí mật:
- `CLOUDFLARE_API_TOKEN` (tạo tại Cloudflare Dashboard → My Profile → API Tokens → mẫu *Edit Cloudflare Workers*)
- `CLOUDFLARE_ACCOUNT_ID` (lấy ở cột bên phải trang chủ Cloudflare Workers)

Workflow `.github/workflows/deploy-worker.yml` sẽ tự động cập nhật Worker mỗi khi thư mục `cloudflare-worker/` có thay đổi.
