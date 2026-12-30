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
    static final String[] BRANCHES = {"feature/stream-api", "refactor/early-return", "feature/nested-loops"};

    /** 마지막으로 바뀐 뒤 다시 채우기까지 기다리는 시간. */
    private static final int QUIET_MILLIS = 7_000;
    /** 벽이던 자리에 사람이 있으면 이 둘레는 채우지 않는다. 길까지 나갈 틈이 남는다. */
    private static final int ASIDE = 46;

    final String branch;
    final int firstLine;
    private final char[][] grid = new char[ROWS][COLS];
    /** 처음 모습. 지워진 칸은 이대로 다시 채운다. */
    private final char[][] origin = new char[ROWS][];
    private final long[][] editedAt = new long[ROWS][COLS];
    private final Random random;
    private final List<String> recent = new ArrayList<>();
    /** 북마크가 붙은 줄. 위에서 아래로. */
    private final List<Integer> marks = new ArrayList<>();

    Document(int kind, int seed) {
        this.branch = BRANCHES[kind];
        this.random = new Random(seed);
        this.firstLine = 60 + random.nextInt(300);
        for (char[] row : grid) Arrays.fill(row, ' ');
        List<int[]> aisles = layBlocks(kind);
        layTurns(aisles);
        for (int r = 0; r < ROWS; r++) origin[r] = grid[r].clone();
        placeMarks(aisles);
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
                editedAt[row][col] = now;
            }
        }
    }

    /** 지워진 지 한참 된 칸을 사람이 치듯 왼쪽부터 한 글자씩 다시 채운다. 채운 것은 [줄, 칸, 글자]로 돌려준다. */
    List<Object> restore(long now, Collection<Member> members) {
        List<Object> typed = new ArrayList<>();
        int missing = 0;
        for (int row = 0; row < ROWS; row++) {
            for (int col = 0; col < COLS; col++) if (grid[row][col] != origin[row][col]) missing++;
        }
        if (missing == 0) return typed;
        int hands = 1 + missing / 70;
        for (int row = ROWS - 1; row >= 0 && typed.size() < hands; row--) {
            int col = 0;
            while (col < COLS && (grid[row][col] == origin[row][col] || now - editedAt[row][col] < QUIET_MILLIS || covered(row, col, members))) col++;
            if (col == COLS) continue;
            grid[row][col] = origin[row][col];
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

    /** 그 줄에서 x와 가장 가까운 설 자리. 없으면 -1. */
    int perch(int row, double x) {
        int col = colOf(x);
        for (int away = 0; away < COLS; away++) {
            if (standable(row, col - away)) return (col - away) * CELL_W;
            if (standable(row, col + away)) return (col + away) * CELL_W;
        }
        return -1;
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

    /** 지금 줄에서 위(-1)나 아래(1)로 가장 가까운 북마크부터 차례로. */
    List<Integer> marksFrom(int row, int way) {
        List<Integer> next = new ArrayList<>();
        for (int mark : marks) if ((mark - row) * way > 1) next.add(mark);
        if (way < 0) java.util.Collections.reverse(next);
        return next;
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
        return Json.of("terrain").put("firstLine", firstLine).put("branch", branch)
                .put("rows", first).put("now", now).put("marks", marks);
    }

    // ---------------------------------------------------------------- 글자로 미로 짓기

    /**
     * 한두 줄 비우고 두세 줄 채우기를 되풀이한다. 채운 묶음마다 드나들 틈을 몇 개 낸다.
     * 틈은 열을 맞춰 정렬한 코드처럼 보인다. 돌려주는 것은 빈 줄 묶음의 [첫 줄, 줄 수].
     */
    private List<int[]> layBlocks(int kind) {
        List<int[]> aisles = new ArrayList<>();
        int row = 1;
        aisles.add(new int[] {0, 1});
        while (row < ROWS - 2) {
            int thick = Math.min(ROWS - 1 - row, 1 + random.nextInt(kind == 0 ? 3 : 4)), wide = 5 + random.nextInt(3);
            int indent = 4 * (1 + random.nextInt(kind == 2 ? 6 : 4)), end = COLS - 4 - random.nextInt(26);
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
            int blank = Math.min(ROWS - row, 1 + (random.nextInt(5) < 2 ? 1 : 0));
            if (blank > 0) aisles.add(new int[] {row, blank});
            row += blank;
        }
        return aisles;
    }

    /** 빈 줄 군데군데에 짧은 코드를 놓아 길을 꺾는다. 갈 수 없는 자리가 생기면 놓지 않는다. */
    private void layTurns(List<int[]> aisles) {
        for (int[] aisle : aisles) {
            if (aisle[0] == 0) continue;
            for (int turn = 0; turn < 7; turn++) {
                int length = 9 + random.nextInt(18), start = 4 * (2 + random.nextInt((COLS - 40) / 4));
                boolean free = true;
                for (int c = start - 7; c < start + length + 7; c++) free &= c < 0 || c >= COLS || grid[aisle[0]][c] == ' ';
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

    /** 여덟 줄쯤마다 빈 줄 하나에 북마크를 붙인다. */
    private void placeMarks(List<int[]> aisles) {
        for (int[] aisle : aisles) {
            if (marks.isEmpty() ? aisle[0] >= 2 : aisle[0] - marks.get(marks.size() - 1) >= 7) marks.add(aisle[0]);
        }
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
        for (int slack = 1; close.size() < 4 && slack < 130; slack += 2) {
            close.clear();
            for (String line : SourceIndex.CODE) {
                if (line.length() <= length && line.length() >= length - slack && !recent.contains(line)) close.add(line);
            }
        }
        String line = close.isEmpty() ? "return;" : close.get(random.nextInt(close.size()));
        recent.add(line);
        if (recent.size() > 120) recent.remove(0);
        return line;
    }
}
