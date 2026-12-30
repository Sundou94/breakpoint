package breakpoint;

/** 화면에서는 실행 구성(Run Configuration)으로 보인다. */
enum Runner {

    MAIN("Main", 15, 40, -1),
    FORK("ForkJoin", 10, 20, 3),
    DRILL("GarbageCollector", 20, 34, 2);

    final String title;
    final int radius;
    final int cost;
    final int ammo;

    Runner(String title, int radius, int cost, int ammo) {
        this.title = title;
        this.radius = radius;
        this.cost = cost;
        this.ammo = ammo;
    }
}
