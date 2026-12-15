"""V2-R2: đo tra cứu cư dân và danh sách khoản thu qua HTTP (một người dùng, tuần tự).

Dùng: PERF_PASSWORD=... python3 -I measure.py <base-url> <nhãn mức dữ liệu> <file kết quả .json>
Mỗi ca: 10 lần warm-up rồi 30 lần đo. p95 theo nearest-rank (mẫu thứ 29 trong 30).
Ca nào không trả 200 hoặc trả rỗng ngoài dự kiến thì script dừng: đo một trang rỗng là vô nghĩa.
"""
import http.client
import json
import math
import os
import sys
import time
from urllib.parse import quote, urlsplit

WARMUP, RUNS = 10, 30


class Client:
    def __init__(self, base, username, password):
        url = urlsplit(base)
        self.conn = http.client.HTTPConnection(url.hostname, url.port, timeout=60)
        self.cookies = {}
        token = self.json("GET", "/api/v1/auth/csrf")
        self.json("POST", "/api/v1/auth/login", {"username": username, "password": password},
                  {token["headerName"]: token["token"]})

    def request(self, method, path, body=None, headers=None):
        headers = dict(headers or {})
        if self.cookies:
            headers["Cookie"] = "; ".join(f"{k}={v}" for k, v in self.cookies.items())
        if body is not None:
            headers["Content-Type"] = "application/json"
        start = time.perf_counter()
        self.conn.request(method, path, None if body is None else json.dumps(body), headers)
        response = self.conn.getresponse()
        data = response.read()
        elapsed = (time.perf_counter() - start) * 1000
        for name, value in response.getheaders():
            if name.lower() == "set-cookie":
                key, _, val = value.split(";", 1)[0].partition("=")
                self.cookies[key] = val
        if response.status != 200:
            sys.exit(f"{method} {path} -> {response.status}")
        return data, elapsed

    def json(self, method, path, body=None, headers=None):
        return json.loads(self.request(method, path, body, headers)[0])


def rows(body):
    """(số dòng trên trang, tổng số dòng nếu có)."""
    if isinstance(body, list):
        return len(body), None
    items = body.get("content", body.get("items", []))
    return len(items), body.get("totalElements")


def percentile(samples, p):
    return sorted(samples)[math.ceil(p / 100 * len(samples)) - 1]


def main():
    base, label, out = sys.argv[1:4]
    password = os.environ["PERF_PASSWORD"]
    admin = Client(base, "perf.admin", password)
    accountant = Client(base, "perf.accountant", password)
    resident = Client(base, "perf.resident", password)

    household = admin.json("GET", "/api/v1/households?apartmentCode=P09999")["content"][0]
    periods = accountant.json("GET", "/api/v1/billing-periods?size=100")
    period = max(periods["content"], key=lambda p: p["period"])
    last_page = accountant.json("GET", "/api/v1/payment-invoices?paymentStatus=ALL&size=20")["totalPages"] - 1

    donors = "/api/v1/voluntary-donors?q=" + quote("Văn") + "&size=20"
    donor_last = accountant.json("GET", donors)["totalPages"] - 1

    cases = [
        ("R01", "cư dân", "Danh sách hộ, trang đầu", admin, "/api/v1/households?page=0&size=20", False),
        ("R02", "cư dân", "Danh sách hộ, trang cuối", admin, "/api/v1/households?page=499&size=20", False),
        ("R03", "cư dân", "Tìm hộ theo mã căn hộ", admin, "/api/v1/households?apartmentCode=P09999", False),
        ("R04", "cư dân", "Gợi ý theo tên, nhiều kết quả", admin, "/api/v1/residents/suggest?q=" + quote("Văn"), False),
        ("R05", "cư dân", "Gợi ý theo tên, không có kết quả (quét hết)", admin, "/api/v1/residents/suggest?q=" + quote("Không Tồn Tại"), True),
        ("R06", "cư dân", "Nhân khẩu của một hộ", admin, f"/api/v1/households/{household['id']}/residents", False),
        ("R07", "cư dân", "Tìm cư dân theo tên, trang đầu", accountant, donors, False),
        ("R08", "cư dân", "Tìm cư dân theo tên, trang cuối", accountant, f"{donors}&page={donor_last}", False),
        ("R09", "cư dân", "Tìm cư dân theo tên, không có kết quả", accountant,
         "/api/v1/voluntary-donors?q=" + quote("Không Tồn Tại") + "&size=20", True),
        ("C01", "khoản thu", "Kế toán: còn nợ, trang đầu", accountant, "/api/v1/payment-invoices", False),
        ("C02", "khoản thu", "Kế toán: tìm theo mã căn hộ", accountant, "/api/v1/payment-invoices?paymentStatus=ALL&q=P09999", False),
        ("C03", "khoản thu", "Kế toán: tất cả, trang cuối", accountant, f"/api/v1/payment-invoices?paymentStatus=ALL&size=20&page={last_page}", False),
        ("C04", "khoản thu", "Kế toán: trả một phần, một kỳ", accountant, f"/api/v1/payment-invoices?paymentStatus=PARTIALLY_PAID&period={period['period']}", False),
        ("C05", "khoản thu", "Hóa đơn của một kỳ, 100 dòng", accountant, f"/api/v1/billing-periods/{period['id']}/invoices?page=0&size=100", False),
        ("C06", "khoản thu", "Cư dân: hóa đơn của hộ mình", resident, "/api/v1/resident/invoices", False),
    ]

    results = []
    for code, group, title, client, path, may_be_empty in cases:
        # Server đóng kết nối rảnh sau 60 giây; mở lại trước mỗi ca (warm-up chịu phần kết nối mới).
        client.conn.close()
        for _ in range(WARMUP):
            client.request("GET", path)
        samples = []
        for _ in range(RUNS):
            data, elapsed = client.request("GET", path)
            samples.append(elapsed)
        shown, total = rows(json.loads(data))
        if shown == 0 and not may_be_empty:
            sys.exit(f"{code}: trang rỗng, phép đo không có ý nghĩa")
        results.append({"level": label, "case": code, "group": group, "title": title, "path": path, "rows": shown,
                        "total": total, "p50_ms": round(percentile(samples, 50), 1),
                        "p95_ms": round(percentile(samples, 95), 1), "max_ms": round(max(samples), 1)})
        print(f"{label} {code} rows={shown} total={total} p95={results[-1]['p95_ms']}ms max={results[-1]['max_ms']}ms", flush=True)
    with open(out, "w", encoding="utf-8") as handle:
        json.dump(results, handle, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
