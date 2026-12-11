package vn.edu.se10.bluemoon.billing.api;

import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import vn.edu.se10.bluemoon.billing.application.FeeRateService;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@RestController
@RequestMapping("/api/v1/fee-types")
public class FeeTypeController {
    private final FeeRateService service;
    public FeeTypeController(FeeRateService service) { this.service = service; }
    @GetMapping
    public List<FeeTypeResponse> list() { return service.types(); }
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public FeeTypeResponse create(@Valid @RequestBody CreateFeeTypeRequest request, @AuthenticationPrincipal AuthenticatedUser actor) {
        return service.createType(request, actor.userId());
    }
    @PostMapping("/{id}/stop")
    public FeeTypeResponse stop(@PathVariable long id, @AuthenticationPrincipal AuthenticatedUser actor) {
        return service.stopType(id, actor.userId());
    }
}
