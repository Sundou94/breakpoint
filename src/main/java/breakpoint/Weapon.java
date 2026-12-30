package breakpoint;

/** 화면에서는 실행 구성(Run Configuration)으로 보인다. */
enum Weapon {

    MAIN("Main", 23, 40, -1),
    FORK("ForkJoin", 15, 20, 3),
    DRILL("GarbageCollector", 31, 34, 2);

    final String title;
    final int radius;
    final int damage;
    final int ammo;

    Weapon(String title, int radius, int damage, int ammo) {
        this.title = title;
        this.radius = radius;
        this.damage = damage;
        this.ammo = ammo;
    }
}
