package breakpoint;

/** 두 개를 골라 들고 간다. 다시 시작할 때마다 하나에 한 번씩 쓴다. */
enum Task {

    RERUN("Rerun"),
    HOTSWAP("HotSwap"),
    OVERRIDE("@Override"),
    FIREWALL("Firewall"),
    MOVE("Move Refactor"),
    PROFILER("Profiler"),
    BREAKPOINT("Breakpoint");

    static final int SLOTS = 2;
    static final int REPAIR = 35;
    /** 멈춰 두는 시간과, 풀린 뒤 다시 멈추지 않는 시간. */
    static final int SUSPEND_MILLIS = 3_000;
    static final int IMMUNE_MILLIS = 10_000;
    static final int SUSPEND_REACH = 40;
    /** 이어서 더 내는 횟수와 간격. */
    static final int REPEATS = 2;
    static final int REPEAT_MILLIS = 180;
    static final int LASTS_MILLIS = 15_000;
    /** 방화벽을 지나 남는 비율. */
    static final double LEAK = 0.4;

    final String title;

    Task(String title) {
        this.title = title;
    }
}
