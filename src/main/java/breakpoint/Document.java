package breakpoint;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * 글자 격자. 색이 있는 코드 글자와, 회색 주석이나 빈칸을 나눠 다룬다.
 * 글자 하나가 한 칸이며, 바뀔 때도 칸 단위로 바뀐다.
 */
final class Document {

    static final int COLS = 132;
    static final int ROWS = 36;
    static final int CELL_W = 4;
    static final int CELL_H = 11;
    /** 줄 간격 때문에 비어 보이는 윗부분. 여기까지는 지나갈 수 있다. */
    static final int INSET = 3;
    static final int W = COLS * CELL_W;
    static final int H = ROWS * CELL_H;
    static final String[] BRANCHES = {"feature/stream-api", "refactor/early-return", "feature/nested-loops"};

    private static final int SKY = 8;

    final String branch;
    final int firstLine;
    private final char[][] grid = new char[ROWS][COLS];
    private final List<String> notes = new ArrayList<>();
    private final Random random;
    private final List<String> recent = new ArrayList<>();
    private int indent;

    Document(int kind, int seed) {
        this.branch = BRANCHES[kind];
        this.random = new Random(seed);
        this.firstLine = 60 + random.nextInt(300);
        for (char[] row : grid) java.util.Arrays.fill(row, ' ');
        double[] top = profile(kind);
        boolean gap = true;
        for (int r = SKY; r < ROWS; r++) {
            boolean blank = !gap && r > SKY + 3 && r < ROWS - 2 && random.nextInt(9) == 0;
            if (!blank) layRow(r, top);
            gap = blank;
        }
        writeNotes();
    }

    // ---------------------------------------------------------------- 물리

    boolean solid(int x, int y) {
        if (x < 0 || y < 0 || x >= W || y >= H || y % CELL_H < INSET) return false;
        return grid[y / CELL_H][x / CELL_W] != ' ';
    }

    /** 가운데가 원 안에 든 글자를 지운다. 클라이언트도 같은 식을 쓴다. */
    void carve(int cx, int cy, int r) {
        for (int row = 0; row < ROWS; row++) {
            for (int col = 0; col < COLS; col++) {
                int dx = col * CELL_W + 2 - cx, dy = row * CELL_H + 7 - cy;
                if (dx * dx + dy * dy <= r * r) grid[row][col] = ' ';
            }
        }
    }

    /** fromY부터 아래로 내려가며 처음 만나는 글자 윗면. 없으면 화면 밖. */
    int ground(int x, int fromY) {
        for (int y = Math.max(0, fromY); y < H; y++) {
            if (solid(x, y)) return y;
        }
        return H + 60;
    }

    /** 바닥 너비만큼 살펴본 발 디딜 높이. 낱말 사이 한 칸은 그냥 건넌다. */
    int footing(int x, int fromY) {
        int best = H + 60;
        for (int dx = -3; dx <= 3; dx++) best = Math.min(best, ground(x + dx, fromY));
        return best;
    }

    /** 하늘에서 내려다봤을 때 설 수 있는 자리들. */
    List<Integer> openings() {
        List<Integer> open = new ArrayList<>();
        for (int x = 10; x < W - 10; x += 2) {
            if (footing(x, 0) < H - 3 * CELL_H) open.add(x);
        }
        return open;
    }

    List<String> rows() {
        List<String> rows = new ArrayList<>();
        for (char[] row : grid) rows.add(new String(row));
        return rows;
    }

    List<String> notes() {
        return notes;
    }

    // ---------------------------------------------------------------- 글자로 땅 짓기

    /** 칸마다 코드가 시작되는 줄. 언덕은 깊은 들여쓰기로, 비탈은 점점 길어지는 줄로 보인다. */
    private double[] profile(int kind) {
        double[] top = new double[COLS];
        double p = random.nextDouble() * 6, q = random.nextDouble() * 6;
        int peak = 44 + random.nextInt(24);
        for (int c = 0; c < COLS; c++) {
            double wave = Math.sin(c * .11 + p) * 1.3 + Math.sin(c * .31 + q) * .8, base;
            if (kind == 0) base = SKY + 1 + Math.abs(c - peak) * (c < peak ? .22 : .17);
            else if (kind == 1) base = SKY + c * .13;
            else base = SKY + Math.max(0, COLS - 34 - c) * .15 + Math.max(0, c - COLS + 34) * .5;
            top[c] = base + wave;
        }
        return top;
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
            // 진짜 소스처럼 짧은 줄을 섞는다. 바닥 세 줄은 받침이라 길게 둔다.
            if (row < ROWS - 3 && length > 40 && random.nextInt(5) < 2) length = length * (45 + random.nextInt(35)) / 100;
            if (length >= 8) write(row, start, length);
            from = -1;
        }
    }

    private void write(int row, int start, int length) {
        String line = random.nextInt(14) == 0 && row > SKY + 6 ? "}" : pick(length);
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

    /** 하늘에 놓는 주석 덩어리. 맞아도 터지지 않는다. */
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
