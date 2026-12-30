package breakpoint;

/** 실행 구성 네 종류. 겉모습은 화면이, 성능은 여기서 정한다. */
enum Profile {

    BEETLE(100, 160, 1.0, 1.0),
    CRAWLER(130, 80, 1.0, 1.0),
    KETTLE(90, 100, 1.2, 1.0),
    WALKER(100, 110, 1.0, 0.6);

    final int hp;
    final int fuel;
    /** 주는 피해에 곱한다. */
    final double force;
    /** 외부 요인에 밀리는 정도. */
    final double drift;

    Profile(int hp, int fuel, double force, double drift) {
        this.hp = hp;
        this.fuel = fuel;
        this.force = force;
        this.drift = drift;
    }
}
