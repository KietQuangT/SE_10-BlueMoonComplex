package vn.edu.se10.bluemoon.common.error;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import jakarta.validation.ConstraintViolationException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import vn.edu.se10.bluemoon.identity.application.TooManyLoginAttemptsException;

@RestControllerAdvice
public class GlobalExceptionHandler {
    private static final Logger LOG = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler({MethodArgumentNotValidException.class, HttpMessageNotReadableException.class,
            HandlerMethodValidationException.class, MethodArgumentTypeMismatchException.class,
            ConstraintViolationException.class, org.springframework.web.HttpMediaTypeNotSupportedException.class})
    ProblemDetail validation(Exception exception, jakarta.servlet.http.HttpServletRequest request) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Dữ liệu gửi lên không hợp lệ.");
        if (request.getRequestURI().equals("/api/v1/resident/visitors")
                || request.getRequestURI().matches("/api/v1/households/[^/]+/vehicles")
                || request.getRequestURI().matches("/api/v1/resident/payment-requests(?:/current|/[^/]+/cancel)?")
                || request.getRequestURI().matches("/api/v1/feedback/[^/]+/(?:start|complete)")
                || request.getRequestURI().equals("/api/v1/fee-types")
                || request.getRequestURI().matches("/api/v1/billing-periods/[^/]+/charges/[^/]+")) {
            problem.setProperty("code", "VALIDATION");
        }
        return problem;
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    ProblemDetail missingParameter(MissingServletRequestParameterException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Thiếu tham số bắt buộc.");
        problem.setProperty("code", "VALIDATION");
        return problem;
    }

    @ExceptionHandler(BadRequestException.class)
    ProblemDetail badRequest(BadRequestException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Dữ liệu gửi lên không hợp lệ.");
        problem.setProperty("code", exception.code()); return problem;
    }
    @ExceptionHandler(ConflictException.class)
    ProblemDetail conflict(ConflictException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, "Thông tin bị trùng.");
        problem.setProperty("code", exception.code()); return problem;
    }
    @ExceptionHandler(NotFoundException.class)
    ProblemDetail notFoundEntity(NotFoundException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, "Không tìm thấy tài nguyên.");
        problem.setProperty("code", exception.code()); return problem;
    }
    @ExceptionHandler(ForbiddenException.class)
    ProblemDetail forbiddenException(ForbiddenException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN, "Không có quyền truy cập.");
        problem.setProperty("code", exception.code());
        return problem;
    }

    @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
    ProblemDetail uploadTooLarge(Exception exception) {
        ProblemDetail p=ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST,"Tệp tải lên quá lớn.");
        p.setProperty("code","UPLOAD_TOO_LARGE"); return p;
    }
    @ExceptionHandler({org.springframework.web.multipart.MultipartException.class, org.springframework.web.multipart.support.MissingServletRequestPartException.class})
    ProblemDetail invalidMultipart(Exception exception) {
        ProblemDetail p=ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST,"Dữ liệu gửi lên không hợp lệ.");
        p.setProperty("code","VALIDATION"); return p;
    }
    @ExceptionHandler(vn.edu.se10.bluemoon.feedback.application.FeedbackService.RateLimited.class)
    ProblemDetail feedbackRateLimited(Exception exception) {
        ProblemDetail p=ProblemDetail.forStatusAndDetail(HttpStatus.TOO_MANY_REQUESTS,"Đã đạt giới hạn gửi phản ánh.");
        p.setProperty("code","FEEDBACK_RATE_LIMITED"); return p;
    }
    @ExceptionHandler(AccessDeniedException.class)
    ProblemDetail forbidden(AccessDeniedException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN, "Không có quyền truy cập.");
    }

    @ExceptionHandler(AuthenticationException.class)
    ProblemDetail unauthorized(AuthenticationException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, "Chưa xác thực.");
    }

    @ExceptionHandler(TooManyLoginAttemptsException.class)
    ResponseEntity<ProblemDetail> tooManyLoginAttempts(TooManyLoginAttemptsException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.TOO_MANY_REQUESTS,
                "Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau.");
        problem.setProperty("code", "TOO_MANY_ATTEMPTS");
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .contentType(MediaType.APPLICATION_PROBLEM_JSON)
                .header("Retry-After", Long.toString(exception.retryAfterSeconds()))
                .body(problem);
    }

    @ExceptionHandler(NoResourceFoundException.class)
    ProblemDetail notFound(NoResourceFoundException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, "Không tìm thấy tài nguyên.");
    }

    @ExceptionHandler(Exception.class)
    ProblemDetail unexpected(Exception exception) {
        // Không ghi message hoặc payload có thể chứa dữ liệu cá nhân vào log.
        LOG.error("Lỗi chưa xử lý: {}", exception.getClass().getSimpleName());
        return ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR, "Có lỗi xử lý. Vui lòng cung cấp X-Request-Id để kiểm tra.");
    }
}
