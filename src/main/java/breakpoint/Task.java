package breakpoint;

/** 두 개를 골라 들고 간다. 하나에 한 번, 자기 순서에 쓴다. */
enum Task {

    RERUN("Rerun"),
    HOTSWAP("HotSwap"),
    OVERRIDE("@Override"),
    FIREWALL("Firewall"),
    MOVE("Move Refactor"),
    PROFILER("Profiler");

    static final int SLOTS = 2;
    static final int REPAIR = 35;
    /** 방화벽이 남기는 피해. */
    static final double LEAK = 0.4;

    final String title;

    Task(String title) {
        this.title = title;
    }
}
