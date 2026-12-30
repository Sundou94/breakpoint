package breakpoint;

/** 화면에서는 실행 구성(Run Configuration)으로 보인다. */
enum Runner {

    MAIN("Main", 17, 45, 1_600),
    FORK("ForkJoin", 12, 24, 5_000),
    DRILL("GarbageCollector", 22, 40, 6_000);

    /** 무엇을 쓰든 다음 것까지 두는 간격. */
    static final int GAP = 1_000;

    final String title;
    final int radius;
    final int cost;
    /** 같은 것을 다시 쓸 때까지 걸리는 시간. */
    final int rest;

    Runner(String title, int radius, int cost, int rest) {
        this.title = title;
        this.radius = radius;
        this.cost = cost;
        this.rest = rest;
    }
}
