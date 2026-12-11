package vn.edu.se10.bluemoon.billing.application;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.billing.api.FeeChargeDetailResponse;
import vn.edu.se10.bluemoon.billing.api.FeeChargeResponse;
import vn.edu.se10.bluemoon.billing.api.ReplaceFeeChargeRequest;
import vn.edu.se10.bluemoon.billing.persistence.BillingPeriod;
import vn.edu.se10.bluemoon.billing.persistence.BillingPeriodRepository;
import vn.edu.se10.bluemoon.billing.persistence.BillingSnapshotStore;
import vn.edu.se10.bluemoon.billing.persistence.CalculationMethod;
import vn.edu.se10.bluemoon.billing.persistence.FeeType;
import vn.edu.se10.bluemoon.billing.persistence.FeeTypeRepository;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.BadRequestException;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.common.error.NotFoundException;
import vn.edu.se10.bluemoon.residency.application.HouseholdLookup;

/** Chọn hộ cho từng khoản phí của một kỳ (V2-12). Lưu hộ bị bỏ, nên hộ mới mặc định được tính. */
@Service
public class FeeChargeService {
    /** AuditService giới hạn 4000 ký tự mỗi dòng; 150 id dài nhất vẫn vừa. */
    private static final int AUDIT_IDS_PER_ENTRY = 150;

    private final BillingPeriodRepository periods;
    private final FeeTypeRepository types;
    private final BillingSnapshotStore snapshots;
    private final HouseholdLookup households;
    private final FeeImportService imports;
    private final JdbcTemplate jdbc;
    private final AuditService audit;
    private final EntityManager entityManager;
    private final BillingPeriodRules rules;

    public FeeChargeService(BillingPeriodRepository periods, FeeTypeRepository types, BillingSnapshotStore snapshots,
            HouseholdLookup households, FeeImportService imports, JdbcTemplate jdbc, AuditService audit,
            EntityManager entityManager, Clock clock) {
        this.periods = periods;
        this.types = types;
        this.snapshots = snapshots;
        this.households = households;
        this.imports = imports;
        this.jdbc = jdbc;
        this.audit = audit;
        this.entityManager = entityManager;
        this.rules = new BillingPeriodRules(clock);
    }

    @Transactional(readOnly = true)
    public List<FeeChargeResponse> list(long periodId) {
        BillingPeriod period = openPeriod(periodId);
        Set<Long> applicable = applicableTypeIds(period);
        Map<Long, Long> excluded = snapshots.exclusions(period.getPeriod()).stream()
                .collect(Collectors.groupingBy(BillingSnapshotStore.Exclusion::typeId, Collectors.counting()));
        Map<Long, String> modes = new HashMap<>();
        jdbc.query("SELECT fee_type_id, mode FROM fee_import_services WHERE period=?",
                (RowCallbackHandler) rs -> modes.put(rs.getLong(1), rs.getString(2)), period.getPeriod());
        return types.findAll(Sort.by("id")).stream().filter(type -> applicable.contains(type.getId()))
                .map(type -> new FeeChargeResponse(type.getId(), type.getCode(), type.getName(), type.getCalculationMethod(),
                        excludable(type), excluded.getOrDefault(type.getId(), 0L), modes.get(type.getId())))
                .toList();
    }

    @Transactional(readOnly = true)
    public FeeChargeDetailResponse detail(long periodId, long feeTypeId) {
        BillingPeriod period = openPeriod(periodId);
        FeeType type = type(feeTypeId);
        requireApplicable(period, type);
        return detail(period, type);
    }

    /** Thay cả tập. Khóa kỳ là khóa duy nhất; trạng thái kiểm trước version để PUT thua lượt trình nhận INVALID_STATE. */
    @Transactional
    public FeeChargeDetailResponse replace(long periodId, long feeTypeId, ReplaceFeeChargeRequest request, long actor) {
        BillingPeriod period = periods.lockById(periodId).orElseThrow(() -> new NotFoundException("BILLING_PERIOD_NOT_FOUND"));
        rules.requireCurrent(period.getPeriod());
        if (!"DRAFT".equals(period.getStatus())) throw new ConflictException("INVALID_STATE");
        if (period.getVersion() != request.version()) throw new ConflictException("STALE_VERSION");
        FeeType type = type(feeTypeId);
        if (!excludable(type)) throw new ConflictException("FEE_NOT_EXCLUDABLE");
        requireApplicable(period, type);
        boolean imported = type.getCalculationMethod() == CalculationMethod.IMPORTED;
        if (!imported && !request.amounts().isEmpty()) throw new BadRequestException("EXCLUSION_INVALID");

        Set<Long> active = households.listActiveForBilling().stream().map(HouseholdLookup.BillingHousehold::id)
                .collect(Collectors.toSet());
        Set<Long> seen = new HashSet<>();
        request.excluded().forEach(item -> requireOnce(item.householdId(), active, seen));
        request.amounts().forEach(item -> requireOnce(item.householdId(), active, seen));
        Map<Long, String> reasons = new LinkedHashMap<>();
        for (var item : request.excluded()) reasons.put(item.householdId(), reason(item.reason()));

        if (imported) {
            List<FeeImportService.AmountRow> rows = new ArrayList<>();
            reasons.forEach((household, reason) -> rows.add(new FeeImportService.AmountRow(household, BigDecimal.ZERO, reason)));
            for (var item : request.amounts()) {
                if (item.amount() == null || !FeeImportCsv.AMOUNT.matcher(item.amount()).matches()) {
                    throw new BadRequestException("INVALID_AMOUNT");
                }
                rows.add(new FeeImportService.AmountRow(item.householdId(), new BigDecimal(item.amount()), null));
            }
            imports.replaceRows(period, FeeImportService.serviceOf(type.getCode()), type.getId(), rows, actor);
        } else {
            jdbc.update("DELETE FROM fee_exclusions WHERE period=? AND fee_type_id=?", period.getPeriod(), type.getId());
            jdbc.batchUpdate("INSERT INTO fee_exclusions(period,fee_type_id,household_id,reason) VALUES(?,?,?,?)",
                    reasons.entrySet().stream()
                            .map(entry -> new Object[] {period.getPeriod(), type.getId(), entry.getKey(), entry.getValue()}).toList());
        }
        entityManager.lock(period, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
        record(actor, period, type, reasons.keySet().stream().sorted().map(String::valueOf).toList());
        return detail(period, type);
    }

    private FeeChargeDetailResponse detail(BillingPeriod period, FeeType type) {
        Map<Long, String> reasons = snapshots.exclusions(period.getPeriod()).stream()
                .filter(exclusion -> exclusion.typeId() == type.getId())
                .collect(Collectors.toMap(BillingSnapshotStore.Exclusion::householdId, BillingSnapshotStore.Exclusion::reason));
        // Chỉ dịch vụ nhập có dòng ở đây, nên khoản khác luôn amount = null.
        Map<Long, String> amounts = new HashMap<>();
        jdbc.query("SELECT household_id, amount FROM fee_import_amounts WHERE period=? AND fee_type_id=? AND exclude_reason IS NULL",
                (RowCallbackHandler) rs -> amounts.put(rs.getLong(1), rs.getBigDecimal(2).toPlainString()),
                period.getPeriod(), type.getId());
        return new FeeChargeDetailResponse(period.getVersion(), households.listActiveForBilling().stream()
                .map(h -> new FeeChargeDetailResponse.Household(h.id(), h.householdCode(), h.apartmentCode(),
                        !reasons.containsKey(h.id()), reasons.get(h.id()), amounts.get(h.id())))
                .toList());
    }

    private void record(long actor, BillingPeriod period, FeeType type, List<String> ids) {
        for (int from = 0; from == 0 || from < ids.size(); from += AUDIT_IDS_PER_ENTRY) {
            audit.record(actor, "BILLING_EXCLUSIONS_REPLACED", "BillingPeriod", period.getId().toString(), Map.of(
                    "period", period.getPeriod(), "feeTypeCode", type.getCode(), "excludedCount", Integer.toString(ids.size()),
                    "excludedHouseholdIds", String.join(",", ids.subList(from, Math.min(from + AUDIT_IDS_PER_ENTRY, ids.size())))));
        }
    }

    private BillingPeriod openPeriod(long id) {
        BillingPeriod period = periods.findById(id).orElseThrow(() -> new NotFoundException("BILLING_PERIOD_NOT_FOUND"));
        if (!"DRAFT".equals(period.getStatus()) && !"PENDING_APPROVAL".equals(period.getStatus())) {
            throw new ConflictException("INVALID_STATE");
        }
        return period;
    }

    private FeeType type(long id) {
        return types.findById(id).orElseThrow(() -> new NotFoundException("FEE_TYPE_NOT_FOUND"));
    }

    /** Loại chưa ngừng và có giá áp dụng cho tháng, cộng ba dịch vụ nhập. */
    private Set<Long> applicableTypeIds(BillingPeriod period) {
        return new HashSet<>(jdbc.queryForList("""
                SELECT t.id FROM fee_types t WHERE t.stopped_at IS NULL AND (t.calculation_method='IMPORTED'
                  OR EXISTS (SELECT 1 FROM fee_rates r WHERE r.fee_type_id=t.id AND r.effective_from<=?))
                """, Long.class, YearMonth.parse(period.getPeriod()).atDay(1)));
    }

    private void requireApplicable(BillingPeriod period, FeeType type) {
        if (!applicableTypeIds(period).contains(type.getId())) throw new ConflictException("FEE_NOT_APPLICABLE");
    }

    private static boolean excludable(FeeType type) {
        return type.isCustom() || type.getCalculationMethod() == CalculationMethod.IMPORTED;
    }

    private static void requireOnce(long household, Set<Long> active, Set<Long> seen) {
        if (!active.contains(household) || !seen.add(household)) throw new BadRequestException("EXCLUSION_INVALID");
    }

    private static String reason(String value) {
        String reason = value == null ? "" : value.strip();
        if (reason.isEmpty() || reason.codePointCount(0, reason.length()) > 255) throw new BadRequestException("REASON_REQUIRED");
        return reason;
    }
}
