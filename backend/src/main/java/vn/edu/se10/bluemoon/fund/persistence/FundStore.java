package vn.edu.se10.bluemoon.fund.persistence;

import java.math.BigDecimal;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import vn.edu.se10.bluemoon.fund.api.FundController.Entry;
import vn.edu.se10.bluemoon.fund.api.FundController.Fund;
import vn.edu.se10.bluemoon.fund.api.FundController.Publication;
import vn.edu.se10.bluemoon.fund.api.FundController.ReportExpense;
import vn.edu.se10.bluemoon.fund.api.FundController.ResidentFund;

@Repository
public class FundStore {
    public record LockedFund(String status, LocalDate startDate, LocalDate lockedThrough) { }
    public record Totals(BigDecimal opening, BigDecimal income, BigDecimal expense) { }
    public record PublicationState(Instant publishedAt, boolean hidden) { }
    private final JdbcTemplate jdbc;
    public FundStore(JdbcTemplate jdbc) { this.jdbc = jdbc; }
    private static final String FUND = "SELECT f.*, f.opening_balance + COALESCE((SELECT SUM(CASE WHEN e.type='INCOME' THEN e.amount ELSE -e.amount END) FROM fund_entries e WHERE e.fund_id=f.id AND e.status='APPROVED'),0) AS balance FROM funds f";
    private static Instant instant(Timestamp t) { return t == null ? null : t.toInstant(); }
    private Fund mapFund(ResultSet r, int n) throws SQLException {
        String status = r.getString("status");
        BigDecimal balance = r.getBigDecimal("balance");
        boolean available = status.equals("APPROVED") || status.equals("STOPPED");
        return new Fund(r.getLong("id"),r.getString("name"),status,r.getBigDecimal("opening_balance").toPlainString(),r.getDate("start_date").toLocalDate(),available ? balance.toPlainString() : null,available && balance.signum()<0,r.getString("reason"),instant(r.getTimestamp("created_at")),instant(r.getTimestamp("decided_at")));
    }
    private Entry mapEntry(ResultSet r, int n) throws SQLException {
        return new Entry(r.getLong("id"),r.getLong("fund_id"),r.getString("type"),r.getBigDecimal("amount").toPlainString(),r.getDate("entry_date").toLocalDate(),r.getString("category"),r.getString("voucher_no"),r.getString("description"),r.getString("late_reason"),r.getString("status"),r.getInt("version"),r.getString("reason"),instant(r.getTimestamp("created_at")),instant(r.getTimestamp("decided_at")),instant(r.getTimestamp("cancelled_at")));
    }
    public long insert(String sql, Object... args) {
        var keys = new GeneratedKeyHolder();
        jdbc.update(c -> { var p=c.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS); for(int i=0;i<args.length;i++) p.setObject(i+1,args[i]); return p; },keys);
        return keys.getKey().longValue();
    }
    public int update(String sql, Object... args) { return jdbc.update(sql,args); }
    public Optional<Fund> fund(long id) { return jdbc.query(FUND+" WHERE f.id=?",this::mapFund,id).stream().findFirst(); }
    public List<Fund> funds() { return jdbc.query(FUND+" ORDER BY f.id",this::mapFund); }
    public Optional<LockedFund> lock(long id) {
        return jdbc.query("SELECT status,start_date,locked_through FROM funds WHERE id=? FOR UPDATE",(r,n) -> {
            var date=r.getDate(3); return new LockedFund(r.getString(1),r.getDate(2).toLocalDate(),date==null?null:date.toLocalDate());
        },id).stream().findFirst();
    }
    public Optional<Entry> entry(long id) { return jdbc.query("SELECT * FROM fund_entries WHERE id=?",this::mapEntry,id).stream().findFirst(); }
    public List<Entry> entries(long id,String status,LocalDate start,LocalDate end,int page,int size) {
        return jdbc.query("SELECT * FROM fund_entries WHERE fund_id=? AND (? IS NULL OR status=?) AND (? IS NULL OR entry_date>=?) AND (? IS NULL OR entry_date<?) ORDER BY entry_date DESC,id DESC LIMIT ? OFFSET ?",this::mapEntry,id,status,status,start,start,end,end,size,(long)page*size);
    }
    public long count(long id,String status,LocalDate start,LocalDate end) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM fund_entries WHERE fund_id=? AND (? IS NULL OR status=?) AND (? IS NULL OR entry_date>=?) AND (? IS NULL OR entry_date<?)",Long.class,id,status,status,start,start,end,end);
    }
    public Optional<PublicationState> publication(long id,LocalDate month) {
        return jdbc.query("SELECT published_at,hidden FROM fund_publications WHERE fund_id=? AND month_start=?",(r,n) -> new PublicationState(instant(r.getTimestamp(1)),r.getBoolean(2)),id,month).stream().findFirst();
    }
    public List<Publication> publications(long id) {
        return jdbc.query("SELECT * FROM fund_publications WHERE fund_id=? ORDER BY month_start DESC",(r,n) -> {
            boolean hidden=r.getBoolean("hidden");
            return new Publication(YearMonth.from(r.getDate("month_start").toLocalDate()).toString(),instant(r.getTimestamp("published_at")),hidden?instant(r.getTimestamp("hidden_at")):null,hidden?r.getString("hidden_reason"):null);
        },id);
    }
    public List<ResidentFund> visibleFunds() {
        var funds=new LinkedHashMap<Long,ResidentFund>();
        jdbc.query("SELECT f.id,f.name,p.month_start FROM fund_publications p JOIN funds f ON f.id=p.fund_id WHERE NOT p.hidden ORDER BY f.id,p.month_start DESC",r -> {
            long id=r.getLong(1); String name=r.getString(2);
            funds.computeIfAbsent(id,k -> new ResidentFund(k,name,new ArrayList<>())).months().add(YearMonth.from(r.getDate(3).toLocalDate()).toString());
        });
        return List.copyOf(funds.values());
    }
    public Totals totals(long id,LocalDate start,LocalDate end) {
        return jdbc.queryForObject("SELECT f.opening_balance+COALESCE(SUM(CASE WHEN e.entry_date<? THEN IF(e.type='INCOME',e.amount,-e.amount) END),0),COALESCE(SUM(CASE WHEN e.entry_date>=? AND e.type='INCOME' THEN e.amount END),0),COALESCE(SUM(CASE WHEN e.entry_date>=? AND e.type='EXPENSE' THEN e.amount END),0) FROM funds f LEFT JOIN fund_entries e ON e.fund_id=f.id AND e.status='APPROVED' AND e.entry_date<? WHERE f.id=? GROUP BY f.id,f.opening_balance",
            (r,n) -> new Totals(r.getBigDecimal(1),r.getBigDecimal(2),r.getBigDecimal(3)),start,start,start,end,id);
    }
    public List<ReportExpense> expenses(long id,LocalDate start,LocalDate end) {
        return jdbc.query("SELECT entry_date,category,description,amount FROM fund_entries WHERE fund_id=? AND status='APPROVED' AND type='EXPENSE' AND entry_date>=? AND entry_date<? ORDER BY entry_date DESC,id DESC",
            (r,n) -> new ReportExpense(r.getDate(1).toLocalDate(),r.getString(2),r.getString(3),r.getBigDecimal(4).toPlainString()),id,start,end);
    }
}
