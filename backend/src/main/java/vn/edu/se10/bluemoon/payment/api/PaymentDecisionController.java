package vn.edu.se10.bluemoon.payment.api;

import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.payment.application.PaymentRequestService;

@RestController
@RequestMapping("/api/v1/payment-requests")
public class PaymentDecisionController {
    private final PaymentRequestService service;
    public PaymentDecisionController(PaymentRequestService service) { this.service = service; }
    public record ConfirmRequest(String idempotencyKey) { }
    public record RejectRequest(String reason, String idempotencyKey) { }
    @GetMapping
    public ResponseEntity<PaymentRequestService.DecisionPage> pending(@RequestParam(defaultValue="0") int page, @RequestParam(defaultValue="20") int size) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.pending(page, size));
    }
    @PostMapping("/{id}/confirm")
    public PaymentRequestService.Decision confirm(@PathVariable long id, @RequestBody ConfirmRequest request, @AuthenticationPrincipal AuthenticatedUser actor) {
        return service.confirm(id, request.idempotencyKey(), actor);
    }
    @PostMapping("/{id}/reject")
    public PaymentRequestService.Decision reject(@PathVariable long id, @RequestBody RejectRequest request, @AuthenticationPrincipal AuthenticatedUser actor) {
        return service.reject(id, request.reason(), request.idempotencyKey(), actor);
    }
}
