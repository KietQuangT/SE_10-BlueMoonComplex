package vn.edu.se10.bluemoon.notification.persistence;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface NotificationRepository extends JpaRepository<Notification, Long> {
    Optional<Notification> findByCreatedByAndIdempotencyKey(long createdBy, String idempotencyKey);
    @Query("select n from Notification n order by n.createdAt desc, n.id desc")
    Page<Notification> listAdmin(Pageable pageable);
    // ponytail: OR may miss indexes; measure at 10k in V2-70 and use UNION if slow.
    @Query("select n from Notification n where n.revokedAt is null and n.createdAt >= :cutoff and " +
            "(n.targetType = 'ALL' or n.targetHouseholdId = :householdId or n.targetUserId = :userId) " +
            "order by n.createdAt desc, n.id desc")
    Page<Notification> listResident(@Param("cutoff") Instant cutoff, @Param("householdId") long householdId,
                                    @Param("userId") long userId, Pageable pageable);
    @Query(value = "SELECT n.* FROM notifications n WHERE n.revoked_at IS NULL AND n.created_at >= :cutoff " +
            "AND (n.target_type = 'ALL' OR n.target_household_id = :householdId OR n.target_user_id = :userId) " +
            "AND (:archiveFilter = -1 OR (n.reminder_date IS NULL AND :archiveFilter = 0) OR " +
            "(n.reminder_date IS NOT NULL AND (CASE WHEN n.reminder_archived_at IS NOT NULL OR NOT EXISTS (" +
            "SELECT 1 FROM invoices i JOIN billing_periods p ON p.id=i.period_id " +
            "LEFT JOIN (SELECT invoice_id, SUM(applied_amount) paid FROM payment_receipts WHERE status='POSTED' GROUP BY invoice_id) r ON r.invoice_id=i.id " +
            "LEFT JOIN (SELECT invoice_id, SUM(amount) paid FROM payment_credit_allocations WHERE status='ACTIVE' GROUP BY invoice_id) a ON a.invoice_id=i.id " +
            "WHERE i.household_id=n.target_household_id AND i.status='ISSUED' AND p.status='ISSUED' AND i.due_date<=:overdueCutoff " +
            "AND i.total>COALESCE(r.paid,0)+COALESCE(a.paid,0)) THEN 1 ELSE 0 END) = :archiveFilter)) " +
            "ORDER BY n.created_at DESC, n.id DESC",
            countQuery = "SELECT COUNT(*) FROM notifications n WHERE n.revoked_at IS NULL AND n.created_at >= :cutoff " +
            "AND (n.target_type = 'ALL' OR n.target_household_id = :householdId OR n.target_user_id = :userId) " +
            "AND (:archiveFilter = -1 OR (n.reminder_date IS NULL AND :archiveFilter = 0) OR " +
            "(n.reminder_date IS NOT NULL AND (CASE WHEN n.reminder_archived_at IS NOT NULL OR NOT EXISTS (" +
            "SELECT 1 FROM invoices i JOIN billing_periods p ON p.id=i.period_id " +
            "LEFT JOIN (SELECT invoice_id, SUM(applied_amount) paid FROM payment_receipts WHERE status='POSTED' GROUP BY invoice_id) r ON r.invoice_id=i.id " +
            "LEFT JOIN (SELECT invoice_id, SUM(amount) paid FROM payment_credit_allocations WHERE status='ACTIVE' GROUP BY invoice_id) a ON a.invoice_id=i.id " +
            "WHERE i.household_id=n.target_household_id AND i.status='ISSUED' AND p.status='ISSUED' AND i.due_date<=:overdueCutoff " +
            "AND i.total>COALESCE(r.paid,0)+COALESCE(a.paid,0)) THEN 1 ELSE 0 END) = :archiveFilter))",
            nativeQuery = true)
    Page<Notification> listResidentFiltered(@Param("cutoff") Instant cutoff, @Param("householdId") long householdId,
            @Param("userId") long userId, @Param("archiveFilter") int archiveFilter,
            @Param("overdueCutoff") LocalDate overdueCutoff, Pageable pageable);
    @Query("select distinct n.targetHouseholdId from Notification n where n.reminderDate is not null and n.reminderArchivedAt is null")
    java.util.List<Long> unarchivedReminderHouseholds();
    @Query("select max(n.reminderDate) from Notification n where n.targetHouseholdId = :householdId and n.reminderDate is not null")
    LocalDate latestReminderDate(@Param("householdId") long householdId);
    java.util.List<Notification> findAllByTargetHouseholdIdAndReminderDateIsNotNullAndReminderArchivedAtIsNull(long householdId);
    @Query(value = "SELECT CASE WHEN n.reminder_archived_at IS NOT NULL OR NOT EXISTS (" +
            "SELECT 1 FROM invoices i JOIN billing_periods p ON p.id=i.period_id " +
            "LEFT JOIN (SELECT invoice_id, SUM(applied_amount) paid FROM payment_receipts WHERE status='POSTED' GROUP BY invoice_id) r ON r.invoice_id=i.id " +
            "LEFT JOIN (SELECT invoice_id, SUM(amount) paid FROM payment_credit_allocations WHERE status='ACTIVE' GROUP BY invoice_id) a ON a.invoice_id=i.id " +
            "WHERE i.household_id=n.target_household_id AND i.status='ISSUED' AND p.status='ISSUED' AND i.due_date<=:overdueCutoff " +
            "AND i.total>COALESCE(r.paid,0)+COALESCE(a.paid,0)) THEN TRUE ELSE FALSE END FROM notifications n WHERE n.id=:id",
            nativeQuery = true)
    boolean isArchivedReminder(@Param("id") long id, @Param("overdueCutoff") LocalDate overdueCutoff);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select n from Notification n where n.id = :id")
    Optional<Notification> findByIdForUpdate(@Param("id") long id);
}
