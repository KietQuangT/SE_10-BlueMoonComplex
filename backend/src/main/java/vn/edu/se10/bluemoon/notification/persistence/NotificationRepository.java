package vn.edu.se10.bluemoon.notification.persistence;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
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
    @Query("select n from Notification n where n.revokedAt is null and n.createdAt >= :cutoff " +
            "and (n.targetType = 'ALL' or n.targetHouseholdId = :householdId or n.targetUserId = :userId) " +
            "and (:archiveFilter = -1 or (n.reminderDate is null and :archiveFilter = 0) or " +
            "(n.reminderDate is not null and ((:archiveFilter = 1 and (n.reminderArchivedAt is not null or :householdHasOverdue = false)) or " +
            "(:archiveFilter = 0 and n.reminderArchivedAt is null and :householdHasOverdue = true)))) " +
            "order by n.createdAt desc, n.id desc")
    Page<Notification> listResidentFiltered(@Param("cutoff") Instant cutoff, @Param("householdId") long householdId,
            @Param("userId") long userId, @Param("archiveFilter") int archiveFilter,
            @Param("householdHasOverdue") boolean householdHasOverdue, Pageable pageable);
    @Query("select distinct n.targetHouseholdId from Notification n where n.reminderDate is not null and n.reminderArchivedAt is null")
    java.util.List<Long> unarchivedReminderHouseholds();
    @Query("select max(n.reminderDate) from Notification n where n.targetHouseholdId = :householdId and n.reminderDate is not null")
    LocalDate latestReminderDate(@Param("householdId") long householdId);
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update Notification n set n.reminderArchivedAt = :archivedAt where n.targetHouseholdId = :householdId " +
            "and n.reminderDate is not null and n.reminderArchivedAt is null")
    int archiveReminders(@Param("householdId") long householdId, @Param("archivedAt") Instant archivedAt);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select n from Notification n where n.id = :id")
    Optional<Notification> findByIdForUpdate(@Param("id") long id);
}
