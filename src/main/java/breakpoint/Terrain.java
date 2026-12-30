package breakpoint;

import java.util.Base64;
import java.util.Random;

/** 부서지는 땅. 서버의 땅이 기준이고, 클라이언트는 같은 원을 파서 따라온다. */
final class Terrain {

    static final int W = 760;
    static final int H = 340;
    static final String[] BRANCHES = {"feature/ridge", "feature/islands", "feature/canyon"};

    final String branch;
    final int seed;
    private final boolean[] solid = new boolean[W * H];

    Terrain(int kind, int seed) {
        this.branch = BRANCHES[kind];
        this.seed = seed;
        Random random = new Random(seed);
        double[] top = kind == 2 ? canyon(random) : ridge(random, kind == 1 ? 262 : 214, kind == 1 ? 20 : 46);
        for (int x = 0; x < W; x++) fill(x, (int) top[x], H);
        if (kind == 1) islands(random);
    }

    boolean solid(int x, int y) {
        return x >= 0 && y >= 0 && x < W && y < H && solid[y * W + x];
    }

    void carve(int cx, int cy, int r) {
        for (int y = Math.max(0, cy - r); y <= Math.min(H - 1, cy + r); y++) {
            for (int x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x++) {
                int dx = x - cx, dy = y - cy;
                if (dx * dx + dy * dy <= r * r) solid[y * W + x] = false;
            }
        }
    }

    /** fromY부터 아래로 내려가며 처음 만나는 땅. 없으면 화면 밖. */
    int ground(int x, int fromY) {
        for (int y = Math.max(0, fromY); y < H; y++) {
            if (solid(x, y)) return y;
        }
        return H + 60;
    }

    /** 탱크 바닥 너비만큼 살펴본 발 디딜 높이. */
    int footing(int x, int fromY) {
        int best = H + 60;
        for (int dx = -3; dx <= 3; dx++) best = Math.min(best, ground(x + dx, fromY));
        return best;
    }

    double tilt(int x, int y) {
        int left = Math.min(ground(x - 7, y - 9), y + 9);
        int right = Math.min(ground(x + 7, y - 9), y + 9);
        return Math.atan2(right - left, 14);
    }

    String encode() {
        byte[] bits = new byte[(W * H + 7) / 8];
        for (int i = 0; i < solid.length; i++) {
            if (solid[i]) bits[i >> 3] |= (byte) (1 << (i & 7));
        }
        return Base64.getEncoder().encodeToString(bits);
    }

    private void fill(int x, int from, int to) {
        for (int y = Math.max(0, from); y < Math.min(H, to); y++) solid[y * W + x] = true;
    }

    private static double[] ridge(Random random, int base, int amp) {
        double[] top = new double[W];
        double a = random.nextDouble() * 6, b = random.nextDouble() * 6, c = random.nextDouble() * 6;
        double f = 1.4 + random.nextDouble() * 1.2;
        for (int x = 0; x < W; x++) {
            double u = x / (double) W * Math.PI * 2;
            top[x] = base + amp * Math.sin(u * f + a) + amp * .45 * Math.sin(u * 3.7 + b)
                    + amp * .14 * Math.sin(u * 11 + c);
        }
        return top;
    }

    private static double[] canyon(Random random) {
        double[] top = ridge(random, 168, 18);
        int from = 270 + random.nextInt(60), to = from + 150 + random.nextInt(50);
        for (int x = 0; x < W; x++) {
            double in = Math.min(smooth((x - from + 30) / 60.0), smooth((to + 30 - x) / 60.0));
            top[x] += 122 * in;
        }
        return top;
    }

    private static double smooth(double t) {
        t = Math.max(0, Math.min(1, t));
        return t * t * (3 - 2 * t);
    }

    private void islands(Random random) {
        for (int i = 0; i < 4; i++) {
            int cx = 105 + i * 183 + random.nextInt(50) - 25;
            int cy = 140 + random.nextInt(60);
            int half = 46 + random.nextInt(26);
            double p = random.nextDouble() * 6;
            for (int dx = -half; dx <= half; dx++) {
                double k = Math.sqrt(1 - dx * dx / (double) (half * half));
                int top = cy + (int) (4 * Math.sin(dx * .09 + p) + 6 * (1 - k));
                int bottom = cy + (int) (34 * k + 7 * Math.sin(dx * .21 + p));
                if (cx + dx >= 0 && cx + dx < W) fill(cx + dx, top, bottom);
            }
        }
    }
}
