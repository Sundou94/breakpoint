package breakpoint;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Random;

/**
 * 글자 격자. 글자가 있는 칸은 벽이고 빈칸은 길이다.
 * 글자 하나가 한 칸이며, 바뀔 때도 칸 단위로 바뀐다.
 */
final class Document {

    static final int COLS = 176;
    static final int ROWS = 48;
    static final int CELL_W = 4;
    static final int CELL_H = 11;
    static final int W = COLS * CELL_W;
    static final int H = ROWS * CELL_H;
    /** 사람 몸의 절반. 빈 줄 하나, 빈칸 두 개면 지나간다. */
    static final double BODY = 2.99;

    /** 마지막으로 바뀐 뒤 다시 채우기까지 기다리는 시간. */
    private static final int QUIET_MILLIS = 7_000;
    /** 벽이던 자리에 사람이 있으면 이 둘레는 채우지 않는다. 길까지 나갈 틈이 남는다. */
    private static final int ASIDE = 46;
    /** 벽의 남는 자리를 메우는 낱말. 길이가 하나씩 는다. */
    private static final String[] FILLER = {"\\", "id", "qty", "lots", "stock", "part()"};

    final Template template;
    final int firstLine;
    private final char[][] grid = new char[ROWS][COLS];
    /** 처음 모습. 지워진 칸은 이대로 다시 채운다. */
    private final char[][] origin = new char[ROWS][];
    private final long[][] editedAt = new long[ROWS][COLS];
    /** 글자 하나가 이만큼 맞으면 떨어져 나간다. 소총은 네다섯 발, 라이플은 한 발이다. */
    static final int TOUGH = 30;
    /** 글자마다 지금까지 맞은 양. */
    private final double[][] worn = new double[ROWS][COLS];
    private final Random random;
    private final List<String> recent = new ArrayList<>();

    Document(Template template, int seed) {
        this.template = template;
        this.random = new Random(seed);
        this.firstLine = 60 + random.nextInt(300);
        for (char[] row : grid) Arrays.fill(row, ' ');
        switch (template) {
            case QUERY:  layTables(); break;
            case INDENT: laySteps(); break;
            case LOGS:   layRecords(); break;
            case CALLBACK: layNests(); break;
            case WAREHOUSE: layWarehouse(); break;
            default:     layBlocks(); break;
        }
        for (int r = 0; r < ROWS; r++) origin[r] = grid[r].clone();
    }

    // ---------------------------------------------------------------- 물리

    /** 낱말 사이 한 칸도 막힌 것으로 친다. 화면도 같은 식을 쓴다. */
    private static boolean filled(char[][] grid, int row, int col) {
        if (row < 0 || col < 0 || row >= ROWS || col >= COLS) return true;
        if (grid[row][col] != ' ') return true;
        return col > 0 && col < COLS - 1 && grid[row][col - 1] != ' ' && grid[row][col + 1] != ' ';
    }

    boolean solid(double x, double y) {
        return filled(grid, (int) Math.floor(y / CELL_H), (int) Math.floor(x / CELL_W));
    }

    /** 가운데가 x, y인 몸이 어디에도 겹치지 않는가. */
    boolean fits(double x, double y) {
        return clear(grid, x, y);
    }

    private static boolean clear(char[][] grid, double x, double y) {
        for (double dy = -BODY; dy <= BODY; dy += 2 * BODY) {
            for (double dx = -BODY; dx <= BODY; dx += BODY) {
                if (filled(grid, (int) Math.floor((y + dy) / CELL_H), (int) Math.floor((x + dx) / CELL_W))) return false;
            }
        }
        return true;
    }

    /** 두 점 사이가 트여 있는가. */
    boolean open(double x, double y, double toX, double toY) {
        int parts = (int) Math.ceil(Math.hypot(toX - x, toY - y) / 2);
        for (int i = 1; i < parts; i++) {
            if (solid(x + (toX - x) * i / parts, y + (toY - y) * i / parts)) return false;
        }
        return true;
    }

    /** 가운데가 원 안에 든 글자를 지운다. 클라이언트도 같은 식을 쓴다. */
    void carve(int cx, int cy, int r, long now) {
        for (int row = 0; row < ROWS; row++) {
            for (int col = 0; col < COLS; col++) {
                int dx = col * CELL_W + 2 - cx, dy = row * CELL_H + 6 - cy;
                if (dx * dx + dy * dy > r * r || grid[row][col] == ' ') continue;
                grid[row][col] = ' ';
                worn[row][col] = 0;
                editedAt[row][col] = now;
            }
        }
    }

    /** 총알이 닿은 글자를 깎는다. 남은 힘은 양옆 글자에 나눠 간다. 깎인 글자를 [줄, 칸, 정도]로 돌려주고, 3이면 떨어져 나간 것이다. */
    List<Object> chip(double x, double y, double power, long now) {
        List<Object> chipped = new ArrayList<>();
        int row = (int) Math.floor(y / CELL_H), col = (int) Math.floor(x / CELL_W);
        if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return chipped;
        // 글자 사이의 막힌 한 칸에 닿았으면 가까운 쪽 글자다.
        if (grid[row][col] == ' ') col += x - col * CELL_W < CELL_W / 2.0 ? -1 : 1;
        double rest = power - (TOUGH - (col >= 0 && col < COLS ? worn[row][col] : 0));
        wear(row, col, power, now, chipped);
        if (rest > 3) for (int side = -1; side <= 1; side += 2) wear(row, col + side, rest / 2, now, chipped);
        return chipped;
    }

    private void wear(int row, int col, double power, long now, List<Object> chipped) {
        if (col < 0 || col >= COLS || grid[row][col] == ' ') return;
        worn[row][col] += power;
        editedAt[row][col] = now;
        int level = level(worn[row][col]);
        if (level == 3) {
            grid[row][col] = ' ';
            worn[row][col] = 0;
        }
        chipped.add(Arrays.<Object>asList(row, col, level));
    }

    private static int level(double worn) {
        return worn >= TOUGH ? 3 : worn >= TOUGH / 2.0 ? 2 : worn > 0 ? 1 : 0;
    }

    /** 지워졌거나 깎인 글자인가. */
    private boolean broken(int row, int col) {
        return grid[row][col] != origin[row][col] || worn[row][col] > 0;
    }

    /** 지워진 지 한참 된 칸을 사람이 치듯 왼쪽부터 한 글자씩 다시 채운다. 채운 것은 [줄, 칸, 글자]로 돌려준다. */
    List<Object> restore(long now, Collection<Member> members) {
        List<Object> typed = new ArrayList<>();
        int missing = 0;
        for (int row = 0; row < ROWS; row++) {
            for (int col = 0; col < COLS; col++) if (broken(row, col)) missing++;
        }
        if (missing == 0) return typed;
        int hands = 1 + missing / 70;
        for (int row = ROWS - 1; row >= 0 && typed.size() < hands; row--) {
            int col = 0;
            while (col < COLS && (!broken(row, col) || now - editedAt[row][col] < QUIET_MILLIS || worn[row][col] == 0 && covered(row, col, members))) col++;
            if (col == COLS) continue;
            grid[row][col] = origin[row][col];
            worn[row][col] = 0;
            typed.add(Arrays.<Object>asList(row, col, String.valueOf(grid[row][col])));
        }
        return typed;
    }

    /** 사람 위로는 채우지 않는다. 벽 자리에 들어가 있으면 더 넓게 비켜서 아무도 갇히지 않는다. */
    private boolean covered(int row, int col, Collection<Member> members) {
        double x = col * CELL_W + 2, y = row * CELL_H + CELL_H / 2.0;
        for (Member p : members) {
            if (!p.alive) continue;
            double dx = Math.abs(p.x - x), dy = Math.abs(p.y - y);
            if (dx < 9 && dy < 12) return true;
            if (dx < ASIDE && dy < ASIDE && !clear(origin, p.x, p.y)) return true;
        }
        return false;
    }

    // ---------------------------------------------------------------- 길 찾기

    /** 줄 row에서 칸 col의 왼쪽 금에 설 수 있는가. */
    private boolean standable(int row, int col) {
        return row >= 0 && row < ROWS && col > 0 && col < COLS && !filled(grid, row, col - 1) && !filled(grid, row, col);
    }

    static int rowOf(double y) {
        return Math.max(0, Math.min(ROWS - 1, (int) Math.floor(y / CELL_H)));
    }

    static int colOf(double x) {
        return Math.max(1, Math.min(COLS - 1, (int) Math.round(x / CELL_W)));
    }

    static double middle(int row) {
        return row * CELL_H + CELL_H / 2.0;
    }

    /** 모든 자리에서 여기까지의 걸음 수. 갈 수 없으면 -1. */
    int[] distances(int row, int col) {
        int[] steps = new int[ROWS * COLS], queue = new int[ROWS * COLS];
        Arrays.fill(steps, -1);
        int head = 0, tail = 0;
        steps[row * COLS + col] = 0;
        queue[tail++] = row * COLS + col;
        while (head < tail) {
            int at = queue[head++], r = at / COLS, c = at % COLS;
            for (int way = 0; way < 4; way++) {
                int nr = r + (way == 0 ? -1 : way == 1 ? 1 : 0), nc = c + (way == 2 ? -1 : way == 3 ? 1 : 0);
                if (!standable(nr, nc) || steps[nr * COLS + nc] >= 0) continue;
                steps[nr * COLS + nc] = steps[at] + 1;
                queue[tail++] = nr * COLS + nc;
            }
        }
        return steps;
    }

    /** 닿은 곳에서 가장 가까운 설 자리. [x, y], 가까이에 없으면 null. */
    double[] nearest(double x, double y) {
        double[] best = null;
        double bestGap = 40;
        for (int row = 0; row < ROWS; row++) {
            for (int col = 1; col < COLS; col++) {
                double gap = Math.hypot(col * CELL_W - x, middle(row) - y);
                if (gap >= bestGap || !standable(row, col)) continue;
                bestGap = gap;
                best = new double[] {col * CELL_W, middle(row)};
            }
        }
        return best;
    }

    /** 아무 데나 설 자리 하나. [x, y] */
    double[] opening() {
        while (true) {
            int row = random.nextInt(ROWS), col = 2 + random.nextInt(COLS - 4);
            if (standable(row, col)) return new double[] {col * CELL_W, middle(row)};
        }
    }

    Json describe() {
        List<String> now = new ArrayList<>(), first = new ArrayList<>();
        for (char[] row : grid) now.add(new String(row));
        for (char[] row : origin) first.add(new String(row));
        List<Object> chips = new ArrayList<>();
        for (int row = 0; row < ROWS; row++) for (int col = 0; col < COLS; col++) if (worn[row][col] > 0) chips.add(Arrays.<Object>asList(row, col, level(worn[row][col])));
        return Json.of("terrain").put("firstLine", firstLine).put("branch", template.branch).put("file", template.file)
                .put("rows", first).put("now", now).put("chips", chips).put("sites", template.teams ? Rollout.sites() : new ArrayList<Json>());
    }

    /** 고르는 화면에 쓸 작은 그림. 두 칸을 하나로 줄인다. */
    List<String> sketch() {
        List<String> rows = new ArrayList<>();
        for (int row = 0; row < ROWS; row++) {
            StringBuilder line = new StringBuilder();
            for (int col = 0; col < COLS; col += 2) line.append(filled(grid, row, col) || filled(grid, row, col + 1) ? '#' : ' ');
            rows.add(line.toString());
        }
        return rows;
    }

    /** 금이 놓일 자리. 겹겹이 둘러싼 지도에서는 절반쯤이 한가운데에 놓인다. */
    double[] deposit() {
        double[] spot = opening();
        if (template != Template.CALLBACK || random.nextBoolean()) return spot;
        while (Math.abs(spot[0] - W / 2.0) > 90 || Math.abs(spot[1] - H / 2.0) > 40) spot = opening();
        return spot;
    }

    /** 구역 안의 설 자리 하나. */
    double[] within(Rollout.Site site) {
        double[] spot = opening();
        while (!site.holds(spot[0], spot[1])) spot = opening();
        return spot;
    }

    /** 한 점에서 reach 안의 설 자리 하나. */
    double[] near(double x, double y, double reach) {
        double[] spot = opening();
        while (Math.hypot(spot[0] - x, spot[1] - y) > reach) spot = opening();
        return spot;
    }

    /** 팀이 서는 자리. 1이면 왼쪽 끝 방(공격), 2면 오른쪽 끝 방(수비)이다. */
    double[] base(int team) {
        while (true) {
            int row = 18 + random.nextInt(12), col = 2 + random.nextInt(18);
            if (team == 2) col = COLS - col;
            if (standable(row, col)) return new double[] {col * CELL_W, middle(row)};
        }
    }

    // ---------------------------------------------------------------- 글자로 미로 짓기

    /**
     * 팀전용 건물 안. 늘 같은 짜임이다.
     *   왼쪽 절반은 공격, 오른쪽 절반은 수비 쪽이고 둘 사이는 긴 통로 셋뿐이다.
     *   위 통로는 A 방으로, 아래 통로는 B 방으로, 가운데 통로는 두 방 사이의 복도로 나온다.
     *   그래서 A와 B는 저마다 앞 통로와 복도 쪽 문, 두 곳만 지키면 된다.
     */
    private void layWarehouse() {
        // [첫 줄, 줄 수, 첫 칸, 끝 칸]
        int[][] walls = {
                // 건물 둘레와, 위아래를 셋으로 나누는 벽
                {0, 1, 0, COLS}, {ROWS - 1, 1, 0, COLS}, {15, 2, 0, COLS}, {31, 2, 0, COLS},
                // 가운데 덩어리. 이 너비가 곧 통로의 길이다.
                {1, 46, 70, 106},
                // 공격 쪽 방
                {1, 14, 28, 36}, {17, 14, 22, 30}, {33, 14, 34, 42},
                // 수비 쪽 방
                {1, 14, 150, 158}, {17, 14, 146, 154}, {33, 14, 144, 152},
                // 복도를 두 칸으로 나누는 반쪽 벽
                {17, 7, 50, 58}, {17, 7, 124, 132},
        };
        int[][] doors = {
                // 양쪽을 잇는 긴 통로 셋. 위와 아래는 가운데에서 한 번 꺾이고, 가운데는 곧다.
                {4, 3, 70, 88}, {4, 8, 82, 88}, {9, 3, 82, 106},
                {26, 3, 70, 106},
                {41, 3, 70, 88}, {36, 8, 82, 88}, {36, 3, 82, 106},
                {10, 2, 28, 36}, {19, 2, 22, 30}, {36, 2, 34, 42},
                {15, 2, 15, 21}, {15, 2, 60, 66}, {31, 2, 2, 8}, {31, 2, 46, 52},
                {10, 2, 150, 158}, {19, 2, 146, 154}, {43, 2, 144, 152},
                {15, 2, 116, 122}, {15, 2, 159, 165}, {31, 2, 134, 140}, {31, 2, 168, 174},
        };
        // 몸을 숨길 상자. 통로 입구 앞의 것은 끝에서 끝까지 한눈에 보이지 않게 막는다.
        int[][] crates = {
                {5, 3, 10, 20}, {4, 3, 46, 54}, {10, 2, 55, 63}, {22, 3, 36, 46}, {26, 3, 56, 63}, {39, 3, 12, 22}, {38, 3, 50, 58},
                {8, 5, 112, 119}, {13, 2, 130, 140}, {25, 5, 112, 119}, {26, 3, 136, 143}, {35, 5, 112, 119}, {44, 2, 124, 134},
        };
        for (int[] wall : walls) for (int row = wall[0]; row < wall[0] + wall[1]; row++) brick(row, wall[2], wall[3]);
        for (int[] door : doors) for (int row = door[0]; row < door[0] + door[1]; row++) Arrays.fill(grid[row], door[2], door[3], ' ');
        // 문을 내면서 잘린 줄은 문 앞까지만 새로 쓴다.
        for (int[] door : doors) for (int row = door[0]; row < door[0] + door[1]; row++) trim(row, door[2], door[3]);
        for (int[] crate : crates) for (int row = crate[0]; row < crate[0] + crate[1]; row++) brick(row, crate[2], crate[3]);
        put(0, "<<<<<<< HEAD ");
        put(ROWS - 1, ">>>>>>> feature/warehouse ");
        mend();
    }

    /** 문 양옆의 벽을 문에 딱 맞게 다시 쓴다. 옆으로 긴 벽에만 해당한다. */
    private void trim(int row, int from, int to) {
        int left = from, right = to;
        while (left > 0 && (grid[row][left - 1] != ' ' || left > 1 && grid[row][left - 2] != ' ')) left--;
        while (right < COLS && (grid[row][right] != ' ' || right + 1 < COLS && grid[row][right + 1] != ' ')) right++;
        for (int[] side : new int[][] {{left, from}, {to, right}}) {
            if (side[1] - side[0] < 6) continue;
            Arrays.fill(grid[row], side[0], side[1], ' ');
            brick(row, side[0], side[1]);
        }
    }

    /** 빈틈없는 벽 한 줄. 남는 자리는 짧은 낱말로 메운다. */
    private void brick(int row, int from, int to) {
        write(row, from, to);
        int blank = 0;
        for (int col = from; col <= to; col++) {
            if (col < to && grid[row][col] == ' ') {
                blank++;
                continue;
            }
            // 앞 낱말과 한 칸 띄운 나머지를 채운다. 한 칸 틈은 막힌 것으로 친다.
            for (int at = col - blank + 1; blank >= 2 && at < col; ) {
                String word = FILLER[Math.min(col - at, FILLER.length) - 1];
                for (int k = 0; k < word.length(); k++) grid[row][at + k] = word.charAt(k);
                at += word.length() + 1;
            }
            blank = 0;
        }
    }

    private void put(int row, String text) {
        for (int i = 0; i < text.length(); i++) grid[row][i] = text.charAt(i);
    }

    /** 같은 열에서 끊기는 짧은 묶음을 줄 맞춰 늘어놓는다. 위아래로 곧은 길이 생겨 바둑판이 된다. */
    private void layTables() {
        List<int[]> aisles = new ArrayList<>();
        int[] lanes = new int[8];
        for (int i = 0; i < lanes.length; i++) lanes[i] = 4 + i * 21 + random.nextInt(4);
        for (int row = 1; row < ROWS - 2; ) {
            int thick = 2 + random.nextInt(2);
            for (int i = 0; i < lanes.length; i++) {
                // 가끔 옆 묶음과 이어서 길을 막는다.
                boolean joined = i + 1 < lanes.length && random.nextInt(5) == 0;
                int from = lanes[i], to = i + (joined ? 2 : 1) < lanes.length ? lanes[i + (joined ? 2 : 1)] - 6 : COLS - 5;
                for (int k = 0; k < thick && row + k < ROWS - 1; k++) write(row + k, from, to);
                if (joined) i++;
            }
            row += thick;
            aisles.add(new int[] {row, Math.min(ROWS - row, 1 + random.nextInt(2))});
            row += aisles.get(aisles.size() - 1)[1];
        }
        layTurns(aisles, 2, 9, 6);
    }

    /** 한 줄씩 안으로 들어가는 짧은 줄을 드문드문 놓는다. 길이라기보다 벌판이다. */
    private void laySteps() {
        for (int left = 2; left < COLS - 20; left += 34) {
            for (int row = 1 + random.nextInt(3); row < ROWS - 2; ) {
                int start = left + 4 * random.nextInt(3), steps = 2 + random.nextInt(3);
                for (int i = 0; i < steps && row < ROWS - 1; i++, row++) {
                    String line = pick(6 + random.nextInt(18));
                    for (int k = 0; k < line.length() && start + i * 2 + k < COLS - 3; k++) grid[row][start + i * 2 + k] = line.charAt(k);
                }
                row += 2 + random.nextInt(3);
            }
        }
        mend();
    }

    /** 화면 끝까지 가는 긴 줄을 겹겹이 쌓고, 줄 묶음마다 틈을 두세 군데만 낸다. */
    private void layRecords() {
        int last = 0;
        for (int row = 1; row < ROWS - 1; ) {
            int thick = 1 + random.nextInt(3), doors = 2 + random.nextInt(2);
            List<Integer> gaps = new ArrayList<>();
            for (int i = 0; i < doors; i++) {
                int at;
                do at = 6 + random.nextInt(COLS - 24); while (Math.abs(at - last) < 24);
                last = at;
                gaps.add(at);
            }
            java.util.Collections.sort(gaps);
            gaps.add(COLS - 3 - random.nextInt(10));
            for (int k = 0; k < thick && row < ROWS - 1; k++, row++) {
                int from = 0;
                for (int gap : gaps) {
                    if (gap - from >= 6) write(row, from, gap);
                    from = Math.max(from, gap + 6);
                }
            }
            row += 1 + random.nextInt(2);
        }
        mend();
    }

    /** 네모난 담을 겹겹이 두르고 담마다 문을 몇 개 낸다. 한가운데는 넓은 방이다. */
    private void layNests() {
        for (int ring = 0; ring < 5; ring++) {
            int top = 1 + ring * 4, bottom = ROWS - 2 - ring * 4, left = 3 + ring * 14, right = COLS - 3 - ring * 14;
            for (int row = top; row <= bottom; row++) {
                boolean edge = row < top + 2 || row > bottom - 2;
                if (edge) write(row, left, right);
                else {
                    write(row, left, left + 9);
                    write(row, right - 9, right);
                }
            }
            for (int door = 0; door < 4; door++) {
                // 앞의 둘은 위와 아래, 뒤의 둘은 왼쪽과 오른쪽.
                if (door < 2) {
                    int at = left + 12 + random.nextInt(right - left - 30), row = door == 0 ? top : bottom - 1;
                    for (int k = 0; k < 2; k++) Arrays.fill(grid[row + k], at, at + 6, ' ');
                } else {
                    int row = top + 2 + random.nextInt(Math.max(1, bottom - top - 5)), at = door == 2 ? left : right - 9;
                    for (int k = 0; k < 2; k++) Arrays.fill(grid[row + k], at, at + 9, ' ');
                }
            }
        }
        for (int row = 22; row <= 25; row += 3) {
            write(row, 78, 86);
            write(row, 91, 99);
        }
        mend();
    }

    /** 갇힌 자리가 남아 있으면 그 옆의 글자를 지워 큰길과 잇는다. */
    private void mend() {
        while (!connected()) {
            int[] reached = distances(anchor() / COLS, anchor() % COLS);
            boolean opened = false;
            for (int at = 0; at < reached.length && !opened; at++) {
                if (reached[at] >= 0 || !standable(at / COLS, at % COLS)) continue;
                int row = at / COLS, col = at % COLS, way = row > ROWS / 2 ? -1 : 1;
                for (int k = row; k >= 0 && k < ROWS && !(standable(k, col) && reached[k * COLS + col] >= 0); k += way) {
                    for (int c = Math.max(0, col - 2); c < Math.min(COLS, col + 2); c++) grid[k][c] = ' ';
                }
                opened = true;
            }
        }
    }

    /** 가장 넓게 이어진 길 위의 한 자리. */
    private int anchor() {
        boolean[] seen = new boolean[ROWS * COLS];
        int best = -1, most = 0;
        for (int at = 0; at < seen.length; at++) {
            if (seen[at] || !standable(at / COLS, at % COLS)) continue;
            int[] steps = distances(at / COLS, at % COLS);
            int size = 0;
            for (int k = 0; k < steps.length; k++) {
                if (steps[k] < 0) continue;
                seen[k] = true;
                size++;
            }
            if (size <= most) continue;
            most = size;
            best = at;
        }
        return best;
    }

    /**
     * 한두 줄 비우고 두세 줄 채우기를 되풀이한다. 채운 묶음마다 드나들 틈을 몇 개 낸다.
     * 틈은 열을 맞춰 정렬한 코드처럼 보인다.
     */
    private void layBlocks() {
        List<int[]> aisles = new ArrayList<>();
        int row = 1;
        aisles.add(new int[] {0, 1});
        while (row < ROWS - 2) {
            int thick = Math.min(ROWS - 1 - row, 1 + random.nextInt(4)), wide = 5 + random.nextInt(3);
            int indent = 4 * (1 + random.nextInt(4)), end = COLS - 4 - random.nextInt(26);
            List<Integer> gaps = new ArrayList<>();
            for (int at = indent + 14 + random.nextInt(22); at < end - 14; at += 24 + random.nextInt(26)) gaps.add(at);
            gaps.add(end);
            for (int i = 0; i < thick; i++) {
                int from = indent;
                for (int gap : gaps) {
                    int to = gap == end ? end - random.nextInt(18) : gap - random.nextInt(2);
                    write(row + i, from, to);
                    from = gap + wide;
                }
            }
            row += thick;
            int blank = Math.min(ROWS - row, 1 + random.nextInt(6) / 5);
            if (blank > 0) aisles.add(new int[] {row, blank});
            row += blank;
        }
        layTurns(aisles, 16, 9, 14);
    }

    /** 빈 줄 군데군데에 짧은 코드를 놓아 길을 꺾는다. 갈 수 없는 자리가 생기면 놓지 않는다. */
    private void layTurns(List<int[]> aisles, int turns, int least, int spread) {
        for (int[] aisle : aisles) {
            if (aisle[0] == 0 || aisle[1] == 0) continue;
            for (int turn = 0; turn < turns; turn++) {
                int length = least + random.nextInt(spread), start = 4 * (2 + random.nextInt((COLS - 40) / 4));
                boolean free = true;
                for (int c = start - 6; c < start + length + 6; c++) free &= c < 0 || c >= COLS || grid[aisle[0]][c] == ' ';
                if (!free) continue;
                for (int i = 0; i < aisle[1]; i++) write(aisle[0] + i, start, start + length);
                if (connected()) continue;
                for (int i = 0; i < aisle[1]; i++) Arrays.fill(grid[aisle[0] + i], start, start + length, ' ');
            }
        }
    }

    boolean connected() {
        int from = -1, wanted = 0, reached = 0;
        for (int at = 0; at < ROWS * COLS; at++) {
            if (!standable(at / COLS, at % COLS)) continue;
            if (from < 0) from = at;
            wanted++;
        }
        for (int steps : distances(from / COLS, from % COLS)) if (steps >= 0) reached++;
        return wanted == reached;
    }

    /** from부터 to 앞까지 코드로 채운다. 한 줄로 모자라면 이어 붙인다. */
    private void write(int row, int from, int to) {
        while (to - from >= 6) {
            String line = pick(to - from);
            for (int i = 0; i < line.length() && from + i < to; i++) grid[row][from + i] = line.charAt(i);
            from += line.length() + 1;
        }
    }

    /** 이 프로젝트의 소스에서 길이가 가장 비슷한 줄을 고른다. 최근에 쓴 줄은 피한다. */
    private String pick(int length) {
        List<String> close = new ArrayList<>();
        for (int slack = 1; close.size() < 3 && slack < 130; slack += 2) {
            close.clear();
            for (String line : SourceIndex.lines(template)) {
                if (line.length() <= length && line.length() >= length - slack && !recent.contains(line)) close.add(line);
            }
        }
        // 짧은 자리에 맞는 줄은 몇 개 없어서 다시 쓴다.
        if (close.isEmpty()) for (String line : SourceIndex.lines(template)) if (line.length() <= length) close.add(line);
        if (close.isEmpty()) close = SourceIndex.lines(template);
        String line = close.get(random.nextInt(close.size()));
        recent.add(line);
        if (recent.size() > Math.min(120, SourceIndex.lines(template).size() / 3)) recent.remove(0);
        return line;
    }
}
