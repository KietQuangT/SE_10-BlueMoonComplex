package vn.edu.se10.bluemoon.payment.api;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.Enumeration;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.payment.application.PaymentRequestService;
import vn.edu.se10.bluemoon.common.error.BadRequestException;

@RestController
@RequestMapping("/api/v1/resident/payment-requests")
public class PaymentRequestController {
    private static final Set<String> NO_QUERY_KEYS = Set.of();
    private final PaymentRequestService service;
    public PaymentRequestController(PaymentRequestService service) { this.service = service; }
    public record CreateRequest(Long invoiceId, String idempotencyKey) { }
    public record CancelRequest(String idempotencyKey) { }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String,Object> create(@RequestBody CreateRequest request, @AuthenticationPrincipal AuthenticatedUser actor) {
        return body(service.create(request.invoiceId(), request.idempotencyKey(), actor));
    }

    @GetMapping("/current")
    public ResponseEntity<Map<String,Object>> current(@AuthenticationPrincipal AuthenticatedUser actor, HttpServletRequest request) {
        checkAllowedQueryKeys(request);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body(service.current(actor)));
    }

    @PostMapping("/{id}/cancel")
    public Map<String,Object> cancel(@PathVariable long id, @RequestBody CancelRequest request,
            @AuthenticationPrincipal AuthenticatedUser actor) {
        return body(service.cancel(id, request.idempotencyKey(), actor));
    }

    private static Map<String,Object> body(PaymentRequestService.Response response) {
        var result = new LinkedHashMap<String,Object>();
        result.put("requestId",response.requestId()); result.put("status",response.status()); result.put("amount",response.amount());
        result.put("householdCode",response.householdCode()); result.put("accountNumber",response.accountNumber());
        if (response.qrPayload()!=null) result.put("qrPayload",response.qrPayload());
        result.put("notice",response.notice()); result.put("stale",response.stale()); result.put("createdAt",response.createdAt());
        result.put("expiresAt",response.expiresAt()); result.put("items",response.items());
        return result;
    }

    private static void checkAllowedQueryKeys(HttpServletRequest request) {
        Enumeration<String> names = request.getParameterNames();
        while (names.hasMoreElements()) {
            if (!NO_QUERY_KEYS.contains(names.nextElement())) throw new BadRequestException("INVALID_FILTER");
        }
    }
}
