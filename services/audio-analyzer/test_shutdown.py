"""A stop (an OS signal or the control `stop`) ends the analyzer inside the stop window: an idle wait ends
at once, running tracks are answered while the grace lasts, and unfinished ones go back to the queue."""
import json
import threading
import time

from test_feed_loop import FEATURES, analyzer, make_worker


def job(i):
    return {"trackId": f"t{i}", "filePath": f"/m/{i}", "jobId": f"t{i}-1-r0"}


def loop_ready(w, monkeypatch):
    w.redis.set = lambda key, value: None
    w.db.connect = w.db.close = lambda: None
    w._check_control_signals = w._apply_pending_resize = lambda: None
    w._is_gate_closed = lambda: False
    w.is_paused, w.pubsub, w._restarting, w.consecutive_empty = False, None, False, 0
    w._last_work_time = time.time()
    monkeypatch.setattr(analyzer.gpu_switch, "restart_needed", lambda switch: False)


def test_a_stop_ends_an_idle_wait_long_before_the_whole_wait(monkeypatch):
    monkeypatch.setattr(analyzer, "BRPOP_TIMEOUT", 30)
    w = make_worker([], 2, monkeypatch, lambda args: None)
    waits = []

    def blpop(_key, timeout=0):
        waits.append(timeout)
        time.sleep(0.05)  # stands in for one slice of the server's blocking read
        return None

    w.redis.blpop = blpop
    threading.Timer(0.2, lambda: w.request_stop("test")).start()

    started = time.time()
    assert w._take_jobs(2, block=True) == []

    assert time.time() - started < 2, "the idle wait sat out its whole timeout"
    assert waits and set(waits) == {analyzer.IDLE_WAIT_SLICE_S}


def test_an_idle_wait_with_no_stop_still_lasts_the_whole_timeout(monkeypatch):
    monkeypatch.setattr(analyzer, "BRPOP_TIMEOUT", 0.3)
    w = make_worker([], 2, monkeypatch, lambda args: None)

    def blpop(_key, timeout=0):
        time.sleep(0.05)
        return None

    w.redis.blpop = blpop
    started = time.time()
    assert w._take_jobs(2, block=True) == []
    assert time.time() - started >= 0.3


def test_a_job_taken_as_the_stop_lands_goes_back_untouched(monkeypatch):
    w = make_worker([job(0), job(1)], 2, monkeypatch, lambda args: None)
    real_blpop = w.redis.blpop

    def blpop(key, timeout=0):
        result = real_blpop(key, timeout)
        w.request_stop("test")
        return result

    w.redis.blpop = blpop

    assert w._take_jobs(2, block=True) == []
    assert [json.loads(x)["trackId"] for x in w.redis.queue] == ["t0", "t1"]


def test_nothing_is_taken_once_a_stop_is_requested(monkeypatch):
    w = make_worker([job(0)], 2, monkeypatch, lambda args: None)
    w.request_stop("test")
    assert w._take_jobs(2, block=True) == []
    assert len(w.redis.queue) == 1


def test_a_second_stop_does_not_extend_the_grace(monkeypatch):
    w = make_worker([], 1, monkeypatch, lambda args: None)
    w.request_stop("first")
    deadline = w._stop_at
    time.sleep(0.01)
    w.request_stop("second")
    assert w._stop_at == deadline


def test_a_running_track_is_answered_within_the_grace_and_then_the_worker_stops(monkeypatch):
    running, release = threading.Event(), threading.Event()

    def run(args):
        running.set()
        release.wait(5)
        return args[0], args[1], dict(FEATURES)

    w = make_worker([job(i) for i in range(3)], 1, monkeypatch, run)
    loop_ready(w, monkeypatch)
    loop = threading.Thread(target=w.start)
    loop.start()
    assert running.wait(5)

    w.request_stop("signal 15")
    time.sleep(0.2)
    release.set()
    loop.join(10)

    assert not loop.is_alive()
    assert [e["trackId"] for e in w.redis.published] == ["t0"]
    assert [json.loads(x)["trackId"] for x in w.redis.queue] == ["t1", "t2"], "it took new tracks after the stop"


def test_tracks_still_running_when_the_grace_ends_go_back_to_the_head_of_the_queue(monkeypatch):
    monkeypatch.setattr(analyzer, "SHUTDOWN_GRACE_S", 0.3)
    both, release = threading.Barrier(3), threading.Event()

    def run(args):
        both.wait(5)
        release.wait(10)
        return args[0], args[1], dict(FEATURES)

    w = make_worker([job(i) for i in range(4)], 2, monkeypatch, run)
    loop_ready(w, monkeypatch)
    dropped = []

    def drop_pool(why=""):
        # The real one kills the worker processes; the stand-in pool's threads are just let go.
        dropped.append(why)
        w.executor, w.pool_active = None, False

    w._drop_pool = drop_pool
    loop = threading.Thread(target=w.start)
    loop.start()
    both.wait(5)

    stopped = time.time()
    w.request_stop("signal 15")
    loop.join(10)
    took = time.time() - stopped
    release.set()

    assert not loop.is_alive()
    assert took < 5, f"the stop took {took:.1f}s"
    assert w.redis.published == []
    assert [json.loads(x)["trackId"] for x in w.redis.queue] == ["t0", "t1", "t2", "t3"]
    assert dropped, "the pool that held the unfinished tracks was not killed"
