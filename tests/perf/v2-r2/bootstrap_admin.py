"""Tạo ADMIN thử 'perf.admin' cho DB đo: chạy profile bootstrap trong pseudo-terminal (mật khẩu từ PERF_PASSWORD)."""
import os
import pty
import select
import signal
import sys
import time

java, jar = sys.argv[1:3]
password = os.environ["PERF_PASSWORD"]
answers = [("Tên đăng nhập", "perf.admin"), ("Họ tên", "Quản Trị Thử"), ("Email", "perf.admin@example.com"),
           ("Mật khẩu", password), ("Nhập lại", password)]

pid, fd = pty.fork()
if pid == 0:
    os.execv(java, [java, "-jar", jar, "--spring.profiles.active=bootstrap"])

seen, step, deadline, ok = "", 0, time.time() + 120, False
while time.time() < deadline:
    ready, _, _ = select.select([fd], [], [], 1)
    if not ready:
        continue
    try:
        chunk = os.read(fd, 4096)
    except OSError:
        break
    if not chunk:
        break
    seen += chunk.decode("utf-8", "replace")
    if step < len(answers) and answers[step][0] in seen:
        time.sleep(0.3)
        os.write(fd, (answers[step][1] + "\n").encode())
        step, seen = step + 1, ""
    if "Đã tạo ADMIN" in seen:
        ok = True
        break
os.kill(pid, signal.SIGKILL)
sys.exit(0 if ok else "bootstrap ADMIN thất bại (DB phải trống)")
