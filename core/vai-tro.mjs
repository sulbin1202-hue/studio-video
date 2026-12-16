// Vai trò cảnh ở bước 4 (Đánh dấu thứ tự). Module riêng, không phụ thuộc gì, để doc.mjs và nguon.mjs cùng dùng.
// Vai trò cảnh: dùng chung cho MỌI loại video (lắp máy, vệ sinh, sửa chữa, review, mẹo, so sánh...), không gắn với một chủ đề.
// Bản cũ dùng các giai đoạn riêng của video lắp máy (mở hộp, tháo, lắp, bật máy) nên video khác bị gắn sai.
export const STAGES = [
  {id: 'gioi-thieu', label: 'Mở đầu, giới thiệu', hint: 'Người nói, chủ đề, vấn đề cần giải quyết, đối tượng lúc đầu'},
  {id: 'chuan-bi', label: 'Chuẩn bị, trước khi làm', hint: 'Dụng cụ, linh kiện, mở hộp, tình trạng ban đầu (cảnh "trước")'},
  {id: 'thuc-hien', label: 'Thực hiện, thao tác', hint: 'Tay đang làm các bước chính: lắp, tháo, vệ sinh, sửa, cài đặt, thao tác trên màn hình'},
  {id: 'chi-tiet', label: 'Cận cảnh, minh họa', hint: 'Cận chi tiết, tính năng, thông số, chữ trên hộp; không có thao tác chính'},
  {id: 'kiem-tra', label: 'Dùng thử, kiểm tra', hint: 'Bật lên, chạy thử, đo, test, so sánh'},
  {id: 'ket-qua', label: 'Kết quả, thành phẩm', hint: 'Trạng thái cuối, cảnh "sau", số đo cuối, thành phẩm hoàn chỉnh'},
  {id: 'phu', label: 'Cảnh phụ, chuyển cảnh', hint: 'Bối cảnh, người xung quanh, cảnh trống, không phục vụ nội dung chính'},
];
export const STAGE_IDS = STAGES.map((s) => s.id);
// Dự án cũ: giai đoạn kiểu lắp máy đổi sang vai trò mới KHI ĐỌC (không ghi đè dữ liệu đã lưu).
export const LEGACY_STAGE = {'mo-dau': 'gioi-thieu', 'mo-hop': 'chuan-bi', thao: 'chuan-bi', lap: 'thuc-hien', test: 'kiem-tra', khac: 'phu'};
// '' = chưa gắn. Mã lạ = cảnh phụ.
export function normStage(id) {
  if (!id) return '';
  if (STAGE_IDS.includes(id)) return id;
  return LEGACY_STAGE[id] || 'phu';
}
// Một nguồn sự thật cho "lộ kết quả": cảnh vai trò Kết quả luôn là lộ kết quả. Cảnh khác (ví dụ cận cảnh máy đã lên đèn)
// vẫn có thể được đánh dấu lộ kết quả riêng.
export const isResult = (stage, result) => normStage(stage) === 'ket-qua' || !!result;
