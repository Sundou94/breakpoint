package breakpoint;

/** 실행 구성 네 종류. 겉모습은 화면이, 성능은 여기서 정한다. */
enum Profile {

    READER(100, 2.8, 1.0, 1.0),
    BUILDER(130, 2.1, 1.0, 1.0),
    WRITER(90, 2.4, 1.2, 1.0),
    LOADER(100, 2.4, 1.0, 1.4);

    final int hp;
    /** 한 틱에 움직이는 거리. */
    final double speed;
    /** 결과에 곱하는 값. */
    final double force;
    /** 던지는 거리에 곱하는 값. */
    final double reach;

    Profile(int hp, double speed, double force, double reach) {
        this.hp = hp;
        this.speed = speed;
        this.force = force;
        this.reach = reach;
    }
}
