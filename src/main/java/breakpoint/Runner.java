package breakpoint;

/** 화면에서는 실행 구성(Run Configuration)으로 보인다. 직업이 따로 정하지 않으면 여기 있는 성능을 쓴다. */
enum Runner {

    /** 소총. 누르고 있으면 이어서 나간다. */
    STREAM(new Gear(9, 100, 5.5, 300, 60, 120, 40)),
    /** 라이플. 한 발이 세고 멀리 곧게 간다. 저격수에게는 저격총이다. */
    POINTER(new Gear(55, 700, 11, 720, 0, 20, 8)),
    /** 수류탄. 벽을 넘어가 둘레의 글자를 지운다. */
    COLLECTOR(new Gear(85, 900, 0, 130, 2, 6, 2)),
    /** 자리 이동 탄. 아무것도 지우지 않고, 닿은 자리로 옮겨 준다. 줄지 않는다. */
    REBASE(new Gear(0, 1_500, 7, 500, 1, 1, 0));

    /** 다른 것으로 바꿔 쓸 때 두는 간격. */
    static final int GAP = 150;
    /** 소총은 다 떨어져도 여기까지는 천천히 다시 찬다. */
    static final int SPARE = 20;
    static final int SPARE_MILLIS = 500;
    /** 수류탄이 글자를 지우는 반지름. */
    static final int RADIUS = 22;

    final Gear gear;

    Runner(Gear gear) {
        this.gear = gear;
    }
}
