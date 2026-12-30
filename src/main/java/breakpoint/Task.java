package breakpoint;

/** 두 개를 골라 들고 간다. 다시 시작할 때마다 하나에 한 번씩 쓴다. */
enum Task {

    RERUN("Rerun"),
    HOTSWAP("HotSwap"),
    ASYNC("@Async"),
    FIREWALL("Firewall"),
    MOVE("Move Refactor"),
    PROFILER("Profiler"),
    BREAKPOINT("Breakpoint");

    static final int SLOTS = 2;
    static final int REPAIR = 40;
    /** 멈춰 두는 시간과, 풀린 뒤 다시 멈추지 않는 시간. */
    static final int SUSPEND_MILLIS = 3_000;
    static final int IMMUNE_MILLIS = 10_000;
    static final int SUSPEND_REACH = 40;
    static final int LASTS_MILLIS = 10_000;
    /** 방화벽이 대신 받아 주는 양. */
    static final int WALL = 60;
    /** 빨라지는 정도. */
    static final double HASTE = 1.45;

    final String title;

    Task(String title) {
        this.title = title;
    }
}
