package breakpoint;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Random;

/**
 * 글자 격자. 색이 있는 코드 글자와, 회색 주석이나 빈칸을 나눠 다룬다.
 * 글자 하나가 한 칸이며, 바뀔 때도 칸 단위로 바뀐다.
 */
final class Document {

    static final int COLS = 176;
    static final int ROWS = 48;
    static final int CELL_W = 4;
    static final int CELL_H = 11;
    /** 줄 간격 때문에 비어 보이는 윗부분. 여기까지는 지나갈 수 있다. */
    static final int INSET = 3;
    static final int W = COLS * CELL_W;
    static final int H = ROWS * CELL_H;
    static final String[] BRANCHES = {"feature/stream-api", "refactor/early-return", "feature/nested-loops"};

    /** 마지막으로 바뀐 뒤 다시 채우기까지 기다리는 시간. */
    private static final int QUIET_MILLIS = 7_000;
    /** 여기부터 아래는 이어진 바닥. 위는 떠 있는 줄 묶음이다. */
    private static final int BASE = 33;
    private static final int SKY = 7;

    final String branch;
    final int firstLine;
    private final char[][] grid = new char[ROWS][COLS];
    /** 처음 모습. 지워진 줄은 이대로 다시 채운다. */
    private final char[][] origin = new char[ROWS][];
    private final long[][] editedAt = new long[ROWS][COLS];
    private final List<String> notes = new ArrayList<>();
    private final Random random;
    private final List<String> recent = new ArrayList<>();
    private int indent;
    /** 북마크가 붙은 줄. 위에서 아래로. */
    private final List<Integer> marks = new ArrayList<>();

    Document(int kind, int seed) {
        this.branch = BRANCHES[kind];
        this.random = new Random(seed);
        this.firstLine = 60 + random.nextInt(300);
        for (char[] row : grid) Arrays.fill(row, ' ');
        layShelves(kind);
        double[] top = profile(kind);
        for (int r = BASE; r < ROWS - 3; r++) layRow(r, top);
        for (int r = ROWS - 3; r < ROWS; r++) layFloor(r);
        for (int r = 0; r < ROWS; r++) origin[r] = grid[r].clone();
        writeNotes();
        placeMarks();
    }

    // ---------------------------------------------------------------- 물리

    boolean solid(int x, int y) {
        if (x < 0 || y < 0 || x >= W || y >= H || y % CELL_H < INSET) return false;
        return grid[y / CELL_H][x / CELL_W] != ' ';
    }

    /** 가운데가 원 안에 든 글자를 지운다. 맨 아랫줄은 남긴다. 클라이언트도 같은 식을 쓴다. */
    void carve(int cx, int cy, int r, long now) {
        for (int row = 0; row < ROWS - 1; row++) {
            for (int col = 0; col < COLS; col++) {
                int dx = col * CELL_W + 2 - cx, dy = row * CELL_H + 7 - cy;
                if (dx * dx + dy * dy > r * r || grid[row][col] == ' ') continue;
                grid[row][col] = ' ';
                editedAt[row][col] = now;
            }
        }
    }

    /**
     * 지워진 지 한참 된 칸을 사람이 치듯 왼쪽부터 한 글자씩 다시 채운다. 채운 것은 [줄, 칸, 글자]로 돌려준다.
     * 서 있는 사람 위로는 채우지 않아서 아무도 갇히지 않는다.
     */
    List<Object> restore(long now, Collection<Member> members) {
        List<Object> typed = new ArrayList<>();
        int missing = 0;
        for (int row = 0; row < ROWS; row++) {
            for (int col = 0; col < COLS; col++) if (grid[row][col] != origin[row][col]) missing++;
        }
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

    /** 발밑은 열어 두고, 위로 갈수록 넓게 비워 걸어 나올 비탈을 남긴다. */
    private static boolean covered(int row, int col, Collection<Member> members) {
        double x = col * CELL_W + 2, top = row * CELL_H + INSET;
        for (Member p : members) {
            if (p.alive && top < p.y - 1 && top > p.y - 4 * CELL_H && Math.abs(p.x - x) < 12 + (p.y - top) * .8) return true;
        }
        return false;
    }

    /** fromY 아래로 처음 만나는 설 자리. 바로 윗줄이 비어 있어야 한다. 없으면 화면 밖. */
    int footing(int x, int fromY) {
        for (int row = Math.max(0, (fromY - INSET + CELL_H - 1) / CELL_H); row < ROWS; row++) {
            int top = row * CELL_H + INSET;
            if (top >= fromY && !solid(x, top - 4) && wide(x, top)) return top;
        }
        return H + 60;
    }

    /** 바닥 너비만큼 살펴본다. 낱말 사이 한 칸은 그냥 건넌다. */
    private boolean wide(int x, int top) {
        for (int dx = -3; dx <= 3; dx++) if (solid(x + dx, top)) return true;
        return false;
    }

    /** 그 줄에서 x와 가장 가까운 설 자리. 없으면 -1. */
    int perch(int row, int x) {
        int top = row * CELL_H + INSET;
        for (int away = 0; away < W; away += 2) {
            for (int side = -1; side <= 1; side += 2) {
                int at = x + away * side;
                if (at > 8 && at < W - 8 && solid(at, top) && !solid(at, top - 4)) return at;
            }
        }
        return -1;
    }

    /** 닿은 곳에서 가장 가까운 설 자리. [x, y], 가까이에 없으면 null. */
    int[] nearest(int x, int y) {
        int[] best = null;
        double bestGap = 48;
        for (int at = Math.max(8, x - 40); at <= Math.min(W - 8, x + 40); at += 2) {
            for (int from = Math.max(0, y - 40), top; (top = footing(at, from)) < H && top <= y + 48; from = top + 1) {
                double gap = Math.hypot(at - x, top - y);
                if (gap >= bestGap) continue;
                bestGap = gap;
                best = new int[] {at, top};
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
    int[] opening() {
        for (int attempt = 0; attempt < 50; attempt++) {
            int x = 16 + random.nextInt(W - 32), y = footing(x, random.nextInt(H * 3 / 4));
            if (y < H - 2 * CELL_H) return new int[] {x, y};
        }
        return new int[] {W / 2, footing(W / 2, 0)};
    }

    Json describe() {
        List<String> now = new ArrayList<>(), first = new ArrayList<>();
        for (char[] row : grid) now.add(new String(row));
        for (char[] row : origin) first.add(new String(row));
        return Json.of("terrain").put("firstLine", firstLine).put("branch", branch)
                .put("rows", first).put("now", now).put("notes", notes).put("marks", marks);
    }

    // ---------------------------------------------------------------- 글자로 땅 짓기

    /** 메서드 사이를 비운 소스처럼, 짧은 묶음을 왼쪽과 오른쪽에 번갈아 놓는다. 한 줄에는 하나만 둔다. */
    private void layShelves(int kind) {
        int row = SKY + 1;
        for (int turn = 0; row < BASE - 2; turn++) {
            int lean = kind == 0 ? turn % 3 * 6 : kind == 1 ? turn * 2 : 22 - turn * 2, way = turn % 3;
            int start = (way == 0 ? 6 + lean + random.nextInt(20) : way == 1 ? 96 + lean / 2 + random.nextInt(22) : 52 + random.nextInt(34)) / 4 * 4;
            int thick = way == 2 ? 1 : 1 + random.nextInt(2);
            for (int i = 0; i < thick; i++) write(row + i, start + (i == 0 ? 0 : 4), way == 2 ? 12 + random.nextInt(18) : 28 + random.nextInt(38));
            row += thick + 1;
        }
    }

    /** 칸마다 바닥이 시작되는 줄. 언덕은 깊은 들여쓰기로, 비탈은 점점 길어지는 줄로 보인다. */
    private double[] profile(int kind) {
        double[] top = new double[COLS];
        double p = random.nextDouble() * 6, q = random.nextDouble() * 6;
        int peak = 60 + random.nextInt(50);
        for (int c = 0; c < COLS; c++) {
            double wave = Math.sin(c * .09 + p) * 1.2 + Math.sin(c * .27 + q) * .7, base;
            if (kind == 0) base = BASE + 1 + Math.abs(c - peak) * .1;
            else if (kind == 1) base = BASE + c * .06;
            else base = BASE + Math.max(0, COLS - 50 - c) * .07 + Math.max(0, c - COLS + 50) * .16;
            top[c] = Math.min(ROWS - 4, base + wave);
        }
        return top;
    }

    /** 여섯 줄쯤마다 하나, 그리고 설 수 있는 가장 낮은 줄에 하나. */
    private void placeMarks() {
        int last = ROWS - 3;
        while (last > BASE && perch(last, W / 2) < 0) last--;
        for (int row = SKY; row <= last - 5; row++) {
            boolean clear = marks.isEmpty() || row - marks.get(marks.size() - 1) >= 6;
            if (clear && perch(row, W / 2) >= 0) marks.add(row);
        }
        marks.add(last);
    }

    private void layRow(int row, double[] top) {
        indent = Math.max(0, Math.min(3, indent + random.nextInt(3) - 1));
        int from = -1;
        for (int c = 0; c <= COLS; c++) {
            boolean in = c < COLS && top[c] <= row;
            if (in && from < 0) from = c;
            if (in || from < 0) continue;
            int start = Math.max(1, (from + 3) / 4) * 4;
            if (from < 8) start += indent * 4;
            int length = Math.min(COLS - 14, c - random.nextInt(14)) - start;
            // 진짜 소스처럼 짧은 줄을 섞는다.
            if (length > 40 && random.nextInt(5) < 2) length = length * (45 + random.nextInt(35)) / 100;
            if (length >= 8) write(row, start, length);
            from = -1;
        }
    }

    /** 맨 아래 세 줄은 끝에서 끝까지 이어진 받침이다. 아무도 화면 밖으로 떨어지지 않는다. */
    private void layFloor(int row) {
        for (int at = 0; at < COLS; ) {
            String line = pick(Math.min(60, COLS - at));
            for (int i = 0; i < line.length() && at + i < COLS; i++) grid[row][at + i] = line.charAt(i);
            at += line.length() + 1;
        }
    }

    private void write(int row, int start, int length) {
        String line = random.nextInt(18) == 0 && row > BASE + 4 ? "}" : pick(length);
        for (int i = 0; i < line.length() && start + i < COLS; i++) grid[row][start + i] = line.charAt(i);
    }

    /** 이 프로젝트의 소스에서 길이가 가장 비슷한 줄을 고른다. 최근에 쓴 줄은 피한다. */
    private String pick(int length) {
        List<String> close = new ArrayList<>();
        for (int slack = 1; close.size() < 4 && slack < 130; slack += 2) {
            close.clear();
            for (String line : SourceIndex.CODE) {
                if (line.length() <= length + 2 && line.length() >= length - slack && !recent.contains(line)) close.add(line);
            }
        }
        String line = close.isEmpty() ? "return;" : close.get(random.nextInt(close.size()));
        recent.add(line);
        if (recent.size() > 60) recent.remove(0);
        return line;
    }

    /** 맨 위에 놓는 주석 덩어리. 여기는 지워지지 않는다. */
    private void writeNotes() {
        int size = 3 + random.nextInt(2);
        notes.add("");
        notes.add("    /**");
        List<String> pool = new ArrayList<>(SourceIndex.NOTES);
        java.util.Collections.shuffle(pool, random);
        for (String note : pool.subList(0, Math.min(size, pool.size()))) notes.add("     * " + note);
        notes.add("     */");
    }
}
