package breakpoint;

/** 화면에서는 실행 구성(Run Configuration)으로 보인다. */
enum Runner {

    /** 소총. 누르고 있으면 이어서 나간다. */
    STREAM("Stream", 9, 100, 5.5, 300, 60, 120),
    /** 라이플. 길에서 주워야 쓴다. 한 발이 세고 멀리 곧게 간다. */
    POINTER("Pointer", 55, 700, 11, 720, 0, 20),
    /** 수류탄. 벽을 넘어가 둘레의 글자를 지운다. */
    COLLECTOR("GarbageCollector", 85, 900, 0, 130, 2, 6),
    /** 자리 이동 탄. 아무것도 지우지 않고, 닿은 자리로 옮겨 준다. */
    REBASE("Rebase", 0, 1_500, 7, 500, 1, 1);

    /** 다른 것으로 바꿔 쓸 때 두는 간격. */
    static final int GAP = 150;
    /** 소총은 다 떨어져도 여기까지는 천천히 다시 찬다. */
    static final int SPARE = 20;
    static final int SPARE_MILLIS = 500;
    /** 수류탄이 글자를 지우는 반지름. */
    static final int RADIUS = 22;

    final String title;
    final int cost;
    /** 같은 것을 다시 쓸 때까지 걸리는 시간. */
    final int rest;
    /** 한 걸음(1/60초)에 가는 거리와, 끝까지 가는 거리. */
    final double speed;
    final double reach;
    /** 시작할 때 든 수와, 가장 많이 들 수 있는 수. 자리 이동 탄은 줄지 않는다. */
    final int start, most;

    Runner(String title, int cost, int rest, double speed, double reach, int start, int most) {
        this.title = title;
        this.cost = cost;
        this.rest = rest;
        this.speed = speed;
        this.reach = reach;
        this.start = start;
        this.most = most;
    }
}
