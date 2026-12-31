package breakpoint;

/** 시작하기 전에 고르는 직업 세 가지. 이름은 그레이스 호퍼, 리누스 토르발스, 존 카맥에게서 땄다. 겉모습은 화면이, 성능은 여기서 정한다. */
enum Profile {

    /** 저격총을 들고 시작한다. 한 발이 아주 세지만 느리다. */
    HOPPER(90, 2.4, Runner.POINTER, new Gear(90, 1_300, 16, 760, 10, 20, 5), 3, 3_000),
    /** 라이플을 들고 시작하고, 소총과 라이플을 모두 빨리 쏜다. */
    LINUS(100, 2.7, Runner.POINTER, new Gear(34, 280, 11, 720, 20, 40, 12), 5, 1_500),
    /** 수류탄이 많고, 멀리 자주 던진다. */
    CARMACK(120, 2.2, Runner.COLLECTOR, new Gear(85, 500, 0, 185, 6, 12, 4), 3, 4_000);

    private static final Gear FAST = new Gear(7, 66, 5.5, 300, 80, 160, 50);

    final int hp;
    /** 한 틱에 움직이는 거리. */
    final double speed;
    /** 이 직업이 남다르게 쓰는 것. 다 써도 spare개까지는 천천히 다시 찬다. */
    final Runner own;
    private final Gear gear;
    final int spare, spareMillis;

    Profile(int hp, double speed, Runner own, Gear gear, int spare, int spareMillis) {
        this.hp = hp;
        this.speed = speed;
        this.own = own;
        this.gear = gear;
        this.spare = spare;
        this.spareMillis = spareMillis;
    }

    Gear gear(Runner runner) {
        if (runner == own) return gear;
        return this == LINUS && runner == Runner.STREAM ? FAST : runner.gear;
    }
}
