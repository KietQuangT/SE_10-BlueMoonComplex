package vn.edu.se10.bluemoon.billing.api;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import vn.edu.se10.bluemoon.billing.application.FeeImportInvalidException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@Order(Ordered.HIGHEST_PRECEDENCE)
@RestControllerAdvice(assignableTypes = {BillingPeriodController.class, FeeImportController.class, VoluntaryController.class, FeeChargeController.class})
public class BillingApiAdvice {
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ProblemDetail invalidFilter(MethodArgumentTypeMismatchException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Tham số không hợp lệ.");
        problem.setProperty("code", "INVALID_FILTER");
        return problem;
    }

    @ExceptionHandler(FeeImportInvalidException.class)
    ProblemDetail feeImportInvalid(FeeImportInvalidException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Dữ liệu gửi lên không hợp lệ.");
        problem.setProperty("code", "IMPORT_INVALID");
        problem.setProperty("errors", exception.errors().stream().map(error -> java.util.Map.of("line", error.line(), "code", error.code())).toList());
        return problem;
    }
}
