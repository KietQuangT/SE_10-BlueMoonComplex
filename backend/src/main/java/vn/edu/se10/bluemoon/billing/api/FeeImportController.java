package vn.edu.se10.bluemoon.billing.api;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import vn.edu.se10.bluemoon.billing.application.FeeImportService;
import vn.edu.se10.bluemoon.billing.application.FeeImportInvalidException;
import vn.edu.se10.bluemoon.common.error.BadRequestException;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@RestController
@RequestMapping("/api/v1/billing-periods/{id}/imports")
public class FeeImportController {
    private final FeeImportService imports;
    public FeeImportController(FeeImportService imports) { this.imports = imports; }

    @PutMapping("/{service}")
    public ResponseEntity<FeeImportMutationResponse> upload(@PathVariable long id, @PathVariable String service,
            HttpServletRequest request, @AuthenticationPrincipal AuthenticatedUser actor) throws IOException {
        String contentType = request.getContentType();
        if (contentType == null || !contentType.toLowerCase().matches("text/csv(?:\\s*;.*)?")) throw new FeeImportInvalidException(List.of());
        byte[] body = request.getInputStream().readNBytes(2_097_153);
        if (body.length > 2_097_152) throw new BadRequestException("IMPORT_TOO_LARGE");
        var result = imports.importCsv(id, service, body, actor.userId());
        return ResponseEntity.ok(new FeeImportMutationResponse(result.service(), result.mode(), result.rowCount()));
    }

    @PostMapping("/{service}/not-collected")
    public ResponseEntity<FeeImportMutationResponse> notCollected(@PathVariable long id, @PathVariable String service,
            @AuthenticationPrincipal AuthenticatedUser actor) {
        var result = imports.notCollected(id, service, actor.userId());
        return ResponseEntity.ok(new FeeImportMutationResponse(result.service(), result.mode(), result.rowCount()));
    }

    @GetMapping
    public List<FeeImportResponse> list(@PathVariable long id) { return imports.list(id); }
}
