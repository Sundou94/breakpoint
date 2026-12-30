package breakpoint;

/** 실행 구성 네 종류. 겉모습은 화면이, 성능은 여기서 정한다. */
enum Profile {

    BEETLE(100, 2.1, 5.8, 1.0, 1.0),
    CRAWLER(130, 1.2, 5.4, 1.0, 1.0),
    KETTLE(90, 1.5, 5.8, 1.2, 1.0),
    WALKER(100, 1.6, 6.9, 1.0, 0.6);

    final int hp;
    /** 한 틱에 움직이는 거리. */
    final double speed;
    /** 뛰어오르는 힘. */
    final double lift;
    /** 결과에 곱하는 값. */
    final double force;
    /** 외부 요인에 밀리는 정도. */
    final double drift;

    Profile(int hp, double speed, double lift, double force, double drift) {
        this.hp = hp;
        this.speed = speed;
        this.lift = lift;
        this.force = force;
        this.drift = drift;
    }
}
