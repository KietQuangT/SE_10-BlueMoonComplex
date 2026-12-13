package vn.edu.se10.bluemoon.fund.application;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.*;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import vn.edu.se10.bluemoon.billing.api.PageResponse;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.*;
import vn.edu.se10.bluemoon.fund.api.FundController.*;
import vn.edu.se10.bluemoon.fund.persistence.FundStore;
import vn.edu.se10.bluemoon.fund.persistence.FundStore.LockedFund;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@Service
public class FundService {
    private static final ZoneId ZONE=ZoneId.of("Asia/Ho_Chi_Minh");
    private final FundStore store;
    private final AuditService audit;
    private final Clock clock;
    public FundService(FundStore store, AuditService audit, Clock clock) { this.store=store; this.audit=audit; this.clock=clock; }
    public void accountant(AuthenticatedUser u) { if (!"ACCOUNTANT".equals(u.role())) throw new ForbiddenException("FORBIDDEN"); }
    public void admin(AuthenticatedUser u) { if (!"ADMIN".equals(u.role())) throw new ForbiddenException("FORBIDDEN"); }
    public void resident(AuthenticatedUser u) { if (!"RESIDENT".equals(u.role())) throw new ForbiddenException("FORBIDDEN"); }
    public void reader(AuthenticatedUser u) { if (!Set.of("ADMIN","ACCOUNTANT").contains(u.role())) throw new ForbiddenException("FORBIDDEN"); }
    private Instant now() { return clock.instant().truncatedTo(ChronoUnit.MICROS); }
    private Timestamp timestamp() { return Timestamp.from(now()); }
    private LocalDate today() { return clock.instant().atZone(ZONE).toLocalDate(); }
    private static void fields(JsonNode body, Set<String> allowed) {
        if (body==null || !body.isObject() || !allowed.containsAll(body.propertyNames())) throw new BadRequestException("VALIDATION");
    }
    private static String string(JsonNode b, String key, int max, boolean required) {
        JsonNode n=b.get(key);
        if (n==null || n.isNull()) { if(required) throw new BadRequestException("VALIDATION"); return null; }
        if(!n.isString()) throw new BadRequestException("VALIDATION");
        String s=n.asString().strip();
        if(s.codePointCount(0,s.length())>max || (required && s.isEmpty())) throw new BadRequestException("VALIDATION");
        return s.isEmpty()?null:s;
    }
    private static BigDecimal money(JsonNode b,String key,boolean zero) {
        JsonNode n=b.get(key);
        if(n==null || !n.isString() || !n.asString().matches(zero?"0|[1-9][0-9]{0,17}":"[1-9][0-9]{0,17}")) throw new BadRequestException("VALIDATION");
        return new BigDecimal(n.asString());
    }
    private LocalDate date(JsonNode b,String key) {
        JsonNode n=b.get(key); if(n==null || !n.isString()) throw new BadRequestException("VALIDATION");
        String s=n.asString();
        if(!s.matches("2[0-9]{3}-[0-9]{2}-[0-9]{2}")) throw new BadRequestException("VALIDATION");
        try { LocalDate d=LocalDate.parse(s); if(d.isAfter(today())) throw new BadRequestException("VALIDATION"); return d; }
        catch(DateTimeParseException e) { throw new BadRequestException("VALIDATION"); }
    }
    private static YearMonth month(String s,String code) {
        if(!s.matches("2[0-9]{3}-[0-9]{2}")) throw new BadRequestException(code);
        try { return YearMonth.parse(s); } catch(DateTimeParseException e) { throw new BadRequestException(code); }
    }
    private static int version(JsonNode b) {
        JsonNode n=b.get("version");
        if(n==null || !n.isIntegralNumber() || !n.canConvertToInt() || n.asInt()<0) throw new BadRequestException("VALIDATION");
        return n.asInt();
    }
    private Fund fund(long id) { return store.fund(id).orElseThrow(() -> new NotFoundException("FUND_NOT_FOUND")); }
    private Entry entry(long id) { return store.entry(id).orElseThrow(() -> new NotFoundException("FUND_ENTRY_NOT_FOUND")); }
    // ponytail: ghi trong cùng quỹ tuần tự qua khóa một dòng; chia khóa chỉ khi cần tăng thông lượng.
    private LockedFund lock(long id) { return store.lock(id).orElseThrow(() -> new NotFoundException("FUND_NOT_FOUND")); }
    private static void active(LockedFund f) {
        if(f.status().equals("STOPPED")) throw new ConflictException("FUND_STOPPED");
        if(!f.status().equals("APPROVED")) throw new ConflictException("FUND_NOT_APPROVED");
    }
    private static void pending(Entry e) { if(!e.status().equals("PENDING")) throw new ConflictException("FUND_ENTRY_NOT_PENDING"); }
    private static void unlocked(LockedFund f, LocalDate date) { if(f.lockedThrough()!=null && !date.isAfter(f.lockedThrough())) throw new ConflictException("FUND_MONTH_LOCKED"); }
    private static void changed(Entry e,int version) { if(e.version()!=version) throw new ConflictException("FUND_ENTRY_CHANGED"); }
    private void fundAudit(AuthenticatedUser u,String action,Fund f) {
        Map<String,String> changes=Set.of("FUND_CREATED","FUND_APPROVED").contains(action)?Map.of("amount",f.openingBalance()):null;
        audit.record(u.userId(),action,"Fund",Long.toString(f.id()),changes);
    }
    private void entryAudit(AuthenticatedUser u,String action,Entry e) {
        audit.record(u.userId(),action,"FundEntry",Long.toString(e.id()),Map.of("fundId",Long.toString(e.fundId()),"type",e.type(),"amount",e.amount(),"entryDate",e.entryDate().toString()));
    }
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Fund createFund(AuthenticatedUser u,JsonNode b) {
        accountant(u); fields(b,Set.of("name","openingBalance","startDate"));
        String name=string(b,"name",100,true); BigDecimal amount=money(b,"openingBalance",true); LocalDate date=date(b,"startDate");
        long id;
        try { id=store.insert("INSERT INTO funds(name,opening_balance,start_date,status,created_by,created_at) VALUES(?,?,?,'PENDING',?,?)",name,amount,date,u.userId(),timestamp()); }
        catch(DuplicateKeyException e) { throw new ConflictException("FUND_NAME_EXISTS"); }
        Fund f=fund(id); fundAudit(u,"FUND_CREATED",f); return f;
    }
    @Transactional(readOnly=true)
    public List<Fund> funds(AuthenticatedUser u) { reader(u); return store.funds(); }
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Fund fundAction(AuthenticatedUser u,long id,String action,JsonNode b) {
        admin(u); String reason=null;
        if(action.equals("REJECTED")) { fields(b,Set.of("reason")); reason=string(b,"reason",255,true); }
        LockedFund f=lock(id); String expected; String next; String auditAction;
        switch(action) {
            case "APPROVED", "REJECTED" -> { if(!f.status().equals("PENDING")) throw new ConflictException("FUND_NOT_PENDING"); expected="PENDING"; next=action; auditAction="FUND_"+action; }
            case "STOPPED" -> { active(f); expected="APPROVED"; next="STOPPED"; auditAction="FUND_STOPPED"; }
            case "REOPENED" -> { if(!f.status().equals("STOPPED")) throw new ConflictException("FUND_NOT_STOPPED"); expected="STOPPED"; next="APPROVED"; auditAction="FUND_REOPENED"; }
            default -> throw new IllegalArgumentException();
        }
        int count=action.equals("APPROVED") || action.equals("REJECTED")
            ? store.update("UPDATE funds SET status=?,reason=?,decided_by=?,decided_at=? WHERE id=? AND status=?",next,reason,u.userId(),timestamp(),id,expected)
            : store.update("UPDATE funds SET status=? WHERE id=? AND status=?",next,id,expected);
        if(count==0) throw new ConflictException(action.equals("REOPENED")?"FUND_NOT_STOPPED":action.equals("STOPPED")?"FUND_STOPPED":"FUND_NOT_PENDING");
        Fund result=fund(id); fundAudit(u,auditAction,result); return result;
    }
    private record Input(String type,BigDecimal amount,LocalDate date,String category,String voucher,String description,String lateReason) { }
    private Input input(JsonNode b) {
        fields(b,Set.of("type","amount","entryDate","category","voucherNo","description","lateReason"));
        JsonNode typeNode=b.get("type"); if(typeNode==null || !typeNode.isString()) throw new BadRequestException("VALIDATION");
        String type=typeNode.asString(); if(!Set.of("INCOME","EXPENSE").contains(type)) throw new BadRequestException("VALIDATION");
        BigDecimal amount=money(b,"amount",false); LocalDate date=date(b,"entryDate");
        String category=string(b,"category",100,type.equals("EXPENSE"));
        if(type.equals("INCOME") && b.has("category") && !b.get("category").isNull()) throw new BadRequestException("VALIDATION");
        return new Input(type,amount,date,category,string(b,"voucherNo",50,true),string(b,"description",500,true),string(b,"lateReason",255,false));
    }
    private static void dates(LockedFund f,Input input,LocalDate created) {
        if(input.date().isBefore(f.startDate())) throw new ConflictException("FUND_ENTRY_BEFORE_START");
        unlocked(f,input.date());
        if(input.date().isBefore(created) && input.lateReason()==null) throw new BadRequestException("LATE_REASON_REQUIRED");
    }
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Entry createEntry(AuthenticatedUser u,long fundId,JsonNode b) {
        accountant(u); Input in=input(b); LockedFund f=lock(fundId); active(f); dates(f,in,today());
        long id=store.insert("INSERT INTO fund_entries(fund_id,type,amount,entry_date,category,voucher_no,description,late_reason,status,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,'PENDING',?,?)",fundId,in.type(),in.amount(),in.date(),in.category(),in.voucher(),in.description(),in.lateReason(),u.userId(),timestamp());
        Entry e=entry(id); entryAudit(u,"FUND_ENTRY_CREATED",e); return e;
    }
    @Transactional(readOnly=true)
    public PageResponse<Entry> entries(AuthenticatedUser u,long fundId,int page,int size,String status,String month) {
        reader(u); if(page<0 || size<1 || size>100 || (status!=null && !Set.of("PENDING","APPROVED","REJECTED","CANCELLED").contains(status))) throw new BadRequestException("INVALID_FILTER");
        LocalDate start=null,end=null;
        if(month!=null) { YearMonth m=month(month,"INVALID_FILTER"); start=m.atDay(1); end=m.plusMonths(1).atDay(1); }
        fund(fundId); long count=store.count(fundId,status,start,end);
        return new PageResponse<>(store.entries(fundId,status,start,end,page,size),page,size,count,(int)((count+size-1)/size));
    }
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Entry updateEntry(AuthenticatedUser u,long id,JsonNode b) {
        accountant(u); Input in=input(b); Entry first=entry(id); LockedFund f=lock(first.fundId()); Entry old=entry(id); active(f); pending(old);
        if(in.date().isBefore(f.startDate())) throw new ConflictException("FUND_ENTRY_BEFORE_START");
        unlocked(f,old.entryDate()); dates(f,in,old.createdAt().atZone(ZONE).toLocalDate());
        int n=store.update("UPDATE fund_entries SET type=?,amount=?,entry_date=?,category=?,voucher_no=?,description=?,late_reason=?,version=version+1 WHERE id=? AND status='PENDING'",in.type(),in.amount(),in.date(),in.category(),in.voucher(),in.description(),in.lateReason(),id);
        if(n==0) { pending(entry(id)); throw new ConflictException("FUND_ENTRY_NOT_PENDING"); }
        Entry e=entry(id); entryAudit(u,"FUND_ENTRY_UPDATED",e); return e;
    }
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public void deleteEntry(AuthenticatedUser u,long id) {
        accountant(u); Entry first=entry(id); lock(first.fundId()); Entry old=entry(id); pending(old);
        if(store.update("DELETE FROM fund_entries WHERE id=? AND status='PENDING'",id)==0) { pending(entry(id)); throw new ConflictException("FUND_ENTRY_NOT_PENDING"); }
        entryAudit(u,"FUND_ENTRY_DELETED",old);
    }
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Entry entryAction(AuthenticatedUser u,long id,String action,JsonNode b) {
        admin(u); boolean cancel=action.equals("CANCELLED");
        fields(b,cancel?Set.of("reason"):action.equals("REJECTED")?Set.of("reason","version"):Set.of("version"));
        String reason=action.equals("APPROVED")?null:string(b,"reason",255,true); int ver=cancel?0:version(b);
        Entry first=entry(id); LockedFund f=lock(first.fundId()); Entry old=entry(id);
        if(!action.equals("REJECTED")) active(f);
        if(cancel) { if(!old.status().equals("APPROVED")) throw new ConflictException("FUND_ENTRY_NOT_APPROVED"); }
        else { pending(old); changed(old,ver); }
        if(!action.equals("REJECTED")) unlocked(f,old.entryDate());
        int n=cancel ? store.update("UPDATE fund_entries SET status='CANCELLED',reason=?,cancelled_by=?,cancelled_at=? WHERE id=? AND status='APPROVED'",reason,u.userId(),timestamp(),id)
            : store.update("UPDATE fund_entries SET status=?,reason=?,decided_by=?,decided_at=? WHERE id=? AND status=? AND version=?",action,reason,u.userId(),timestamp(),id,"PENDING",ver);
        if(n==0) { Entry current=entry(id); if(cancel) throw new ConflictException("FUND_ENTRY_NOT_APPROVED"); pending(current); changed(current,ver); throw new ConflictException("FUND_ENTRY_CHANGED"); }
        Entry e=entry(id); entryAudit(u,"FUND_ENTRY_"+action,e); return e;
    }

    private Report report(long fundId,YearMonth month,Instant publishedAt) {
        LocalDate start=month.atDay(1),end=month.plusMonths(1).atDay(1);
        var t=store.totals(fundId,start,end); BigDecimal closing=t.opening().add(t.income()).subtract(t.expense());
        return new Report(fundId,fund(fundId).name(),month.toString(),t.opening().toPlainString(),t.income().toPlainString(),t.expense().toPlainString(),closing.toPlainString(),closing.signum()<0,publishedAt,store.expenses(fundId,start,end));
    }
    private void publicationAudit(AuthenticatedUser u,String action,long fundId,YearMonth month) {
        audit.record(u.userId(),action,"Fund",Long.toString(fundId),Map.of("month",month.toString()));
    }
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Report publish(AuthenticatedUser u,long fundId,JsonNode b) {
        admin(u); fields(b,Set.of("month")); YearMonth month=month(string(b,"month",7,true),"VALIDATION");
        LockedFund f=lock(fundId); active(f);
        if(month.isBefore(YearMonth.from(f.startDate()))) throw new ConflictException("FUND_MONTH_BEFORE_START");
        if(!month.isBefore(YearMonth.from(today()))) throw new ConflictException("FUND_MONTH_NOT_ENDED");
        LocalDate start=month.atDay(1),last=month.atEndOfMonth(); var existing=store.publication(fundId,start);
        if(existing.isPresent() && !existing.get().hidden()) throw new ConflictException("FUND_MONTH_PUBLISHED");
        if(store.count(fundId,"PENDING",null,last.plusDays(1))>0) throw new ConflictException("FUND_HAS_PENDING_ENTRIES");
        Instant at=now();
        if(existing.isPresent()) store.update("UPDATE fund_publications SET hidden=FALSE,published_by=?,published_at=? WHERE fund_id=? AND month_start=?",u.userId(),Timestamp.from(at),fundId,start);
        else store.update("INSERT INTO fund_publications(fund_id,month_start,published_by,published_at) VALUES(?,?,?,?)",fundId,start,u.userId(),Timestamp.from(at));
        store.update("UPDATE funds SET locked_through=? WHERE id=? AND (locked_through IS NULL OR locked_through<?)",last,fundId,last);
        publicationAudit(u,"FUND_MONTH_PUBLISHED",fundId,month); return report(fundId,month,at);
    }
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Publication hide(AuthenticatedUser u,long fundId,String rawMonth,JsonNode b) {
        admin(u); YearMonth month=month(rawMonth,"INVALID_FILTER"); fields(b,Set.of("reason")); String reason=string(b,"reason",255,true);
        lock(fundId); LocalDate start=month.atDay(1);
        var state=store.publication(fundId,start).orElseThrow(() -> new NotFoundException("FUND_REPORT_NOT_FOUND"));
        if(state.hidden()) throw new ConflictException("FUND_MONTH_HIDDEN");
        Instant at=now();
        store.update("UPDATE fund_publications SET hidden=TRUE,hidden_by=?,hidden_at=?,hidden_reason=? WHERE fund_id=? AND month_start=?",u.userId(),Timestamp.from(at),reason,fundId,start);
        publicationAudit(u,"FUND_MONTH_HIDDEN",fundId,month); return new Publication(month.toString(),state.publishedAt(),at,reason);
    }
    @Transactional(readOnly=true)
    public List<Publication> publications(AuthenticatedUser u,long fundId) { reader(u); fund(fundId); return store.publications(fundId); }
    @Transactional(readOnly=true)
    public List<ResidentFund> residentFunds(AuthenticatedUser u) { resident(u); return store.visibleFunds(); }
    @Transactional(readOnly=true)
    public Report residentReport(AuthenticatedUser u,long fundId,String rawMonth) {
        resident(u); YearMonth month=month(rawMonth,"INVALID_FILTER");
        var state=store.publication(fundId,month.atDay(1)).filter(p -> !p.hidden()).orElseThrow(() -> new NotFoundException("FUND_REPORT_NOT_FOUND"));
        return report(fundId,month,state.publishedAt());
    }
}
