package vn.edu.se10.bluemoon.billing.api;

import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import vn.edu.se10.bluemoon.billing.application.FeeChargeService;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@RestController
@RequestMapping("/api/v1/billing-periods/{id}/charges")
public class FeeChargeController {
    private final FeeChargeService service;
    public FeeChargeController(FeeChargeService service) { this.service = service; }
    @GetMapping
    public List<FeeChargeResponse> list(@PathVariable long id) { return service.list(id); }
    @GetMapping("/{feeTypeId}")
    public FeeChargeDetailResponse detail(@PathVariable long id, @PathVariable long feeTypeId) {
        return service.detail(id, feeTypeId);
    }
    @PutMapping("/{feeTypeId}")
    public FeeChargeDetailResponse replace(@PathVariable long id, @PathVariable long feeTypeId,
            @Valid @RequestBody ReplaceFeeChargeRequest request, @AuthenticationPrincipal AuthenticatedUser actor) {
        return service.replace(id, feeTypeId, request, actor.userId());
    }
}
