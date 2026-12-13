package vn.edu.se10.bluemoon.fund.api;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import vn.edu.se10.bluemoon.billing.api.PageResponse;
import vn.edu.se10.bluemoon.common.error.BadRequestException;
import vn.edu.se10.bluemoon.fund.application.FundService;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@RestController
@RequestMapping("/api/v1")
public class FundController {
    public record Fund(long id, String name, String status, String openingBalance, LocalDate startDate,
                       String balance, boolean negative, String reason, Instant createdAt, Instant decidedAt) { }
    public record Entry(long id, long fundId, String type, String amount, LocalDate entryDate, String category,
                        String voucherNo, String description, String lateReason, String status, int version,
                        String reason, Instant createdAt, Instant decidedAt, Instant cancelledAt) { }
    public record ReportExpense(LocalDate entryDate, String category, String description, String amount) { }
    public record Report(long fundId, String fundName, String month, String openingBalance, String totalIncome,
                         String totalExpense, String closingBalance, boolean negative, Instant publishedAt,
                         List<ReportExpense> expenses) { }
    public record Publication(String month, Instant publishedAt, Instant hiddenAt, String hiddenReason) { }
    public record ResidentFund(long id, String name, List<String> months) { }
    private final FundService service;
    private final ObjectMapper mapper;
    public FundController(FundService service, ObjectMapper mapper) { this.service = service; this.mapper = mapper; }

    @PostMapping("/funds")
    public ResponseEntity<Fund> create(@AuthenticationPrincipal AuthenticatedUser u, HttpServletRequest r) {
        service.accountant(u); return ResponseEntity.status(201).body(service.createFund(u, json(r)));
    }
    @GetMapping("/funds")
    public ResponseEntity<List<Fund>> funds(@AuthenticationPrincipal AuthenticatedUser u, HttpServletRequest r) {
        service.reader(u); filters(r, Set.of()); return noStore(service.funds(u));
    }
    @PostMapping("/funds/{id}/approve")
    public Fund approveFund(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id) { return service.fundAction(u,id,"APPROVED",null); }
    @PostMapping("/funds/{id}/reject")
    public Fund rejectFund(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id, HttpServletRequest r) {
        service.admin(u); return service.fundAction(u,id,"REJECTED",json(r));
    }
    @PostMapping("/funds/{id}/stop")
    public Fund stop(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id) { return service.fundAction(u,id,"STOPPED",null); }
    @PostMapping("/funds/{id}/reopen")
    public Fund reopen(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id) { return service.fundAction(u,id,"REOPENED",null); }
    @PostMapping("/funds/{id}/entries")
    public ResponseEntity<Entry> createEntry(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id, HttpServletRequest r) {
        service.accountant(u); return ResponseEntity.status(201).body(service.createEntry(u,id,json(r)));
    }
    @GetMapping("/funds/{id}/entries")
    public ResponseEntity<PageResponse<Entry>> entries(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id, HttpServletRequest r) {
        service.reader(u); filters(r, Set.of("page","size","status","month"));
        int page, size;
        try { page = Integer.parseInt(r.getParameter("page") == null ? "0" : r.getParameter("page"));
              size = Integer.parseInt(r.getParameter("size") == null ? "20" : r.getParameter("size")); }
        catch (NumberFormatException e) { throw new BadRequestException("INVALID_FILTER"); }
        return noStore(service.entries(u,id,page,size,r.getParameter("status"),r.getParameter("month")));
    }
    @PutMapping("/fund-entries/{id}")
    public Entry update(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id, HttpServletRequest r) {
        service.accountant(u); return service.updateEntry(u,id,json(r));
    }
    @DeleteMapping("/fund-entries/{id}")
    public ResponseEntity<Void> delete(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id) {
        service.deleteEntry(u,id); return ResponseEntity.noContent().build();
    }
    @PostMapping("/fund-entries/{id}/approve")
    public Entry approve(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id, HttpServletRequest r) {
        service.admin(u); return service.entryAction(u,id,"APPROVED",json(r));
    }
    @PostMapping("/fund-entries/{id}/reject")
    public Entry reject(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id, HttpServletRequest r) {
        service.admin(u); return service.entryAction(u,id,"REJECTED",json(r));
    }
    @PostMapping("/fund-entries/{id}/cancel")
    public Entry cancel(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id, HttpServletRequest r) {
        service.admin(u); return service.entryAction(u,id,"CANCELLED",json(r));
    }
    @PostMapping("/funds/{id}/publications")
    public ResponseEntity<Report> publish(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id, HttpServletRequest r) {
        service.admin(u); return ResponseEntity.status(201).body(service.publish(u,id,json(r)));
    }
    @GetMapping("/funds/{id}/publications")
    public ResponseEntity<List<Publication>> publications(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id, HttpServletRequest r) {
        service.reader(u); filters(r, Set.of()); return noStore(service.publications(u,id));
    }
    @PostMapping("/funds/{id}/publications/{month}/hide")
    public Publication hide(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id, @PathVariable String month, HttpServletRequest r) {
        service.admin(u); return service.hide(u,id,month,json(r));
    }
    @GetMapping("/resident/funds")
    public ResponseEntity<List<ResidentFund>> residentFunds(@AuthenticationPrincipal AuthenticatedUser u, HttpServletRequest r) {
        service.resident(u); filters(r, Set.of()); return noStore(service.residentFunds(u));
    }
    @GetMapping("/resident/funds/{id}/reports/{month}")
    public ResponseEntity<Report> residentReport(@AuthenticationPrincipal AuthenticatedUser u, @PathVariable long id, @PathVariable String month, HttpServletRequest r) {
        service.resident(u); filters(r, Set.of()); return noStore(service.residentReport(u,id,month));
    }
    private static void filters(HttpServletRequest r, Set<String> allowed) {
        if (!allowed.containsAll(r.getParameterMap().keySet())) throw new BadRequestException("INVALID_FILTER");
    }
    private static <T> ResponseEntity<T> noStore(T value) { return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(value); }
    private JsonNode json(HttpServletRequest request) {
        try {
            if (request.getContentType() == null || !MediaType.APPLICATION_JSON.isCompatibleWith(MediaType.parseMediaType(request.getContentType())))
                throw new BadRequestException("VALIDATION");
            byte[] body = request.getInputStream().readNBytes(16_385);
            if (body.length > 16_384) throw new BadRequestException("VALIDATION");
            return mapper.readTree(body);
        } catch (IOException | tools.jackson.core.JacksonException | InvalidMediaTypeException e) { throw new BadRequestException("VALIDATION"); }
    }
}
