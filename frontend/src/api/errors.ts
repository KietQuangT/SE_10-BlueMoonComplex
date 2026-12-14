import { ApiHttpError } from './client';

const BY_CODE: Record<string, string> = {
  FEE_TYPE_NAME_EXISTS: 'Tên loại phí đã được dùng.',
  FEE_TYPE_NOT_CUSTOM: 'Không thể ngừng loại phí hệ thống.',
  FEE_TYPE_ALREADY_STOPPED: 'Loại phí đã ngừng.',
  FEE_TYPE_STOPPED: 'Loại phí đã ngừng.',
  FEE_NOT_EXCLUDABLE: 'Khoản này bắt buộc, không thể bỏ hộ.',
  FEE_NOT_APPLICABLE: 'Khoản phí không áp dụng cho kỳ này.',
  EXCLUSION_INVALID: 'Danh sách hộ không hợp lệ. Tải lại rồi thử lại.',
  IMPORT_INCOMPLETE: 'Còn thiếu dữ liệu điện, nước hoặc internet. Nhập đủ hoặc đánh dấu không thu rồi trình lại.',
  IMPORT_TOO_LARGE: 'Tệp quá lớn: tối đa 2 MB và 5.000 dòng.',
  FEE_RATE_UNAVAILABLE: 'Thiếu đơn giá áp dụng cho kỳ này. Kiểm tra màn Đơn giá.',
  BILLING_PERIOD_EXPIRED: 'Kỳ thu đã hết tháng, không thể thay đổi.',
  INVALID_STATE: 'Trạng thái đã thay đổi. Tải lại rồi kiểm tra.',
  NO_ACTIVE_HOUSEHOLDS: 'Không có hộ đang hoạt động để lập kỳ thu.',
  INVALID_REPORT_FILTER: 'Bộ lọc chưa hợp lệ. Kiểm tra kỳ thu hoặc khoảng ngày rồi thử lại.',
  REPORT_TOO_LARGE: 'Báo cáo vượt giới hạn 50.000 dòng.',
  PASSWORD_CHANGE_REQUIRED: 'Bạn cần đổi mật khẩu trước khi tiếp tục. Mở hồ sơ để đổi mật khẩu.',
  BILLING_INPUT_CHANGED: 'Dữ liệu tính phí đã thay đổi. Kế toán cần rút và trình lại kỳ thu.',
  STALE_VERSION: 'Dữ liệu đã thay đổi. Tải lại rồi kiểm tra trước khi thử lại.',
  IDEMPOTENCY_CONFLICT: 'Thông tin ghi nhận không khớp lần thử trước. Kiểm tra sổ đóng góp trước khi thao tác tiếp.',
  INVALID_AMOUNT: 'Số tiền phải là số nguyên dương, tối đa 18 chữ số. Kiểm tra rồi nhập lại.',
  INVALID_PAID_DATE: 'Ngày nhận tiền phải trong thời gian đợt thực sự mở và không sau hôm nay. Kiểm tra rồi nhập lại.',
  CAMPAIGN_NOT_RECEIVABLE: 'Đợt chưa được công bố nên chưa thể ghi đóng góp. Chọn một đợt đã công bố.',
  REASON_REQUIRED: 'Nhập lý do, tối đa 255 ký tự, trước khi xác nhận.',
  FEE_RATE_FROZEN: 'Không sửa được đơn giá của tháng hiện tại hoặc tháng đã qua.',
  FEE_RATE_DUPLICATE_MONTH: 'Đã có đơn giá cho loại phí này trong tháng đó.',
  FEE_RATE_NOT_FOUND: 'Không tìm thấy đơn giá này. Tải lại danh sách.',
  FEE_TYPE_NOT_FOUND: 'Không tìm thấy loại phí.',
  HOUSEHOLD_CONFLICT: 'Mã hộ hoặc mã căn hộ đã tồn tại. Kiểm tra lại rồi thử lần nữa.',
  HOUSEHOLD_NOT_FOUND: 'Không tìm thấy hộ này.',
  HOUSEHOLD_INACTIVE: 'Hộ đã ngừng hoạt động nên không thể thực hiện thao tác này.',
  HOUSEHOLD_INVALID: 'Hộ không tồn tại hoặc không còn hoạt động.',
  RESIDENT_NOT_FOUND: 'Không tìm thấy nhân khẩu này.',
  RESIDENT_ALREADY_MOVED_OUT: 'Nhân khẩu này đã chuyển đi trước đó.',
  // AGENTS.md: the duplicate message must never contain the identity number.
  IDENTITY_NUMBER_ALREADY_USED:
    'Số giấy tờ định danh bị trùng với một nhân khẩu đang cư trú. Vui lòng đối chiếu hồ sơ gốc.',
  INVALID_DATE: 'Ngày không hợp lệ. Kiểm tra ngày bắt đầu và kết thúc rồi thử lại.',
  VALIDATION: 'Thông tin chưa hợp lệ. Kiểm tra các trường rồi thử lại.',
  INVALID_FILTER: 'Bộ lọc chưa hợp lệ. Kiểm tra lại rồi thử tìm kiếm.',
  RESIDENT_NOT_AVAILABLE: 'Nhân khẩu không còn đủ điều kiện. Tải lại danh sách rồi kiểm tra.',
  DECLARATION_ALREADY_PENDING: 'Nhân khẩu đã có đơn chờ duyệt. Kiểm tra danh sách đơn.',
  DECLARATION_NOT_PENDING: 'Đơn không còn chờ duyệt. Tải lại danh sách để xem trạng thái.',
  DECLARATION_NOT_FOUND: 'Không tìm thấy đơn. Tải lại danh sách rồi thử lại.',
  RESIDENT_NOT_ABSENT: 'Nhân khẩu không còn tạm vắng. Tải lại chi tiết hộ để kiểm tra.',
  EMPTY_UPDATE: 'Chưa có thay đổi nào để lưu.',
  ACCOUNT_NOT_FOUND: 'Không tìm thấy tài khoản này.',
  ACCOUNT_NOT_ELIGIBLE:
    'Tài khoản người nhận không còn hoạt động hoặc không thuộc vai trò cư dân.',
  NOTIFICATION_NOT_FOUND: 'Không tìm thấy thông báo này. Hãy tải lại danh sách.',
  NOTIFICATION_ALREADY_REVOKED: 'Thông báo đã được thu hồi trước đó.',
  ACCOUNT_DISABLE_CONFLICT:
    'Không thể vô hiệu hóa: đây là chính bạn, là Ban quản trị cuối cùng, hoặc tài khoản đã bị vô hiệu.',
  ACCOUNT_ALREADY_ACTIVE: 'Tài khoản này đang hoạt động.',
  CURRENT_PASSWORD_INCORRECT: 'Mật khẩu hiện tại không đúng. Kiểm tra lại rồi thử lần nữa.',
  PASSWORD_TOO_SHORT: 'Mật khẩu mới phải có ít nhất 8 ký tự.',
  PASSWORD_TOO_LONG: 'Mật khẩu mới quá dài (tối đa 72 byte; chữ có dấu chiếm nhiều byte hơn).',
  PASSWORD_WEAK:
    'Mật khẩu mới phải có chữ hoa, chữ thường, chữ số và ký tự đặc biệt (kể cả khoảng trắng).',
  PASSWORD_SAME_AS_CURRENT: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
  ACCOUNT_NOT_LOCKED: 'Tài khoản không còn dấu vết khóa để mở (hoặc là tài khoản Ban quản trị).',
  NOTHING_TO_PAY: 'Hộ hiện không còn công nợ cần thanh toán.',
  INVOICE_NOT_PAYABLE: 'Hóa đơn này không còn đủ điều kiện thanh toán. Hãy tải lại để kiểm tra.',
  INVOICE_NOT_FOUND: 'Không tìm thấy hóa đơn hoặc hóa đơn không thuộc hộ của bạn.',
  HOUSEHOLD_HAS_CREDIT: 'Hộ đang có số dư nộp thừa. Vui lòng liên hệ kế toán để được hỗ trợ bù trừ.',
  PAYMENT_REQUEST_NOT_FOUND: 'Không tìm thấy yêu cầu thanh toán đang chờ.',
  PAYMENT_REQUEST_NOT_PENDING: 'Yêu cầu thanh toán không còn ở trạng thái chờ xử lý hoặc đã hết hạn.',
  STALE: 'Công nợ hoặc số dư của hộ đã thay đổi so với lúc tạo yêu cầu.',
  INVALID_IDEMPOTENCY_KEY: 'Mã định danh giao dịch không hợp lệ. Vui lòng tải lại trang rồi thử lại.',
  RECEIPT_NOT_FOUND: 'Không tìm thấy phiếu thu hoặc bạn không có quyền xem.',
  RECEIPT_VOIDED: 'Phiếu thu đã bị hủy nên không thể in biên lai.',
  HOUSEHOLD_REQUIRED: 'Tài khoản chưa được gắn với hộ gia đình hợp lệ.',
  VEHICLE_LIMIT_EXCEEDED: 'Hộ đã đạt giới hạn số phương tiện đang hoạt động cho loại xe này.',
  // Never reveal which household owns the duplicate plate or echo raw plate in error messages.
  VEHICLE_PLATE_EXISTS: 'Biển số này đang được đăng ký hoạt động trong hệ thống.',
  VEHICLE_NOT_FOUND: 'Không tìm thấy phương tiện này. Tải lại danh sách để kiểm tra.',
  VEHICLE_ALREADY_STOPPED: 'Phương tiện này đã ngừng hoạt động trước đó.',
  FEEDBACK_TOO_MANY_IMAGES: 'Chỉ được đính kèm tối đa 3 ảnh.',
  FEEDBACK_IMAGE_INVALID: 'Ảnh không hợp lệ. Hãy chọn ảnh JPEG hoặc PNG.',
  FEEDBACK_IMAGE_TOO_LARGE: 'Ảnh vượt giới hạn kích thước cho phép. Hãy chọn ảnh nhỏ hơn.',
  UPLOAD_TOO_LARGE: 'Tệp tải lên vượt giới hạn. Mỗi ảnh tối đa 5 MB.',
  FEEDBACK_INVALID_TRANSITION: 'Trạng thái phản ánh đã thay đổi. Hãy tải lại danh sách trước khi tiếp tục.',
  FEEDBACK_RATE_LIMITED: 'Bạn đã đạt giới hạn 10 phản ánh trong 24 giờ. Vui lòng thử lại sau.',
  FEEDBACK_NOT_FOUND: 'Không tìm thấy phản ánh hoặc ảnh không còn khả dụng.',
  EQUIPMENT_SLOT_TAKEN: 'Ca này vừa được đặt. Vui lòng chọn giờ khác.',
  EQUIPMENT_BOOKING_LIMIT_EXCEEDED: 'Hộ đã có đủ 2 đơn chưa tới giờ. Hãy kiểm tra đơn của hộ.',
  EQUIPMENT_STOPPED: 'Dụng cụ này đã ngừng sử dụng. Hãy kiểm tra lại danh mục.',
  EQUIPMENT_NAME_EXISTS: 'Tên dụng cụ này đã tồn tại trong danh mục đang dùng. Vui lòng nhập tên khác.',
  EQUIPMENT_SLOT_STARTED: 'Ca đã tới giờ bắt đầu nên không thể hủy. Hãy kiểm tra đơn của hộ.',
  EQUIPMENT_SLOT_NOT_STARTED: 'Chưa tới giờ bắt đầu, chưa thể ghi nhận trả. Hãy quay lại từ giờ bắt đầu ca.',
  EQUIPMENT_BOOKING_NOT_ACTIVE: 'Đơn đã hủy hoặc đã trả. Hãy tải lại danh sách.',
  EQUIPMENT_NOT_FOUND: 'Không tìm thấy dụng cụ. Hãy tải lại danh mục.',
  EQUIPMENT_BOOKING_NOT_FOUND: 'Không tìm thấy đơn mượn hoặc bạn không có quyền xem. Hãy kiểm tra lại danh sách.',
  FUND_NAME_EXISTS: 'Tên quỹ đã tồn tại.',
  LATE_REASON_REQUIRED: 'Nhập lý do ghi muộn.',
  FUND_ENTRY_BEFORE_START: 'Ngày khoản trước ngày bắt đầu quỹ.',
  FUND_MONTH_LOCKED: 'Tháng đã khóa, không thể thực hiện thao tác này.',
  FUND_ENTRY_CHANGED: 'Khoản đã được sửa sau khi bạn xem. Mở lại khoản, kiểm tra bản mới rồi xác nhận lại.',
  FUND_NOT_PENDING: 'Quỹ không còn chờ duyệt.',
  FUND_NOT_APPROVED: 'Quỹ chưa được duyệt.',
  FUND_STOPPED: 'Quỹ đã ngừng hoạt động.',
  FUND_NOT_STOPPED: 'Quỹ không ở trạng thái ngừng.',
  FUND_ENTRY_NOT_PENDING: 'Khoản không còn chờ duyệt.',
  FUND_ENTRY_NOT_APPROVED: 'Khoản không còn ở trạng thái đã duyệt.',
  FUND_NOT_FOUND: 'Không tìm thấy quỹ.',
  FUND_MONTH_BEFORE_START: 'Tháng trước ngày bắt đầu quỹ.',
  FUND_MONTH_NOT_ENDED: 'Tháng chưa kết thúc.',
  FUND_MONTH_PUBLISHED: 'Tháng đã được công bố.',
  FUND_MONTH_HIDDEN: 'Tháng đã được ẩn.',
  FUND_HAS_PENDING_ENTRIES: 'Còn khoản chờ duyệt đến hết tháng này. Hãy xử lý các khoản chờ trước khi công bố.',
  /** Mã phía giao diện: INVALID_FILTER khi đọc báo cáo quỹ. */
  FUND_REPORT_MONTH_INVALID: 'Tháng báo cáo không hợp lệ. Hãy tải lại.',
  FUND_REPORT_NOT_FOUND: 'Không tìm thấy báo cáo hoặc báo cáo đã ẩn.',
  FUND_ENTRY_NOT_FOUND: 'Không tìm thấy khoản.',
};

/** One Vietnamese sentence for any failed call: what happened and what to do next. */
export function messageForError(err: unknown): string {
  if (!(err instanceof ApiHttpError)) return 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
  const { status, code, requestId } = err.problem;
  if (status >= 500) return `Có lỗi xảy ra, vui lòng thử lại.${requestId ? ` Mã yêu cầu: ${requestId}.` : ''}`;
  if (code && BY_CODE[code]) return BY_CODE[code];
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.';
  if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  if (status === 404) return 'Không tìm thấy bản ghi.';
  if (status === 400) return 'Dữ liệu chưa hợp lệ. Kiểm tra lại từng ô.';
  if (status === 409) return 'Thông tin bị trùng hoặc xung đột với dữ liệu hiện có.';
  // Proxy/máy chủ có thể trả 413 hoặc 429 không có ProblemDetail.
  if (status === 413) return 'Tệp tải lên vượt giới hạn. Mỗi ảnh tối đa 5 MB.';
  if (status === 429) return 'Bạn thao tác quá nhanh hoặc đã đạt giới hạn. Vui lòng thử lại sau.';
  return `Có lỗi xảy ra, vui lòng thử lại.${requestId ? ` Mã yêu cầu: ${requestId}.` : ''}`;
}
