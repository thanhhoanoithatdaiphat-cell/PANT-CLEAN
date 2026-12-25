# Giao diện mới (thư mục web/)

## Biến môi trường trên Vercel
- GEMINI_API_KEY (đã có)
- ACCESS_CODE: mã truy cập, để trống nếu chưa cần
- LEAD_WEBHOOK_URL: nơi nhận thông tin khách (xem dưới)

## Nhận thông tin khách vào Google Sheet
1. Tạo Google Sheet, mở Tiện ích mở rộng > Apps Script, dán:

```js
function doPost(e) {
  const d = JSON.parse(e.postData.contents);
  SpreadsheetApp.getActiveSpreadsheet().getSheets()[0]
    .appendRow([new Date(), d.name, d.phone, d.room, d.style, d.budget]);
  return ContentService.createTextOutput("ok");
}
```
2. Triển khai > Ứng dụng web, "Thực thi: tôi", "Ai có quyền truy cập: Bất kỳ ai".
3. Chép địa chỉ vào LEAD_WEBHOOK_URL rồi Redeploy. Giữ kín địa chỉ này.
